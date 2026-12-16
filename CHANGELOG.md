# Changelog

All notable changes to this project are documented in this file.

## Unreleased

### Added

- **`googlePayGatewayParameters`** in `PaymentRequest` and the `usePaymentCheckout` config: extra
  keys merged into the card's `tokenizationSpecification.parameters` for `'gateway'` tokenization,
  for gateways that don't use `gatewayMerchantId`. Stripe needs it: `googlePayGateway: 'stripe'` with
  `{ 'stripe:version': '2018-10-31', 'stripe:publishableKey': 'pk_live_…' }` now sends what Stripe
  expects, with no `gatewayMerchantId`, where the library used to send only `gateway` and
  `gatewayMerchantId` and the token couldn't be charged. In `PRODUCTION`, `'gateway'` tokenization
  now requires `googlePayGatewayMerchantId` or a non-empty `googlePayGatewayParameters`, instead of
  always `googlePayGatewayMerchantId`. On Android, in every environment, the parameters need
  `googlePayGateway`, a blank key or value fails with `code: 'CONFIGURATION'`, and a `gateway` or
  `gatewayMerchantId` key must match its own field when that is set. In `TEST`, the `example`
  gateway's merchant ID is sent only when neither is given. A value that isn't a string fails on
  both platforms. Requests without the field are unchanged. Android only; iOS and `'direct'`
  tokenization ignore it.
- **`googlePayAssuranceDetailsRequired`** in `PaymentRequest` and the `usePaymentCheckout` config.
  `true` sends Google Pay's `assuranceDetailsRequired` in the payment request, and the token's
  `paymentMethod.assuranceDetails` (`GooglePayAssuranceDetails`: `accountVerified`,
  `cardHolderAuthenticated`) reports whether Google verified the card and authenticated the
  cardholder, in `onAuthorize` and the result. When both are `true`, Google says the payment
  needs no 3-D Secure step-up. The details are not in the encrypted token, so your server gets
  them only from your app, unsigned: treat them as a risk signal. Omitted or `false`, the request
  and the result are unchanged. Android only
  ([#88](https://github.com/gmi-software/react-native-pay/issues/88)).
- **Google Pay `DIRECT` tokenization.** `PaymentRequest` and `usePaymentCheckout` add
  `googlePayTokenization`. `{ type: 'direct', publicKey }` has Google encrypt the token with your
  own EC public key (`protocolVersion: "ECv2"`), for a PCI DSS compliant server that decrypts it;
  it needs Google's approval. A missing `publicKey` fails with `'CONFIGURATION'` in every
  environment, and `PRODUCTION` then needs no gateway values. Omitted or `{ type: 'gateway' }`
  sends the same request as before. See
  [Direct tokenization](https://github.com/gmi-software/react-native-pay/blob/main/docs/setup/android-google-pay.md#direct-tokenization)
  ([#89](https://github.com/gmi-software/react-native-pay/issues/89)).
- **ISO 3166-2 region codes in Google Pay addresses.** `CNPostalAddress` adds
  `isoAdministrativeArea`, the region as an ISO 3166-2 code such as `'US-CA'`, for tax and shipping
  systems that need a code rather than the free-text `state`. Android now requests full billing
  addresses and shipping addresses in Google Pay's `FULL-ISO3166` format, which is `FULL` plus that
  code. A `MIN` billing address, requested for a phone number alone, is unchanged. Apple Pay has no
  such code, so it is always omitted on iOS
  ([#90](https://github.com/gmi-software/react-native-pay/issues/90)).
- **`pix` and `ewallet` Google Pay buttons.** `GooglePayButtonType` adds `'pix'` and `'ewallet'`,
  Google's `PIX` and `EWALLET` button types. `'pix'` shows "Direct Pix payment"; Google Play
  services draws `'ewallet'` like `'buy'` so far. They change only the button: the sheet still
  offers cards ([#91](https://github.com/gmi-software/react-native-pay/issues/91)).
- **Apple Pay networks from iOS 26.2 to 27.** `PaymentNetwork` adds `conecs` (iOS 26.2),
  `elCorteIngles` (iOS 26.4) and `ruPay`, `verve`, `humo`, `uzCard`, `payPak`, `maal` and `elcard`
  (iOS 27). A request may name them, and a card on one of them is reported by name instead of
  `'unknown'`. Each needs an app built with the Xcode whose iOS SDK adds it (26.2, 26.4 or 27);
  an older Xcode still builds and leaves it out. Google Pay offers none of them
  ([#79](https://github.com/gmi-software/react-native-pay/issues/79)).
- **Cart updates in the Google Pay sheet.** Android now calls `onShippingAddressChange`,
  `onShippingMethodChange` and `onPaymentMethodChange` through Google Pay's payment data callbacks
  (`SHIPPING_ADDRESS`, `SHIPPING_OPTION`, `PAYMENT_METHOD`), with the same `PaymentSheetSelection`,
  `PaymentSheetUpdate` and 25-second limit as iOS. Every answer carries the whole cart, because
  Google Pay never adds a shipping option's price itself. The callbacks need a one-off payment:
  Google Pay can't update `recurring`, `deferred` or `automaticReload` payments, and a debug build
  logs the callbacks it won't call. With a sheet callback, the payer picks the shipping method in
  the sheet (see Changed). An `error` from `onPaymentMethodChange` isn't shown, and Google
  Pay has no coupon field. Without `onAuthorize`, the library accepts the payment in the sheet,
  since Google Pay needs its authorization callback with the others. See
  [On Android](https://github.com/gmi-software/react-native-pay/blob/main/docs/guides/dynamic-cart.md#on-android)
  ([#72](https://github.com/gmi-software/react-native-pay/issues/72)).
- **`onAuthorize` inside the Google Pay sheet.** With `onAuthorize`, Android now asks Google Pay
  for its `PAYMENT_AUTHORIZATION` callback, so the sheet stays open until your callback settles and
  shows success or failure, as Apple Pay does. A failure shows your `PaymentAuthorizationResult.error`
  to the payer ("Payment authorization failed" without one, or after a rejection), and the payer can
  retry from the same sheet, which calls `onAuthorize` again with a new token. Closing the sheet
  after a decline reports the decline, not a cancel. The library's manifest declares the
  `PaymentDataCallbacksService` that Google Play services binds, and a headless JS task keeps JS
  timers running while `onAuthorize` runs under the sheet. If Google Pay returns a payment
  without calling back, `onAuthorize` runs after the sheet as before. Without `onAuthorize` or a
  sheet callback, the request is unchanged
  ([#72](https://github.com/gmi-software/react-native-pay/issues/72)).
- **`googlePayCheckoutOption`** in `PaymentRequest` and the `usePaymentCheckout` config
  (`GooglePayCheckoutOption`: `'default'`, `'completeImmediatePurchase'`, `'continueToReview'`)
  sets the Google Pay sheet's button label ("Continue" or "Pay", "Pay now", "Review Order") through
  `transactionInfo.checkoutOption`. `'completeImmediatePurchase'` with a `'pending'` item fails with
  `code: 'CONFIGURATION'` before the sheet opens. Without the option the request is unchanged. No
  effect on `recurring`, `deferred` and `automaticReload` payments. Android only
  ([#85](https://github.com/gmi-software/react-native-pay/issues/85)).
- **`googlePayAllowPrepaidCards`** in `PaymentRequest`, the `usePaymentCheckout` config,
  `PayServiceStatusOptions` and the `GooglePayButton` props. `false` sends Google Pay's
  `allowPrepaidCards: false`, so the payer can't pick a prepaid card your gateway or risk policy
  would refuse. Each takes its own value, so pass the payment's value to `payServiceStatus` and
  `GooglePayButton` too; `usePaymentCheckout` passes it to its availability check, and
  `paymentRequest.googlePayAllowPrepaidCards` gives it for the button. Omitted or `true`, the
  requests are unchanged. Android only
  ([#87](https://github.com/gmi-software/react-native-pay/issues/87)).
- **`applePayMerchantCategoryCode`** and **`applePayLaterAvailability`** in `PaymentRequest`.
  The first sets `PKPaymentRequest.merchantCategoryCode`, an ISO 18245 code from 0 to 9999, so
  Apple Pay leaves out the cards that don't accept the category (iOS 18 and later). The second
  (`ApplePayLaterAvailability`: `'available'`, `'itemIneligible'`, `'recurringTransaction'`) hides
  Apple Pay Later and tells the payer why (iOS 17 and later). Earlier iOS versions ignore them, but
  an invalid value fails with `code: 'CONFIGURATION'` on any iOS version. iOS only; Android ignores
  both ([#78](https://github.com/gmi-software/react-native-pay/issues/78)).
- **`PaymentError` with a `code`.** `usePaymentCheckout` now sets `error` to a `PaymentError`, an
  `Error` subclass whose `code` is a `PaymentErrorCode`: `'CONFIGURATION'` for an empty cart or an
  invalid request, `'UNKNOWN'` when native code threw, and the result's `code` (`'UNKNOWN'` if it
  has none) for a failed `PaymentResult`. `message` is unchanged. `error` keeps its `Error | null`
  type: narrow it with `error instanceof PaymentError` before reading `code`, from the render after
  the update ([#65](https://github.com/gmi-software/react-native-pay/issues/65)).
- **Cart updates in the Apple Pay sheet.** `StartPaymentOptions` and the `usePaymentCheckout`
  config take `onShippingAddressChange`, `onShippingMethodChange`, `onPaymentMethodChange` and
  `onCouponCodeChange`. Each gets the change and a `PaymentSheetSelection` of everything chosen so
  far, and returns a `PaymentSheetUpdate`: new `paymentItems`, new `shippingMethods` or a
  `PaymentSheetError` for the payer, such as an address you don't deliver to or an invalid coupon.
  The coupon field appears only with `onCouponCodeChange`; `PaymentRequest.couponCode` sets a code
  already applied, and the accepted code is `PaymentDetails.couponCode`. A callback that fails,
  times out after 25 seconds or returns an invalid update leaves the sheet as it was. With
  `applePayMultiTokenContexts`, an update must keep the total. Android calls them too, except
  `onCouponCodeChange` (see above). See the
  [guide](https://github.com/gmi-software/react-native-pay/blob/main/docs/guides/dynamic-cart.md#update-the-cart-in-the-sheet)
  ([#77](https://github.com/gmi-software/react-native-pay/issues/77)).
- **Subscriptions and later payments.** `PaymentRequest` takes `recurring`, `deferred` or
  `automaticReload`, mapped to PassKit's `PKRecurringPaymentRequest`, `PKDeferredPaymentRequest`
  and `PKAutomaticReloadPaymentRequest` on iOS, and to Google Pay's `recurringTransactionInfo`,
  `deferredTransactionInfo` and `automaticReloadTransactionInfo` on Android. The sheet shows the
  schedule and the payment asks for a merchant token (Apple Pay returns a device token when the
  card's network has none). `paymentItems` stay what is charged today, and the later charges are
  added to the sheet outside the total. `normalizePaymentRequest` checks them against the stricter
  of Apple Pay's and Google Pay's rules. Below iOS 16 (16.4 for `deferred`) the payment fails with
  `code: 'NOT_AVAILABLE'`. See the
  [guide](https://github.com/gmi-software/react-native-pay/blob/main/docs/guides/merchant-tokens.md).
- **Payments to several merchants (iOS).** `PaymentRequest.applePayMultiTokenContexts` maps to
  PassKit's `multiTokenContexts`: one sheet pays several merchants, such as a marketplace order or
  a trip with a flight and a hotel. The result keeps its single `token`; each merchant's
  cryptogram is in its encrypted payment data, under `authenticationResponses`. The amounts must
  add up to exactly the total (PassKit refuses less, although Apple's documentation allows it),
  all shipping methods must cost the same, and the field can't be combined with `recurring`,
  `deferred` or `automaticReload`. Below iOS 16 the payment fails with `code: 'NOT_AVAILABLE'`; Android ignores
  it. See the [guide](https://github.com/gmi-software/react-native-pay/blob/main/docs/guides/multi-merchant.md).

### Changed

- **`GooglePayButtonType` has two more values**, `'pix'` and `'ewallet'` (see Added). An
  exhaustive `switch` over `GooglePayButtonType`, or a `Record<GooglePayButtonType, …>`, stops
  compiling until it handles them ([#91](https://github.com/gmi-software/react-native-pay/issues/91)).

- **`PaymentNetwork` has nine more values**, so `token.paymentMethod.network` can report
  `conecs`, `elCorteIngles`, `ruPay`, `verve`, `humo`, `uzCard`, `payPak`, `maal` or `elcard`
  for a card it reported as `'unknown'` before (see Added). An exhaustive `switch` over
  `PaymentNetwork` stops compiling until it handles them, and code that treats `'unknown'` as
  one of these cards now gets the network's name instead
  ([#79](https://github.com/gmi-software/react-native-pay/issues/79)).

- **Android: the payer picks the shipping method in the Google Pay sheet** when the payment has
  a sheet callback, `shippingContactRequired` and `shippingMethods`, as on iOS. Before, Android
  always charged the first method. `result.shippingMethod` and the `details` of `onAuthorize` hold
  the method the payer picked, so read them instead of assuming the first one. Without a sheet
  callback, `onAuthorize` alone included, Android still charges the first method
  ([#72](https://github.com/gmi-software/react-native-pay/issues/72)).

- **Breaking: `usePaymentCheckout().startPayment` never returns `null`.** An empty cart, an invalid
  request, a throwing in-progress check or a native throw now resolves with
  `{ status: 'failed', code, success: false, error }`, where `code` and `error` match the
  `PaymentError` the hook sets: `'CONFIGURATION'` for an empty cart or an invalid request, as
  `HybridPaymentHandler` returns for an invalid request, and `'UNKNOWN'` for a throw. The hook
  also sets `result` to that failed result, so an earlier success no longer stays in `result`
  next to the new `error`. The return type is `Promise<PaymentResult>`, and the caller can branch on
  `code` without waiting for the next render
  ([#65](https://github.com/gmi-software/react-native-pay/issues/65)).

- **`usePaymentCheckout` wraps a thrown error.** When native code, the request validation or the
  in-progress check throws, `error` is a `PaymentError` that holds the thrown value as
  `error.cause`, not the thrown value itself, and `String(error)` starts with `PaymentError:`. Read
  the original from `error.cause`; `error.message` is unchanged.

- **`HybridPaymentHandler.startPayment` validates the request**, as `usePaymentCheckout` and
  `createPaymentRequest` do. A request that fails `normalizePaymentRequest` resolves with
  `{ status: 'failed', code: 'CONFIGURATION', success: false, error }` without reaching native
  code. Before, iOS accepted float artefacts such as `0.1 + 0.2` and extra decimal places, while
  Android rejected them. Amounts are sent to native code as normalized decimal strings.
- **`normalizePaymentRequest` checks `currencyCode` and `countryCode`.** They must be upper-case
  ISO codes (`'USD'`, `'US'`); `'usd'` or `'USA'` now fail validation instead of reaching native
  code.
- **`HybridPaymentHandler` is no longer a Nitro `HybridObject`.** It is a plain object with
  `payServiceStatus`, `startPayment`, `isPaymentInProgress` and `openPaymentSetup`, typed as the
  new `PaymentHandlerMethods`. Code that used `HybridObject` members such as `name` or `dispose`,
  or typed it as `PaymentHandler`, can use the native object from the new `getPaymentHandler()`.
- **Android: the library depends on `play-services-wallet` 20.0.0** (was 19.3.0), and no longer
  uses the deprecated `AutoResolveHelper`. The Google Pay sheet's result is read with Google's
  `TaskResultContracts.GetPaymentDataResult`. A sheet result code Google Pay doesn't document now
  fails with `code: 'PROVIDER_ERROR'` instead of `'UNKNOWN'`.
- **iOS: the missing merchant ID error says how to fix it.** It still starts with "No Apple Pay
  merchant identifier configured", and now names the Info.plist key
  `ReactNativePayApplePayMerchantIdentifiers` and the `applePayMerchantIdentifier` override.

### Removed

- **`PaymentResult.transactionId`.** Deprecated in 0.1.0. It was a random ID generated on the
  device for each successful result, not an identifier from Apple, Google or your gateway, so it
  changed on every attempt and couldn't serve as an idempotency key.

### Migration

1. Stop reading `result.transactionId`. To key idempotency or match a payment to an order, use
   your order ID. To find the charge, use the ID your gateway returns when your server charges the
   token.
2. If you logged it or sent it to your server, drop it. On iOS, `result.token.transactionIdentifier`
   is Apple's identifier for the payment; it is missing on Android.
3. Replace `null` checks on what `usePaymentCheckout().startPayment()` returns, such as
   `if (!result)` or `result === null`, which no longer match: check
   `result.status === 'failed'` and read `result.code`. `result?.status` still works.
4. On Android, with a sheet callback and `shippingMethods`, charge the
   `shippingMethod` from `onAuthorize`'s `details` or the result, not the first method of the
   request.

### Fixed

- **Android: a `GooglePayButton` with an invalid configuration ignored taps.** When
  `supportedNetworks`, `googlePayAllowedAuthMethods` or `merchantCapabilities` was invalid, the
  button built before the props arrived stayed visible without an `onPress`. Every Google Pay
  button now calls the current `onPress`, and `GooglePayButton` warns about an invalid value in
  development.

### Docs

- A [Stripe cookbook](https://github.com/gmi-software/react-native-pay/blob/main/docs/integrations/stripe.md):
  Google Pay with Stripe's tokenization parameters, Apple Pay with a certificate from Stripe's
  request, turning either token into a Stripe token, and one PaymentIntent per order. The README
  and the Android setup page no longer show Stripe with a `googlePayGatewayMerchantId`, which
  Stripe doesn't use.
- The README backend sample no longer reads `charge` out of scope, and takes the amount from the
  order on the server. The Przelewy24 client gets the amount from the server and charges in
  `onAuthorize`.
- The docs say iOS reads the merchant ID from the Info.plist key the Expo plugin writes, not from the
  entitlements, and correct the token encoding, troubleshooting, compatibility and contributing pages.
- The docs moved from the Docusaurus site at gmi-software.github.io/react-native-pay to markdown in
  [`docs/`](https://github.com/gmi-software/react-native-pay/tree/main/docs), and the README is
  shorter: installation, a usage example and a table of the docs, which hold the API reference, the
  setup and the guides it used to repeat. The Apple Pay warnings of the iOS handler and the Expo
  plugin link there.

## 0.1.0 — 2026-10-27

This release changes the public API: read **Changed** before upgrading from 0.0.x. The changes
most apps need are: `usePaymentCheckout` returns `isSupported` and `hasActiveCard` instead of
`canMakePayments` and `canSetupCards`, `HybridPaymentHandler.payServiceStatus()` returns a
Promise, and the pay buttons take a plain function as `onPress`, without `callback()`.

### Added

- **`PaymentResult.status` and `PaymentResult.code` say how a payment ended.** `status` is
  `'success'`, `'cancelled'` or `'failed'`. `code` is set on every other result: `'CANCELLED'`,
  `'IN_PROGRESS'`, `'CONFIGURATION'` (missing merchant ID, invalid amount, Google Pay developer
  error), `'NOT_AVAILABLE'` (the device can't show the sheet), `'PROVIDER_ERROR'` (Apple Pay, Google
  Pay or `onAuthorize` failed, including the `onAuthorize` timeout) or `'UNKNOWN'`. Every native exit
  path of `startPayment` maps to one of them, so apps no longer need to match `error` strings to
  tell a cancel or a setup error from a decline. `success` and `error` stay as before. New types:
  `PaymentStatus` and `PaymentErrorCode`.
- **`HybridPaymentHandler.isPaymentInProgress()`** synchronously returns whether a payment started
  with `startPayment` (directly or by `usePaymentCheckout`) has not settled yet.
- **Billing and shipping addresses, email and phone number come back in the result.** Set
  `billingContactRequired`, `shippingContactRequired`, and the new `emailRequired` and
  `phoneNumberRequired`, in `PaymentRequest` or in the `usePaymentCheckout` config. They fill
  `billingContact`, `shippingContact`, `emailAddress` and `phoneNumber` on `PaymentResult`, on iOS
  and Android. `onAuthorize` receives the same fields as its second argument, so your server can
  check the address before it charges. Google Pay only collects a phone number with an address:
  without `shippingContactRequired`, Android asks for it with at least the billing name, country
  and postal code. New types: `PaymentContact`, `PaymentDetails` and `ShippingType`.
- **Shipping methods.** `PaymentRequest.shippingMethods` now takes `ShippingMethod` values
  (`identifier`, `label`, `amount`, `detail`). The selected method is shown as its own line,
  included in the total, and returned as `PaymentResult.shippingMethod` and in `onAuthorize`. On
  iOS the payer picks one, and the first is selected by default. Google Pay cannot offer a choice
  yet, so Android charges the first method. An empty or repeated `identifier`, a negative
  `amount`, or `paymentItems` that total less than zero without shipping fail the payment.
- **`googlePayAllowedAuthMethods`** in `PaymentRequest` and the `usePaymentCheckout` config
  (`GooglePayAuthMethod[]`: `'PAN_ONLY'`, `'CRYPTOGRAM_3DS'`) limits which Google Pay cards are
  accepted, for example device tokens only under SCA. Both by default, as before.
- **More card networks.** `PaymentNetwork` gains `cartesBancaires`, `chinaUnionPay`, `dankort`,
  `eftpos`, `girocard`, `mada`, `mir`, `quicPay`, `suica`, `vPay`, `waon`, `nanaco`, `bancontact`,
  `postFinance`, `pagoBancomat`, `tmoney`, `meeza`, `napas`, `bankAxept`, `himyan`, `jaywan` and
  `myDebit`, which Apple Pay accepts in `supportedNetworks` and reports in results. Android
  accepts `jcb` and `interac`, and `electron`, `maestro` and `elo` for Brazilian combo cards.
- **`GooglePayButton` takes `supportedNetworks`, `googlePayAllowedAuthMethods` and
  `merchantCapabilities`,** and `PayServiceStatusOptions` takes `googlePayAllowedAuthMethods`, under
  the same names as in `PaymentRequest`. Give them the values of your request, so the button and
  `hasActiveCard` count the same cards as the payment. `usePaymentCheckout` passes its config to
  `payServiceStatus`.
- **Android honours a debit-only `merchantCapabilities`.** `'Debit'` without `'Credit'` now leaves
  credit cards out of the Google Pay request (`allowCreditCards: false`), as UK gambling merchants
  must. Prepaid cards stay allowed. Google Pay cannot leave debit cards out, so `'Credit'` alone
  still accepts every card type on Android; `'3DS'` and `'EMV'` have no effect there. The button
  and the readiness check leave credit cards out too.

- **`disabled` on `ApplePayButton` and `GooglePayButton`** ignores taps, for example while a
  payment is in progress. The button looks the same: Apple's guidelines ask not to make the Apple
  Pay button appear unavailable, and Google's do not allow changing the Google Pay button's color.
- **`ApplePayButtonType`, `ApplePayButtonStyle`, `GooglePayButtonType`, `GooglePayButtonTheme`,
  `ApplePayButtonProps` and `GooglePayButtonProps` are exported.**

### Changed

- **`usePaymentCheckout` no longer treats a cancel as an error.** When the user closes the sheet,
  the hook sets `result` to the cancelled result and leaves `error` as `null`, so UIs that render
  `error` no longer show "Payment failed" for a cancel. Use `result.status` to tell the outcomes
  apart. Failures still set `error`.
- **iOS: every close of the sheet before authorization is a cancel.** iOS used to report
  `'Payment sheet was dismissed before authorization'` instead of `'Payment cancelled by user'`
  when the sheet closed within 0.75 seconds of appearing. Both now report `status: 'cancelled'` and
  `'Payment cancelled by user'`.
- **`PaymentResult` requires `status`.** Code that builds a `PaymentResult` itself, such as a test
  mock of `startPayment`, needs to add it.
- **`PaymentToken.transactionIdentifier` is optional, and missing on Android.** Android used to
  fill it with a random UUID generated on the device; Google Pay doesn't return a transaction
  identifier. Code that reads it as a `string` no longer type-checks. If your server uses it as an
  idempotency key, key idempotency on your order ID instead. On iOS it is still Apple's identifier.
- **`PaymentNetwork` has a new `'unknown'` value,** reported for a card on a network the library
  cannot name. Both platforms used to report such cards as `'visa'`. Code that switches over
  `token.paymentMethod.network` needs a case for it.
- **An unknown name in `supportedNetworks` fails the payment** on both platforms, with an `error`
  that contains `Unknown payment network "<value>". Use a PaymentNetwork value such as "visa" or
  "mastercard"`. iOS used to drop it silently. Names now match ignoring case, so `'Visa'` works,
  and a network the platform does not offer is left out; the payment fails when none is left.
  `payServiceStatus` rejects with the same configuration error for a value the payment would
  refuse, instead of answering `hasActiveCard: false`.
- **An unknown value in `merchantCapabilities` fails the payment on Android too,** with the same
  `error` as on iOS: `Unknown merchant capability "<value>". Use "3DS", "EMV", "Credit" or
  "Debit"`. Android used to ignore the field.
- **Android: `PaymentMethod.displayName` is the wallet's description of the card** (Google Pay's
  `paymentMethodData.description`, for example "Visa •••• 1234") instead of `"VISA 1234"`. Google
  Pay asks apps not to show `cardNetwork` to the payer. Use `network` for logic.

- **`PaymentRequest.shippingMethods` is `ShippingMethod[]`, not `PaymentItem[]`.** Neither
  platform ever read the old field, so only the type changes: give each method an `identifier`
  and drop `type`.

- **Amounts can be decimal strings, and `PaymentItem.amount` is now `number | string`**
  (`PaymentAmount`). Code that reads `item.amount` as a number no longer type-checks; display
  amounts with `formatAmount(item.amount, currencyCode)`, which now accepts strings and an optional
  currency code. Requests from `createPaymentRequest` hold their amount as a decimal string.
- **Payments with invalid amounts no longer start.** `usePaymentCheckout().startPayment()` sets
  `error` and returns `null`, and `createPaymentRequest` throws, when an amount is `NaN` or
  infinite, has more decimal places than the currency allows (ISO 4217: `1.005` USD, `1200.5`
  JPY, including float results such as `0.1 + 0.2`), or the total is negative. Negative line items
  (discounts) are still allowed. For requests built by hand, call the new
  `normalizePaymentRequest` before `HybridPaymentHandler.startPayment`.
- **`merchantCapabilities` is typed as `MerchantCapability[]`** (`'3DS' | 'EMV' | 'Credit' |
  'Debit'`) in the `usePaymentCheckout` config and in `createPaymentRequest`. Passing a `string[]`
  no longer type-checks. `PaymentRequest.merchantCapabilities` stays `string[]`.
- **`usePaymentCheckout().startPayment()` leaves the hook state alone when a payment is already in
  flight.** If `HybridPaymentHandler.startPayment()` or another `usePaymentCheckout` started that
  payment, the hook used to set `isProcessing` to `true`, clear `result` and `error`, and then store
  the "A payment is already in progress" failure in them. It now returns that failure without
  touching `isProcessing`, `result` or `error`, as it already did for its own payment. On iOS,
  `startPayment` now marks the payment in progress as soon as it is called, as on Android, instead
  of when it starts presenting the sheet, so `isPaymentInProgress()` sees a payment started in the
  same JS tick.
- **Availability checks are asynchronous and report `isSupported` and `hasActiveCard`.**
  `HybridPaymentHandler.payServiceStatus()` now returns a Promise, and `PayServiceStatus` is
  `{ isSupported, hasActiveCard }` instead of `{ canMakePayments, canSetupCards }`, which meant
  different things on each platform. `usePaymentCheckout` returns `isSupported`, `hasActiveCard`
  and a new `refreshStatus()` instead of `canMakePayments` and `canSetupCards`. The check takes the
  networks, merchant capabilities and Google Pay environment to check against; the hook passes
  those of its payment request. To migrate, `await` the call and read `isSupported` where you read
  `canMakePayments` (the same check on iOS, and the one Google recommends for showing the button on
  Android). See
  [Check availability](https://github.com/gmi-software/react-native-pay/blob/main/docs/guides/availability.md).
- **`HybridPaymentHandler.canMakePayments(networks)` is removed.** It answered the same question as
  `hasActiveCard`: call `payServiceStatus({ supportedNetworks: networks })` and read
  `hasActiveCard`. On Android it never asked the device, so `['visa']` was always `true`.
- **iOS: `HybridPaymentHandler.openPaymentSetup()`** opens Wallet so the user can add a card, for a
  "Set up Apple Pay" button (`ApplePayButton` with `buttonType="setUp"`). It does nothing on Android.

- **The pay buttons take a plain function as `onPress`: remove `callback()`.** `ApplePayButton`
  and `GooglePayButton` are now React components around the native views, so
  `onPress={callback(handlePay)}` becomes `onPress={handlePay}`, and the `react-native-nitro-modules`
  import can go. A wrapped `onPress` still works, but no longer type-checks, and logs a warning in
  development. The props are `ViewProps` plus the button's own; `hybridRef` is gone.
- **Each pay button renders nothing on the other platform,** with a warning in development, instead
  of failing, since that native view does not exist there.

### Deprecated

- **`PaymentResult.transactionId`.** It is a random ID generated on the device for each successful
  result, not an identifier from Apple, Google or the gateway, and it changes on every attempt. The
  docs no longer suggest it as an idempotency key; use your order ID. It is still set for now.

### Fixed

- **Expo plugin: works without options and keeps an existing Google Pay manifest entry.** Listing
  `"@gmisoftware/react-native-pay"` without an options object crashed `expo prebuild` with
  `Cannot read properties of undefined (reading 'enableGooglePay')`. When `enableGooglePay` was
  omitted, the plugin also removed `com.google.android.gms.wallet.api.enabled` from the Android
  manifest, even if another plugin, such as Stripe's, had added it. The plugin now adds the entry
  when `enableGooglePay` is `true`, removes it when it is `false`, and leaves the manifest alone
  when it is omitted. Prebuild also warns when a `merchantIdentifier` does not start with
  `merchant.`.
- **iOS: `ApplePayButton` keeps its `PKPaymentButton` across re-renders.** Every prop update
  removed the button and created a new one, so an `onPress` with a new identity on each render
  rebuilt it on every parent re-render. It is now rebuilt only when `buttonType` or `buttonStyle`
  changes.
- **Android: `GooglePayButton`'s `radius` is in dp, as documented.** It was passed to Google Pay as
  pixels, so corners were about a third of the requested size on a typical phone. Apps that
  enlarged `radius` to compensate should set it back.
- **iOS: a payment no longer hangs when the Apple Pay sheet cannot stay on screen.** The sheet
  was presented from the app's top view controller. When `startPayment()` ran while that view
  controller was being dismissed, for example while a modal closed, UIKit closed the sheet with
  it, or refused to show it, and PassKit never called back. The promise never settled, and every
  later call returned "A payment is already in progress" until the app restarted. The sheet now
  opens in its own window (`PKPaymentAuthorizationController`), so the app's view controllers
  cannot refuse or close it. If PassKit still cannot show it, `startPayment` resolves with
  `status: 'failed'`, `code: 'NOT_AVAILABLE'` and
  `error: 'Unable to present payment authorization'`, and the next call opens a new sheet.
- **Android: `supportedNetworks` limits the cards the payer can choose.** Android ignored it and
  always offered Visa, Mastercard, Amex and Discover, so a merchant whose gateway refuses Amex
  still received Amex tokens, and JCB or Interac could not be enabled. The payment request, the
  `GooglePayButton` and the readiness check behind `payServiceStatus` now use the same networks
  and auth methods.
- **Android: `PaymentMethod.type` reports the card's funding source.** It was always
  `'unknown'`. It now reads Google Pay's `cardFundingSource`, so a result reports `'credit'`,
  `'debit'` or `'prepaid'`, and `'unknown'` only when Google Pay does not know. `'store'` stays
  iOS only.
- **Requested contact details are no longer lost.** iOS asked for the billing and shipping
  address but never returned them, and Android ignored `billingContactRequired` and
  `shippingContactRequired`. See Added.
- **iOS: an unknown `shippingType` fails the payment** with `Unknown shipping type "<value>". Use
  "shipping", "delivery", "storePickup" or "servicePickup"` instead of silently becoming
  `"shipping"`. Android ignores `shippingType`.
- **Android: availability checks no longer block the JS thread.** `payServiceStatus()` made two
  `isReadyToPay` calls one after the other and waited up to 5 seconds for each on the JS thread, so
  every checkout screen froze touches, animations and timers until Google Play services answered.
  Both calls now run at once and resolve the Promise when they finish; one that takes longer than
  5 seconds counts as `false`. On iOS, the PassKit checks run off the JS thread too.
- **Android: availability is checked in the environment you pay in.** The check always used `TEST`
  until a payment had started, and in `TEST` Google Pay reports a card whether or not there is one,
  so production apps showed the pay button for users without a card. It now uses
  `googlePayEnvironment` from the hook config or the options.
- **iOS: Apple Pay requests always include 3DS or EMV.** PassKit needs one of them, but iOS
  matched only the exact strings `3DS`, `EMV`, `Credit` and `Debit` and dropped everything else,
  so `[]`, `['Credit']` or `['3ds']` built a request with neither. Values are now matched
  case-insensitively, `3DS` is added when neither protocol is given, and an unknown value fails the
  payment with `Unknown merchant capability "<value>". Use "3DS", "EMV", "Credit" or "Debit"`.
- **`usePaymentCheckout` no longer rebuilds `paymentRequest` and `startPayment` on every render.**
  Both depended on the identity of the config object, and apps usually pass an inline one, so
  effects, memoized children and the pay button's `onPress` that used them changed on every render
  too. The hook now compares the config's values, and `supportedNetworks` and
  `merchantCapabilities` by content. An inline `onAuthorize` no longer changes `startPayment`, which
  uses the `onAuthorize` from the latest render; a payment keeps the one it started with until it
  settles.
- **Amounts reach Apple Pay and Google Pay exactly.** iOS converted amounts with `Decimal(Double)`,
  so `19.99` reached PassKit as `19.98999999999999488`. Amounts now cross into native code as
  decimal strings, iOS parses them with `NSDecimalNumber` and Android with `BigDecimal`, and both
  sum them exactly. `calculateTotal` and the hook's `total` use the same exact arithmetic. Google
  Pay prices for zero-decimal currencies validated by `normalizePaymentRequest` are sent without
  decimals (`"1500"` instead of `"1500.00"`), and Android rejects a negative total or a third
  decimal place instead of rounding.
- **iOS: the Apple Pay sheet now names the merchant in the total.** PassKit shows the last summary
  item as the total ("Pay *label*"). A one-item cart sent that item as the total, so the sheet read
  "Pay Coffee"; a cart with several items and no `merchantName` read "Pay Total". The library now
  always appends a total labelled with `merchantName`, and falls back to the app's display name
  (`CFBundleDisplayName`, then `CFBundleName`). A one-item cart now shows the item line and then
  "Pay *merchant*". If you passed your own "Total" item, remove it: it now appears as a line item
  above the total.
- **Installing the package no longer runs `tsc` in your project.** 0.0.17 and earlier shipped a
  `postinstall` script (`tsc || exit 0`). The package does not include its own `tsconfig.json`, so
  `tsc` picked up the app's `tsconfig.json` and type-checked the whole app on every install; with a
  config that emits, it also wrote `.js` files next to the app's sources. The published package now
  has no install scripts. The contributor build of `lib/` moved to the private monorepo root, so
  `bun install` in this repository still builds it.
- **The published package no longer includes the library's tests.** 0.0.17 shipped
  `src/**/__tests__` and their compiled copies under `lib/**/__tests__` (21 files).
- **Android: release builds no longer write payment requests to logcat.** The payment handler
  logged the full Google Pay request (merchant ID, gateway merchant ID, item labels and amounts)
  with `Log.d`, which release builds keep, and the Google Pay button logged on every prop update.
  `HybridPaymentHandler` and `HybridGooglePayButton` now log in debug builds only. Payment errors
  still reach your app in `result.error`.
- **Android: the payment handler no longer stays registered on the React context.** Each handler
  added an activity result listener when it was created and never removed it, so the context kept
  every handler alive. The listener is now registered only while the Google Pay sheet is open.
- **Android: Google Pay no longer uses the deprecated `AutoResolveHelper.resolveTask`.** The sheet
  is shown with `ResolvableApiException.startResolutionForResult`, and results and error messages
  are unchanged. If Android kills the app while the sheet is open, the payment is dropped and
  nothing is charged; see
  [Android (Google Pay)](https://github.com/gmi-software/react-native-pay/blob/main/docs/setup/android-google-pay.md#if-android-kills-the-app-during-payment).
- **Build files.** The podspec's `source` points to this repository instead of the Nitro template,
  the unused `GOOGLE_PAY_ENVIRONMENT` Gradle property is gone (the environment comes from
  `googlePayEnvironment`), and the Android build uses `lint {}` and Gradle's assignment syntax.
  Java and Kotlin now both target 17. React Native's Gradle plugin already compiled the library
  for 17, so this changes nothing unless your app sets `react.internal.disableJavaVersionAlignment`.

## 0.0.17 — 2026-09-16

### Fixed

- **iOS startup crash on React Native 0.80+ (`folly dynamic.cpp:378 Check failed: 0`).**
  `NitroPay.podspec` no longer defines `FOLLY_NO_CONFIG` on React Native ≥ 0.80
  (mismatched folly config vs React Native core). Flags remain for React Native < 0.80.
  The podspec now resolves React Native via `Open3` (no shell interpolation of the
  installation path) and fails `pod install` with an explicit error when React Native
  or its version cannot be determined, instead of silently applying the wrong flags.
- **iOS crash from a double Promise resolve on Apple Pay.** Nitro fatals when the same
  payment settles twice on sheet dismiss. Settling is now one-shot (matching Android),
  and success/cancel resolve only from `didFinish`.
- **iOS: overlapping Apple Pay requests.** A second `startPayment` while one is in flight
  no longer replaces the shared completion/delegate state and delivers the first result to
  the wrong Promise. Overlapping calls are rejected with `A payment is already in progress`.
- **Android build failure on AGP 9 (`Cannot add extension with name 'kotlin'`).**
  AGP 9 ships built-in Kotlin support and registers the `kotlin` extension itself, so the
  Kotlin plugin is now applied only when nothing has registered that extension. This needs
  no AGP version table and also covers AGP 10, where the `android.builtInKotlin` opt-out is removed.
- **Missing TypeScript declarations in the published package.** 0.0.16 shipped `lib/` without
  `.d.ts` files even though `types` pointed at `lib/index.d.ts`, so importing the package raised
  `TS7016` under `noImplicitAny`/`strict` and silently fell back to `any` otherwise — no
  autocomplete and no type checking against the library. **Runtime was not affected:** Metro
  resolves the `react-native` field to the bundled `src/`, and `main` resolves to the bundled
  `lib/*.js`, so apps built and ran normally. The cause was a stale, committed
  `tsconfig.tsbuildinfo` that turned the incremental `tsc` run into a no-op; the build state is
  no longer committed and `prepack` now rebuilds `lib/` from scratch.

### Changed

- npm `homepage` now points to https://gmi.software/open-source.

## 0.0.16 — 2026-07-07

### Breaking changes

- Regenerated Nitrogen bindings for **react-native-nitro-modules 0.36+** (Expo SDK 57 / React Native 0.86).
- Peer dependency `react-native-nitro-modules` is now **>= 0.36.0** (was >= 0.35.0).

### Changed

- Example app upgraded to **Expo SDK 57** (React Native 0.86, React 19.2.3).
- `nitrogen` devDependency bumped to ^0.36.1; `react-native-nitro-modules` devDependency ^0.36.1.

### Migration

1. Upgrade `react-native-nitro-modules` to **0.36.1** (or newer 0.36.x).
2. If using Expo, upgrade to **SDK 57** (`npx expo install expo@^57.0.0 --fix`).
3. Run `npx expo prebuild --clean` and rebuild.

## 0.0.15 — 2026-06-30

### Breaking changes

- Regenerated Nitrogen bindings for **react-native-nitro-modules 0.35+** (JavaPart / CxxPart JNI model).
- Peer dependency `react-native-nitro-modules` is now **>= 0.35.0** (was >= 0.31.4).
- **Android minSdkVersion 26+** is required (Nitro Modules prefab / HardwareBuffer).

### Changed

- `NitroPay_minSdkVersion` set to 26; `NitroPay_ndkVersion` updated to 29.0.14206865.
- `nitrogen` devDependency pinned to ^0.35.9; `react-native-nitro-modules` devDependency ^0.35.10.
- Updated `cpp-adapter.cpp` to call `registerAllNatives()` (nitro 0.35 JNI_OnLoad pattern).

### Migration

1. Upgrade `react-native-nitro-modules` to **0.35.10** (or newer 0.35.x).
2. Set Android `minSdkVersion` to **26** in `expo-build-properties` or `build.gradle`.
3. Remove any consumer-side patches for `@gmisoftware/react-native-pay@0.0.14` nitrogen Android codegen.
4. Run `npx expo prebuild --clean` and rebuild.
