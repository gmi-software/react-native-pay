import PassKit
import UIKit
import NitroModules

// MARK: - Constants

private enum ErrorMessage {
    static let paymentCancelled = "Payment cancelled by user"
    static let paymentInProgress = "A payment is already in progress"
    static let missingMerchantIdentifier = "No Apple Pay merchant identifier configured. Add one to the Info.plist key ReactNativePayApplePayMerchantIdentifiers (the Expo plugin does this), or pass applePayMerchantIdentifier."
    static let unableToPresent = "Unable to present payment authorization"
    static let unableToCreate = "Unable to create payment authorization"
    static let authorizationFailed = "Payment authorization failed"
    static let authorizationTimedOut = "Payment authorization timed out"
    static let negativeTotal = "Payment total must not be negative"
    static let sheetClosedEarly = "The Apple Pay sheet closed less than \(Int(SheetCloseTiming.threshold)) s after it appeared, before authorization. startPayment reports this as a cancel. If you didn't close the sheet yourself, Apple Pay probably refused the request: check that the merchant ID is set up for Apple Pay. See https://github.com/gmi-software/react-native-pay/blob/main/docs/troubleshooting.md#the-apple-pay-sheet-closes-right-away"
    static let couponCodeWithoutCallback = "couponCode needs onCouponCodeChange: the payer could change the code and nothing would happen"

    static func unknownMerchantCapability(_ capability: String) -> String {
        return "Unknown merchant capability \"\(capability)\". Use \"3DS\", \"EMV\", \"Credit\" or \"Debit\""
    }

    static func missingShippingMethodIdentifier(_ label: String) -> String {
        return "Shipping method \"\(label)\" needs an identifier"
    }

    static func duplicateShippingMethodIdentifier(_ identifier: String) -> String {
        return "Shipping method identifier \"\(identifier)\" is used more than once"
    }

    static func negativeShippingMethodAmount(_ label: String) -> String {
        return "Amount for \"\(label)\" must not be negative"
    }

    static let missingSupportedNetwork = "supportedNetworks needs at least one network"

    static func unknownNetwork(_ network: String) -> String {
        return "Unknown payment network \"\(network)\". Use a PaymentNetwork value such as \"visa\" or \"mastercard\""
    }

    static func unavailableNetworks(_ networks: [String]) -> String {
        return "Apple Pay on this iOS version offers none of these networks: \(networks.joined(separator: ", "))"
    }

    static func unknownShippingType(_ shippingType: String) -> String {
        return "Unknown shipping type \"\(shippingType)\". Use \"shipping\", \"delivery\", \"storePickup\" or \"servicePickup\""
    }

    static func invalidMerchantCategoryCode(_ code: Double) -> String {
        // NSNumber prints 10000, not 10000.0.
        return "Invalid merchant category code \(NSNumber(value: code)). Use a whole number from 0 to 9999"
    }

    static func unknownApplePayLaterAvailability(_ availability: String) -> String {
        return "Unknown Apple Pay Later availability \"\(availability)\". Use \"available\", \"itemIneligible\" or \"recurringTransaction\""
    }
}

/// Why a payment ended without success.
// Internal, not private, so the NitroPay unit tests can check the code.
// `CustomStringConvertible` because Nitro rejects JS promises with the
// error's description.
struct PaymentFailure: LocalizedError, CustomStringConvertible {
    let code: PaymentErrorCode
    let message: String

    var errorDescription: String? { message }
    var description: String { message }

    var status: PaymentStatus {
        return code == .cancelled ? .cancelled : .failed
    }

    static func configuration(_ message: String) -> PaymentFailure {
        return PaymentFailure(code: .configuration, message: message)
    }
}

// PassKit fails the sheet on its own when a completion is not called within
// about 30 seconds, so settle first with a definite result. Applies to
// `onAuthorize` and the sheet callbacks.
let callbackTimeout: TimeInterval = 25

// Internal, not private, because `PaymentSheetSession` takes one.
typealias AuthorizeCallback = (PaymentToken, PaymentDetails) -> Promise<Promise<PaymentAuthorizationResult>>

private enum BundleKey {
    static let applePayMerchantIdentifiers = "ReactNativePayApplePayMerchantIdentifiers"
    static let displayName = "CFBundleDisplayName"
    static let bundleName = "CFBundleName"
}

// MARK: - Payment Request Builder

// Internal, not private, so the NitroPay unit tests can build requests.
struct PaymentRequestBuilder {
    
    static func build(from request: PaymentRequest) throws -> PKPaymentRequest {
        guard let merchantIdentifier = resolveMerchantIdentifier(from: request) else {
            throw PaymentFailure.configuration(ErrorMessage.missingMerchantIdentifier)
        }

        let paymentRequest = PKPaymentRequest()
        
        paymentRequest.merchantIdentifier = merchantIdentifier
        paymentRequest.countryCode = request.countryCode
        paymentRequest.currencyCode = request.currencyCode
        // Before the merchant token builder, whose iOS version check would
        // otherwise hide the conflict behind NOT_AVAILABLE.
        try MultiTokenRequestBuilder.checkCompatibility(request)
        try MerchantTokenRequestBuilder.configure(paymentRequest, from: request)
        let shippingMethods = try buildShippingMethods(request.shippingMethods ?? [])
        if !shippingMethods.isEmpty {
            paymentRequest.shippingMethods = shippingMethods
        }
        // PassKit selects the first method when the sheet opens.
        paymentRequest.paymentSummaryItems = try buildSummaryItems(
            request.paymentItems,
            shippingMethod: request.shippingMethods?.first,
            merchantName: resolveMerchantName(from: request),
            laterCharges: MerchantTokenRequestBuilder.laterCharges(of: paymentRequest)
        )
        try MultiTokenRequestBuilder.configure(paymentRequest, from: request)
        paymentRequest.merchantCapabilities = try buildMerchantCapabilities(request.merchantCapabilities)
        paymentRequest.supportedNetworks = try buildSupportedNetworks(request.supportedNetworks)
        
        if let shippingType = request.shippingType {
            paymentRequest.shippingType = try convertShippingType(shippingType)
        }
        
        try configureMerchantCategoryCode(paymentRequest, code: request.applePayMerchantCategoryCode)
        try configureApplePayLater(paymentRequest, availability: request.applePayLaterAvailability)

        configureContactRequirements(paymentRequest, request: request)
        
        return paymentRequest
    }

    /// Shows the coupon field only when a callback can answer it.
    static func configureCouponCode(
        _ paymentRequest: PKPaymentRequest,
        couponCode: String?,
        hasCallback: Bool
    ) throws {
        // An empty code is no code.
        let couponCode = couponCode.flatMap { $0.isEmpty ? nil : $0 }
        guard hasCallback else {
            if couponCode != nil {
                throw PaymentFailure.configuration(ErrorMessage.couponCodeWithoutCallback)
            }
            return
        }
        paymentRequest.supportsCouponCode = true
        paymentRequest.couponCode = couponCode
    }

    private static func resolveMerchantIdentifier(from request: PaymentRequest) -> String? {
        resolveMerchantIdentifier(override: request.applePayMerchantIdentifier)
    }

    /// The override when it isn't blank, else the first ID in the Info.plist key.
    /// Internal so `openPaymentSetup` can use it.
    static func resolveMerchantIdentifier(override: String?) -> String? {
        resolveMerchantIdentifier(
            override: override,
            configured: Bundle.main.object(forInfoDictionaryKey: BundleKey.applePayMerchantIdentifiers)
        )
    }

    /// `configured` is the Info.plist value. Internal so the NitroPay unit tests can pass one.
    static func resolveMerchantIdentifier(override: String?, configured: Any?) -> String? {
        if let overrideIdentifier = override?.trimmingCharacters(in: CharacterSet.whitespacesAndNewlines),
           !overrideIdentifier.isEmpty {
            return overrideIdentifier
        }

        if let merchantIdentifiers = configured as? [String] {
            return merchantIdentifiers.first {
                !$0.trimmingCharacters(in: CharacterSet.whitespacesAndNewlines).isEmpty
            }
        }

        if let merchantIdentifier = configured as? String {
            let trimmedIdentifier = merchantIdentifier.trimmingCharacters(in: CharacterSet.whitespacesAndNewlines)
            return trimmedIdentifier.isEmpty ? nil : trimmedIdentifier
        }

        return nil
    }
    
    /// Internal so the sheet updates can check a new list the same way.
    static func buildShippingMethods(_ methods: [ShippingMethod]) throws -> [PKShippingMethod] {
        var identifiers = Set<String>()
        return try methods.map { method in
            guard !method.identifier.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
                throw PaymentFailure.configuration(ErrorMessage.missingShippingMethodIdentifier(method.label))
            }
            guard identifiers.insert(method.identifier).inserted else {
                throw PaymentFailure.configuration(ErrorMessage.duplicateShippingMethodIdentifier(method.identifier))
            }
            let amount = try shippingMethodAmount(method)
            let pkMethod = PKShippingMethod(label: method.label, amount: amount)
            pkMethod.identifier = method.identifier
            pkMethod.detail = method.detail
            return pkMethod
        }
    }

    private static func shippingMethodAmount(_ method: ShippingMethod) throws -> NSDecimalNumber {
        let amount = try method.amount.decimalNumber(for: method.label)
        guard amount.decimalValue >= Decimal.zero else {
            throw PaymentFailure.configuration(ErrorMessage.negativeShippingMethodAmount(method.label))
        }
        return amount
    }

    /// The payment items, then the selected shipping method as its own line,
    /// then `laterCharges`, then the total of what is charged now, labelled
    /// with `merchantName`. Internal so the sheet updates and the unit tests
    /// can rebuild it.
    static func buildSummaryItems(
        _ paymentItems: [PaymentItem],
        shippingMethod: ShippingMethod?,
        merchantName: String,
        laterCharges: [PKPaymentSummaryItem]
    ) throws -> [PKPaymentSummaryItem] {
        let amounts = try paymentItems.map { try $0.amount.decimalNumber(for: $0.label) }

        // Checked without shipping: methods are never negative, so then every
        // method the payer can pick keeps the total valid.
        var totalAmount = amounts.reduce(Decimal.zero) { partialResult, amount in
            partialResult + amount.decimalValue
        }
        guard totalAmount >= Decimal.zero else {
            throw PaymentFailure.configuration(ErrorMessage.negativeTotal)
        }

        var lineItems = zip(paymentItems, amounts).map { item, amount in
            let pkItem = PKPaymentSummaryItem(label: item.label, amount: amount)
            pkItem.type = item.type == .final ? .final : .pending
            return pkItem
        }

        if let method = shippingMethod {
            let amount = try shippingMethodAmount(method)
            let shippingItem = PKShippingMethod(label: method.label, amount: amount)
            shippingItem.identifier = method.identifier
            lineItems.append(shippingItem)
            totalAmount += amount.decimalValue
        }

        // Shown, not charged now, so they stay out of the total.
        lineItems += laterCharges

        // PassKit shows the last item as the grand total ("Pay <label>"), so
        // always append one labelled with the merchant, even for a single item.
        let totalItem = PKPaymentSummaryItem(
            label: merchantName,
            amount: NSDecimalNumber(decimal: totalAmount)
        )
        // The total is only as final as its least final item.
        totalItem.type = paymentItems.contains { $0.type == .pending } ? .pending : .final

        return lineItems + [totalItem]
    }

    static func resolveMerchantName(from request: PaymentRequest) -> String {
        let candidates = [
            request.merchantName,
            Bundle.main.object(forInfoDictionaryKey: BundleKey.displayName) as? String,
            Bundle.main.object(forInfoDictionaryKey: BundleKey.bundleName) as? String,
        ]
        for candidate in candidates {
            if let name = candidate?.trimmingCharacters(in: CharacterSet.whitespacesAndNewlines),
               !name.isEmpty {
                return name
            }
        }
        return ProcessInfo.processInfo.processName
    }
    
    static func buildMerchantCapabilities(_ capabilities: [String]) throws -> PKMerchantCapability {
        var merchantCapabilities: PKMerchantCapability = []
        for capability in capabilities {
            switch capability.uppercased() {
            case "3DS": merchantCapabilities.insert(.capability3DS)
            case "EMV": merchantCapabilities.insert(.capabilityEMV)
            case "CREDIT": merchantCapabilities.insert(.capabilityCredit)
            case "DEBIT": merchantCapabilities.insert(.capabilityDebit)
            default:
                throw PaymentFailure.configuration(ErrorMessage.unknownMerchantCapability(capability))
            }
        }
        // PassKit requires 3DS or EMV. EMV only covers China UnionPay, so
        // every other card needs 3DS; Credit and Debit just filter card types.
        if merchantCapabilities.isDisjoint(with: [.capability3DS, .capabilityEMV]) {
            merchantCapabilities.insert(.capability3DS)
        }
        return merchantCapabilities
    }
    
    /// Same rules and messages as Android: an unknown name fails, a network
    /// this iOS version lacks is left out, and at least one must be left.
    static func buildSupportedNetworks(_ names: [String]) throws -> [PKPaymentNetwork] {
        guard !names.isEmpty else {
            throw PaymentFailure.configuration(ErrorMessage.missingSupportedNetwork)
        }
        let networks = try convertNetworks(names)
        guard !networks.isEmpty else {
            throw PaymentFailure.configuration(ErrorMessage.unavailableNetworks(names))
        }
        return networks
    }

    /// The PassKit networks for these names that this iOS version has,
    /// without duplicates. Fails for a name that is not a `PaymentNetwork`.
    static func convertNetworks(_ names: [String]) throws -> [PKPaymentNetwork] {
        var networks: [PKPaymentNetwork] = []
        for name in names {
            guard let network = PassKitTypeMapper.paymentNetwork(named: name) else {
                throw PaymentFailure.configuration(ErrorMessage.unknownNetwork(name))
            }
            if let pkNetwork = PassKitTypeMapper.convertToPKPaymentNetwork(network),
               !networks.contains(pkNetwork) {
                networks.append(pkNetwork)
            }
        }
        return networks
    }
    
    private static func convertShippingType(_ type: String) throws -> PKShippingType {
        switch type {
        case "shipping": return .shipping
        case "delivery": return .delivery
        case "storePickup": return .storePickup
        case "servicePickup": return .servicePickup
        default:
            throw PaymentFailure.configuration(ErrorMessage.unknownShippingType(type))
        }
    }
    
    /// Checks the code on every iOS version, so a bad one fails the same
    /// everywhere; only iOS 18 and later can use it.
    private static func configureMerchantCategoryCode(_ paymentRequest: PKPaymentRequest, code: Double?) throws {
        guard let code = code else { return }
        guard let rawValue = Int16(exactly: code), (0...9999).contains(rawValue) else {
            throw PaymentFailure.configuration(ErrorMessage.invalidMerchantCategoryCode(code))
        }
        if #available(iOS 18.0, *) {
            paymentRequest.merchantCategoryCode = PKPaymentRequest.MerchantCategoryCode(rawValue: rawValue)
        }
    }

    /// The `ApplePayLaterAvailability` values, so iOS before 17 checks them too.
    private enum ApplePayLater: String {
        case available, itemIneligible, recurringTransaction
    }

    /// Checks the value on every iOS version, like the category code;
    /// Apple Pay Later needs iOS 17.
    private static func configureApplePayLater(_ paymentRequest: PKPaymentRequest, availability: String?) throws {
        guard let availability = availability else { return }
        guard let value = ApplePayLater(rawValue: availability) else {
            throw PaymentFailure.configuration(ErrorMessage.unknownApplePayLaterAvailability(availability))
        }
        guard #available(iOS 17.0, *) else { return }
        switch value {
        case .available: paymentRequest.applePayLaterAvailability = .available
        case .itemIneligible: paymentRequest.applePayLaterAvailability = .unavailable(.itemIneligible)
        case .recurringTransaction: paymentRequest.applePayLaterAvailability = .unavailable(.recurringTransaction)
        }
    }

    private static func configureContactRequirements(_ paymentRequest: PKPaymentRequest, request: PaymentRequest) {
        if request.billingContactRequired == true {
            paymentRequest.requiredBillingContactFields = [.postalAddress, .name]
        }

        // Apple Pay returns email and phone only with the shipping contact.
        var shippingFields: Set<PKContactField> = []
        if request.shippingContactRequired == true {
            shippingFields.formUnion([.postalAddress, .name])
        }
        if request.emailRequired == true {
            shippingFields.insert(.emailAddress)
        }
        if request.phoneNumberRequired == true {
            shippingFields.insert(.phoneNumber)
        }
        paymentRequest.requiredShippingContactFields = shippingFields
    }
}

// MARK: - Payment Readiness

// Internal, not private, so the NitroPay unit tests can reach it.
enum PaymentReadiness {
    // Checked when the caller names no networks, like the hook's default.
    static let defaultNetworks = ["visa", "mastercard", "amex", "discover"]

    /// Rejects what the payment would refuse, with the same error.
    static func hasActiveCard(networks: [String], merchantCapabilities: [String]?) throws -> Bool {
        let capabilities = try PaymentRequestBuilder.buildMerchantCapabilities(merchantCapabilities ?? [])
        let paymentNetworks = try PaymentRequestBuilder.buildSupportedNetworks(networks)
        return PKPaymentAuthorizationViewController.canMakePayments(
            usingNetworks: paymentNetworks,
            capabilities: capabilities
        )
    }
}

// MARK: - Payment Token Converter

private struct PaymentTokenConverter {
    
    static func convert(_ pkToken: PKPaymentToken) -> PaymentToken {
        let paymentMethod = convertPaymentMethod(pkToken.paymentMethod)
        
        return PaymentToken.init(
            paymentMethod: paymentMethod,
            transactionIdentifier: pkToken.transactionIdentifier,
            paymentData: pkToken.paymentData.base64EncodedString()
        )
    }
    
    private static func convertPaymentMethod(_ pkMethod: PKPaymentMethod) -> PaymentMethod {
        return PaymentMethod.init(
            displayName: pkMethod.displayName,
            network: pkMethod.network.map { PassKitTypeMapper.convert($0) },
            type: PassKitTypeMapper.convert(pkMethod.type),
            secureElementPass: convertSecureElementPass(pkMethod),
            billingAddress: convertBillingAddress(pkMethod),
            // Google Pay only
            assuranceDetails: nil
        )
    }
    
    private static func convertSecureElementPass(_ pkMethod: PKPaymentMethod) -> PKSecureElementPass? {
        if #available(iOS 13.4, *) {
            guard let pkSecureElementPass = pkMethod.secureElementPass else { return nil }
            return PassKitTypeMapper.convert(pkSecureElementPass)
        }
        return nil
    }
    
    private static func convertBillingAddress(_ pkMethod: PKPaymentMethod) -> CNContact? {
        if #available(iOS 13.0, *) {
            guard let billingAddress = pkMethod.billingAddress else { return nil }
            return PassKitTypeMapper.convert(billingAddress)
        }
        return nil
    }
}

// MARK: - Payment Results

private enum PaymentResultFactory {

    static func success(token: PaymentToken, details: PaymentDetails) -> PaymentResult {
        return PaymentResult.init(
            status: .success,
            code: nil,
            success: true,
            token: token,
            error: nil,
            billingContact: details.billingContact,
            shippingContact: details.shippingContact,
            emailAddress: details.emailAddress,
            phoneNumber: details.phoneNumber,
            shippingMethod: details.shippingMethod,
            couponCode: details.couponCode
        )
    }

    static func failure(_ failure: PaymentFailure) -> PaymentResult {
        return PaymentResult.init(
            status: failure.status,
            code: failure.code,
            success: false,
            token: nil,
            error: failure.message,
            billingContact: nil,
            shippingContact: nil,
            emailAddress: nil,
            phoneNumber: nil,
            shippingMethod: nil,
            couponCode: nil
        )
    }

    static func failure(_ code: PaymentErrorCode, _ message: String) -> PaymentResult {
        return failure(PaymentFailure(code: code, message: message))
    }

    /// An `onAuthorize` that rejected.
    static func authorizationFailure(_ error: Error) -> PaymentResult {
        // Nitro reports JS rejections as `RuntimeError`, whose description is the message.
        return failure(.providerError, String(describing: error))
    }

    static func from(
        _ authorization: PaymentAuthorizationResult,
        token: PaymentToken,
        details: PaymentDetails
    ) -> PaymentResult {
        switch authorization.status {
        case .success:
            return success(token: token, details: details)
        case .failure:
            return failure(.providerError, authorization.error ?? ErrorMessage.authorizationFailed)
        }
    }
}

// MARK: - Payment Sheet

/// What the handler needs from `PKPaymentAuthorizationController`, so the
/// unit tests can stand in a sheet that PassKit refuses to present.
protocol PaymentSheet: AnyObject {
    var delegate: PKPaymentAuthorizationControllerDelegate? { get set }
    func present(completion: (@Sendable (Bool) -> Void)?)
}

extension PKPaymentAuthorizationController: PaymentSheet {}

/// Presents the Apple Pay sheet and holds it until `release()`: the sheet's
/// delegate is weak, and no view controller owns it. Main thread only.
/// Internal, not private, so the NitroPay unit tests can reach it.
final class PaymentSheetPresenter {
    private let makeSheet: (PKPaymentRequest) -> PaymentSheet?
    private var sheet: PaymentSheet?

    init(makeSheet: @escaping (PKPaymentRequest) -> PaymentSheet? = PaymentSheetPresenter.makePassKitSheet) {
        self.makeSheet = makeSheet
    }

    /// Calls `onFailure` when there is no sheet. PassKit then calls no
    /// delegate method, so `onFailure` is the payment's only chance to settle.
    /// Calls `onPresented` on the main thread once the sheet has appeared,
    /// with the `SheetCloseTiming.uptime()` at which PassKit reported it.
    func present(
        _ request: PKPaymentRequest,
        delegate: PKPaymentAuthorizationControllerDelegate,
        onFailure: @escaping (PaymentFailure) -> Void,
        onPresented: @escaping (TimeInterval) -> Void = { _ in }
    ) {
        guard let sheet = makeSheet(request) else {
            onFailure(PaymentFailure(code: .notAvailable, message: ErrorMessage.unableToCreate))
            return
        }
        sheet.delegate = delegate
        self.sheet = sheet
        sheet.present { presented in
            // Before the hop, so a busy main thread doesn't count as time on screen.
            let presentedAt = SheetCloseTiming.uptime()
            // PassKit does not say which thread this runs on.
            DispatchQueue.main.async {
                guard presented else {
                    onFailure(PaymentFailure(code: .notAvailable, message: ErrorMessage.unableToPresent))
                    return
                }
                onPresented(presentedAt)
            }
        }
    }

    func release() {
        sheet = nil
    }

    static func makePassKitSheet(for request: PKPaymentRequest) -> PaymentSheet? {
        // The controller's initializer never fails, but the view controller's
        // returns nil when the device cannot pay or the request is invalid.
        guard PKPaymentAuthorizationViewController(paymentRequest: request) != nil else {
            return nil
        }
        return PKPaymentAuthorizationController(paymentRequest: request)
    }
}

// MARK: - Payment Sheet Session

/// The sheet's state and what to do on each PassKit callback, without the
/// PassKit objects, so the NitroPay unit tests can drive it. Main thread only.
final class PaymentSheetSession {
    /// The cart the sheet shows and the payer's changes to it.
    let sheet: PaymentSheetUpdater
    private let onAuthorize: AuthorizeCallback?
    private let timeout: TimeInterval
    private let report: (PaymentResult) -> Void
    private let closeTiming: SheetCloseTiming
    private let warn: (String) -> Void
    private var authorizedResult: PaymentResult?
    private var isAuthorizing: Bool = false
    private var finishedWhileAuthorizing: Bool = false

    init(
        request: PaymentRequest,
        paymentRequest: PKPaymentRequest,
        onAuthorize: AuthorizeCallback?,
        sheetCallbacks: PaymentSheetCallbacks = PaymentSheetCallbacks(),
        timeout: TimeInterval = callbackTimeout,
        closeTiming: SheetCloseTiming = SheetCloseTiming(),
        warn: @escaping (String) -> Void = PayLog.warn,
        report: @escaping (PaymentResult) -> Void
    ) {
        self.sheet = PaymentSheetUpdater(
            request: request,
            paymentRequest: paymentRequest,
            callbacks: sheetCallbacks,
            timeout: timeout
        )
        self.onAuthorize = onAuthorize
        self.timeout = timeout
        self.report = report
        self.closeTiming = closeTiming
        self.warn = warn
    }

    /// The request's entry for the method the payer authorized with, or the
    /// last one selected when the payment has none.
    func shippingMethod(authorizedWith identifier: String?) -> ShippingMethod? {
        return sheet.shippingMethod(withIdentifier: identifier) ?? sheet.selectedShippingMethod
    }

    /// Asks `onAuthorize` for the outcome and completes the attempt with it.
    func authorize(
        token: PaymentToken,
        details: PaymentDetails,
        completion: @escaping (PKPaymentAuthorizationResult) -> Void
    ) {
        guard let onAuthorize else {
            let result = PaymentResultFactory.success(token: token, details: details)
            authorizedResult = result
            completion(Self.authorizationResult(for: result))
            return
        }

        // PassKit calls this again when the user retries after a failure, so
        // each attempt completes its own handler exactly once.
        isAuthorizing = true
        let attempt = AuthorizationAttempt(
            timeout: timeout,
            timeoutResult: PaymentResultFactory.failure(.providerError, ErrorMessage.authorizationTimedOut)
        ) { result in
            self.isAuthorizing = false
            self.authorizedResult = result
            completion(Self.authorizationResult(for: result))
            if self.finishedWhileAuthorizing {
                self.reportAuthorizedResult()
            }
        }
        // Nitro settles JS promises on the JS thread.
        let settleOnMain = { (result: PaymentResult) in
            DispatchQueue.main.async { attempt.settle(result) }
        }

        onAuthorize(token, details)
            .then { authorization in
                authorization
                    .then { settleOnMain(PaymentResultFactory.from($0, token: token, details: details)) }
                    .catch { settleOnMain(PaymentResultFactory.authorizationFailure($0)) }
            }
            .catch { settleOnMain(PaymentResultFactory.authorizationFailure($0)) }
    }

    /// Notes that the sheet finished appearing at `presentedAt`, on the
    /// session's clock.
    func sheetDidPresent(at presentedAt: TimeInterval) {
        closeTiming.sheetPresented(at: presentedAt)
    }

    /// Notes that PassKit has started to close the sheet. Called before the
    /// dismiss animation, so the animation doesn't count as time on screen.
    func sheetWillDismiss() {
        closeTiming.sheetClosed()
    }

    /// Reports the payment's result once the sheet has closed.
    func sheetDidFinish() {
        // Report the merchant's outcome, not a cancellation, once it arrives.
        if isAuthorizing {
            finishedWhileAuthorizing = true
            return
        }
        if authorizedResult != nil {
            reportAuthorizedResult()
            return
        }
        // PassKit doesn't say why a sheet closed before authorization, so a
        // sheet that closes by itself also reports a cancel. Debug builds log
        // a warning when it closed right after appearing.
        if closeTiming.closedEarly {
            warn(ErrorMessage.sheetClosedEarly)
        }
        report(PaymentResultFactory.failure(.cancelled, ErrorMessage.paymentCancelled))
    }

    private func reportAuthorizedResult() {
        guard let authorizedResult else { return }
        // The result holds the token, which JS now owns.
        self.authorizedResult = nil
        report(authorizedResult)
    }

    private static func authorizationResult(for result: PaymentResult) -> PKPaymentAuthorizationResult {
        return PKPaymentAuthorizationResult(status: result.success ? .success : .failure, errors: nil)
    }
}

// MARK: - Payment Delegate

/// Hands PassKit's callbacks to a `PaymentSheetSession`. Internal, not
/// private, so the NitroPay unit tests can reach it.
final class PaymentDelegate: NSObject, PKPaymentAuthorizationControllerDelegate {
    private let session: PaymentSheetSession
    private let paymentRequest: PKPaymentRequest
    private let hasSheetCallbacks: Bool

    init(session: PaymentSheetSession, paymentRequest: PKPaymentRequest, hasSheetCallbacks: Bool) {
        self.session = session
        self.paymentRequest = paymentRequest
        self.hasSheetCallbacks = hasSheetCallbacks
    }

    /// Changes PassKit reports only to a delegate that implements them.
    static let sheetChangeSelectors: Set<Selector> = [
        #selector(paymentAuthorizationController(_:didSelectShippingContact:handler:)),
        #selector(paymentAuthorizationController(_:didSelectPaymentMethod:handler:)),
        #selector(paymentAuthorizationController(_:didChangeCouponCode:handler:)),
    ]

    // Without sheet callbacks, PassKit handles these changes itself, as before
    // they existed. Internal so the unit tests can check it.
    static func responds(to selector: Selector, hasSheetCallbacks: Bool) -> Bool {
        return hasSheetCallbacks || !sheetChangeSelectors.contains(selector)
    }

    override func responds(to aSelector: Selector!) -> Bool {
        return Self.responds(to: aSelector, hasSheetCallbacks: hasSheetCallbacks)
            && super.responds(to: aSelector)
    }

    // PassKit waits for each completion. `session.sheet` calls it on the main thread.

    func paymentAuthorizationController(
        _ controller: PKPaymentAuthorizationController,
        didSelectShippingMethod shippingMethod: PKShippingMethod,
        handler completion: @escaping (PKPaymentRequestShippingMethodUpdate) -> Void
    ) {
        session.sheet.shippingMethodChanged(to: shippingMethod, completion: completion)
    }

    func paymentAuthorizationController(
        _ controller: PKPaymentAuthorizationController,
        didSelectShippingContact contact: PKContact,
        handler completion: @escaping (PKPaymentRequestShippingContactUpdate) -> Void
    ) {
        session.sheet.shippingAddressChanged(to: contact, completion: completion)
    }

    func paymentAuthorizationController(
        _ controller: PKPaymentAuthorizationController,
        didSelectPaymentMethod paymentMethod: PKPaymentMethod,
        handler completion: @escaping (PKPaymentRequestPaymentMethodUpdate) -> Void
    ) {
        session.sheet.paymentMethodChanged(to: paymentMethod, completion: completion)
    }

    func paymentAuthorizationController(
        _ controller: PKPaymentAuthorizationController,
        didChangeCouponCode couponCode: String,
        handler completion: @escaping (PKPaymentRequestCouponCodeUpdate) -> Void
    ) {
        session.sheet.couponCodeChanged(to: couponCode, completion: completion)
    }

    func paymentAuthorizationController(
        _ controller: PKPaymentAuthorizationController,
        didAuthorizePayment payment: PKPayment,
        handler completion: @escaping (PKPaymentAuthorizationResult) -> Void
    ) {
        let details = PassKitTypeMapper.convertPaymentDetails(
            billingContact: payment.billingContact,
            shippingContact: payment.shippingContact,
            requiredBillingFields: paymentRequest.requiredBillingContactFields,
            requiredShippingFields: paymentRequest.requiredShippingContactFields,
            shippingMethod: session.shippingMethod(authorizedWith: payment.shippingMethod?.identifier),
            couponCode: session.sheet.selection.couponCode
        )
        session.authorize(
            token: PaymentTokenConverter.convert(payment.token),
            details: details,
            completion: completion
        )
    }

    func paymentAuthorizationControllerDidFinish(_ controller: PKPaymentAuthorizationController) {
        session.sheetWillDismiss()
        controller.dismiss {
            // PassKit does not say which thread this runs on.
            DispatchQueue.main.async {
                self.session.sheetDidFinish()
            }
        }
    }

    // Required on visionOS. PassKit shows the sheet on this window's scene. A
    // scene is still foregroundInactive right after a system alert closes.
    func presentationWindow(for controller: PKPaymentAuthorizationController) -> UIWindow? {
        let windows = UIApplication.shared.connectedScenes
            .compactMap { $0 as? UIWindowScene }
            .filter { $0.activationState == .foregroundActive || $0.activationState == .foregroundInactive }
            .flatMap(\.windows)
        return windows.first(where: \.isKeyWindow) ?? windows.first
    }
}

// MARK: - Hybrid Payment Handler

class HybridPaymentHandler: HybridPaymentHandlerSpec {
    private let pendingPayment = PendingPayment<PaymentResult>()
    // Main thread only
    private let sheetPresenter: PaymentSheetPresenter
    private var delegate: PaymentDelegate?

    init(sheetPresenter: PaymentSheetPresenter = PaymentSheetPresenter()) {
        self.sheetPresenter = sheetPresenter
        super.init()
    }

    // MARK: - Public Methods
    
    // PassKit asks the Wallet service, so both checks run off the JS thread.
    // Its `canMakePayments` class methods may be called from any thread.
    func payServiceStatus(options: PayServiceStatusOptions?) throws -> Promise<PayServiceStatus> {
        let networks = options?.supportedNetworks ?? PaymentReadiness.defaultNetworks
        let merchantCapabilities = options?.merchantCapabilities
        return Promise.parallel {
            PayServiceStatus(
                isSupported: PKPaymentAuthorizationViewController.canMakePayments(),
                hasActiveCard: try PaymentReadiness.hasActiveCard(
                    networks: networks,
                    merchantCapabilities: merchantCapabilities
                )
            )
        }
    }
    
    func openPaymentSetup(options: OpenPaymentSetupOptions?) throws {
        let merchantIdentifier = PaymentRequestBuilder.resolveMerchantIdentifier(
            override: options?.applePayMerchantIdentifier
        )
        // Hands over to Wallet (Settings on iPad); does nothing without Apple Pay support.
        DispatchQueue.main.async {
            let library = PKPassLibrary()
            // iOS and visionOS 26.4 attribute a card added in the setup to the merchant ID.
            // Needs the 26.4 SDK, which ships with Swift 6.3.
            #if compiler(>=6.3)
            if #available(iOS 26.4, visionOS 26.4, *), let merchantIdentifier {
                library.openPaymentSetup(merchantIdentifier: merchantIdentifier)
                return
            }
            #endif
            library.openPaymentSetup()
        }
    }
    
    func isPaymentInProgress() throws -> Bool {
        return pendingPayment.isInProgress
    }
    
    func startPayment(request: PaymentRequest, options: StartPaymentOptions?) throws -> Promise<PaymentResult> {
        let promise = Promise<PaymentResult>()
        
        // Claim on the calling (JS) thread, so isPaymentInProgress() sees the
        // payment before the sheet is presented. Reject overlaps without
        // touching the in-flight payment, so its promise still settles.
        guard pendingPayment.tryBegin({ result in promise.resolve(withResult: result) }) else {
            promise.resolve(withResult: PaymentResultFactory.failure(.inProgress, ErrorMessage.paymentInProgress))
            return promise
        }
        let onAuthorize = options?.onAuthorize
        let sheetCallbacks = PaymentSheetCallbacks(options)
        
        DispatchQueue.main.async {
            do {
                try self.performPayment(request: request, onAuthorize: onAuthorize, sheetCallbacks: sheetCallbacks)
            } catch let failure as PaymentFailure {
                self.handlePaymentResult(PaymentResultFactory.failure(failure))
            } catch {
                self.handlePaymentResult(PaymentResultFactory.failure(.unknown, error.localizedDescription))
            }
        }
        
        return promise
    }
    
    // MARK: - Internal Methods
    
    func handlePaymentResult(_ result: PaymentResult) {
        delegate = nil
        sheetPresenter.release()
        // One-shot settle: Nitro Promise crashes on a second resolve/reject.
        pendingPayment.settle(result)
    }
    
    // MARK: - Private Methods
    
    private func performPayment(
        request: PaymentRequest,
        onAuthorize: AuthorizeCallback?,
        sheetCallbacks: PaymentSheetCallbacks
    ) throws {
        let paymentRequest = try PaymentRequestBuilder.build(from: request)
        try PaymentRequestBuilder.configureCouponCode(
            paymentRequest,
            couponCode: request.couponCode,
            hasCallback: sheetCallbacks.onCouponCodeChange != nil
        )

        let session = PaymentSheetSession(
            request: request,
            paymentRequest: paymentRequest,
            onAuthorize: onAuthorize,
            sheetCallbacks: sheetCallbacks,
            report: { [weak self] in self?.handlePaymentResult($0) }
        )
        let delegate = PaymentDelegate(
            session: session,
            paymentRequest: paymentRequest,
            hasSheetCallbacks: !sheetCallbacks.isEmpty
        )
        self.delegate = delegate

        // The sheet has its own window, so a view controller of the app that
        // is busy presenting or dismissing can neither refuse nor close it.
        sheetPresenter.present(
            paymentRequest,
            delegate: delegate,
            onFailure: { self.handlePaymentResult(PaymentResultFactory.failure($0)) },
            onPresented: { [weak session] in session?.sheetDidPresent(at: $0) }
        )
    }
}
