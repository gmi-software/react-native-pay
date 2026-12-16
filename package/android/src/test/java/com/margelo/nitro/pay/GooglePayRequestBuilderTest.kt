package com.margelo.nitro.pay

import com.google.android.gms.wallet.WalletConstants
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class GooglePayRequestBuilderTest {

    private fun build(
        request: PaymentRequest,
        environment: Int = WalletConstants.ENVIRONMENT_TEST,
        fallbackMerchantName: String? = null
    ): JSONObject = GooglePayRequestBuilder.createPaymentDataRequest(
        request,
        environment,
        fallbackMerchantName
    )

    private fun JSONObject.displayItems(): List<JSONObject> =
        getJSONObject("transactionInfo").getJSONArray("displayItems").objects()

    private fun JSONObject.totalPriceStatus(): String =
        getJSONObject("transactionInfo").getString("totalPriceStatus")

    private fun JSONObject.totalPrice(): String =
        getJSONObject("transactionInfo").getString("totalPrice")

    // Display items and total status

    @Test
    fun finalOnlyCart_sendsLineItemsAndFinalTotal() {
        val json = build(
            paymentRequest(
                arrayOf(
                    item("Coffee", 4.99, PaymentItemType.FINAL),
                    item("Tax", 0.40, PaymentItemType.FINAL)
                )
            )
        )

        val items = json.displayItems()
        assertEquals(listOf("LINE_ITEM", "LINE_ITEM"), items.map { it.getString("type") })
        assertEquals(listOf("FINAL", "FINAL"), items.map { it.getString("status") })
        assertEquals(listOf("4.99", "0.40"), items.map { it.getString("price") })
        assertEquals("FINAL", json.totalPriceStatus())
        assertEquals("5.39", json.getJSONObject("transactionInfo").getString("totalPrice"))
    }

    @Test
    fun mixedCart_marksPendingItemsAndEstimatesTotal() {
        val json = build(
            paymentRequest(
                arrayOf(
                    item("Coffee", 4.99, PaymentItemType.FINAL),
                    item("Shipping (estimate)", 5.0, PaymentItemType.PENDING)
                )
            )
        )

        val items = json.displayItems()
        assertEquals(listOf("LINE_ITEM", "LINE_ITEM"), items.map { it.getString("type") })
        assertEquals(listOf("FINAL", "PENDING"), items.map { it.getString("status") })
        assertEquals("ESTIMATED", json.totalPriceStatus())
        assertEquals("9.99", json.getJSONObject("transactionInfo").getString("totalPrice"))
    }

    @Test
    fun pendingOnlyCart_marksAllItemsPendingAndEstimatesTotal() {
        val json = build(
            paymentRequest(
                arrayOf(
                    item("Deposit", 20.0, PaymentItemType.PENDING),
                    item("Shipping (estimate)", 5.0, PaymentItemType.PENDING)
                )
            )
        )

        val items = json.displayItems()
        assertEquals(listOf("LINE_ITEM", "LINE_ITEM"), items.map { it.getString("type") })
        assertEquals(listOf("PENDING", "PENDING"), items.map { it.getString("status") })
        assertEquals("ESTIMATED", json.totalPriceStatus())
    }

    @Test
    fun itemKinds_mapToGooglePayDisplayItemTypes() {
        val json = build(
            paymentRequest(
                arrayOf(
                    item("Coffee", "10.00"),
                    item("Subtotal", "10.00", kind = PaymentItemKind.SUBTOTAL),
                    item("Coupon", "-2.00", kind = PaymentItemKind.DISCOUNT),
                    item("VAT", "1.84", kind = PaymentItemKind.TAX)
                )
            )
        )

        assertEquals(
            listOf("LINE_ITEM", "SUBTOTAL", "DISCOUNT", "TAX"),
            json.displayItems().map { it.getString("type") }
        )
    }

    @Test
    fun totalLabel_defaultsToTotal() {
        val json = build(paymentRequest(arrayOf(item("Coffee", 4.99))))

        assertEquals("Total", json.getJSONObject("transactionInfo").getString("totalPriceLabel"))
    }

    @Test
    fun totalLabel_usesTheRequestValue() {
        val json = build(paymentRequest(arrayOf(item("Kawa", 4.99)), totalLabel = "Razem"))

        assertEquals("Razem", json.getJSONObject("transactionInfo").getString("totalPriceLabel"))
    }

    // Checkout option

    @Test
    fun checkoutOption_isLeftOutWhenNotSet() {
        val json = build(paymentRequest(arrayOf(item("Coffee", 4.99))))

        assertFalse(json.getJSONObject("transactionInfo").has("checkoutOption"))
    }

    @Test
    fun checkoutOption_sendsEachValue() {
        val expected = mapOf(
            GooglePayCheckoutOption.DEFAULT to "DEFAULT",
            GooglePayCheckoutOption.COMPLETEIMMEDIATEPURCHASE to "COMPLETE_IMMEDIATE_PURCHASE",
            GooglePayCheckoutOption.CONTINUETOREVIEW to "CONTINUE_TO_REVIEW"
        )
        assertEquals(GooglePayCheckoutOption.values().toSet(), expected.keys)

        expected.forEach { (option, value) ->
            val json = build(
                paymentRequest(arrayOf(item("Coffee", 4.99)), googlePayCheckoutOption = option)
            )

            assertEquals(value, json.getJSONObject("transactionInfo").getString("checkoutOption"))
        }
    }

    @Test
    fun checkoutOption_completeImmediatePurchaseRejectsAPendingItem() {
        val error = assertThrows(IllegalArgumentException::class.java) {
            build(
                paymentRequest(
                    arrayOf(
                        item("Coffee", 4.99),
                        item("Shipping (estimate)", 5.0, PaymentItemType.PENDING)
                    ),
                    googlePayCheckoutOption = GooglePayCheckoutOption.COMPLETEIMMEDIATEPURCHASE
                )
            )
        }

        assertEquals(
            "googlePayCheckoutOption 'completeImmediatePurchase' needs a final total, but a payment item is pending",
            error.message
        )
    }

    @Test
    fun checkoutOption_otherValuesAllowAPendingItem() {
        listOf(GooglePayCheckoutOption.DEFAULT, GooglePayCheckoutOption.CONTINUETOREVIEW).forEach { option ->
            val json = build(
                paymentRequest(
                    arrayOf(item("Shipping (estimate)", 5.0, PaymentItemType.PENDING)),
                    googlePayCheckoutOption = option
                )
            )

            assertEquals("ESTIMATED", json.totalPriceStatus())
            assertTrue(json.getJSONObject("transactionInfo").has("checkoutOption"))
        }
    }

    @Test
    fun displayItemTypeIsNeverAStatusValue() {
        val json = build(
            paymentRequest(arrayOf(item("Shipping", 5.0, PaymentItemType.PENDING)))
        )

        assertFalse(json.toString().contains("\"type\":\"PENDING\""))
    }

    // Amounts

    @Test
    fun totalPrice_isTheExactSumOfTheItems() {
        val json = build(
            paymentRequest(
                arrayOf(
                    item("Book", "19.99"),
                    item("Book", 19.99, PaymentItemType.FINAL),
                    item("Fee", "0.01")
                )
            )
        )

        assertEquals("39.99", json.totalPrice())
        assertEquals(listOf("19.99", "19.99", "0.01"), json.displayItems().map { it.getString("price") })
    }

    @Test
    fun prices_haveTwoDecimalsOrNone() {
        assertEquals("10.00", build(paymentRequest(arrayOf(item("Item", "10.0")))).totalPrice())
        assertEquals(
            "1500",
            build(paymentRequest(arrayOf(item("Item", "1500")), currencyCode = "JPY")).totalPrice()
        )
        assertEquals(
            "10000000",
            build(paymentRequest(arrayOf(item("Item", 1.0E7, PaymentItemType.FINAL)))).totalPrice()
        )
    }

    @Test
    fun negativeLineItems_areSentWhenTheTotalIsNotNegative() {
        val json = build(paymentRequest(arrayOf(item("Item", "20.00"), item("Discount", "-5.00"))))

        assertEquals("15.00", json.totalPrice())
        assertEquals(listOf("20.00", "-5.00"), json.displayItems().map { it.getString("price") })
    }

    @Test
    fun negativeTotal_isRejected() {
        val error = assertThrows(IllegalArgumentException::class.java) {
            build(paymentRequest(arrayOf(item("Item", "5.00"), item("Discount", "-5.01"))))
        }

        assertTrue(error.message!!.contains("must not be negative, got -0.01"))
    }

    @Test
    fun thirdDecimalPlace_isRejectedInsteadOfRounded() {
        assertEquals(
            "1.23",
            build(paymentRequest(arrayOf(item("Item", "1.230")), currencyCode = "KWD")).totalPrice()
        )

        val error = assertThrows(IllegalArgumentException::class.java) {
            build(paymentRequest(arrayOf(item("Item", "1.234")), currencyCode = "KWD"))
        }
        assertTrue(error.message!!.contains("at most two decimal places, got 1.234"))
    }

    // Merchant name

    private fun JSONObject.merchantInfo(): JSONObject = getJSONObject("merchantInfo")

    private val coffee = arrayOf(item("Coffee", 4.99, PaymentItemType.FINAL))

    @Test
    fun merchantName_usesTrimmedRequestValue() {
        val json = build(
            paymentRequest(coffee, merchantName = "  Coffee Shop  "),
            fallbackMerchantName = "My App"
        )

        assertEquals("Coffee Shop", json.merchantInfo().getString("merchantName"))
    }

    @Test
    fun merchantName_fallsBackWhenMissing() {
        val json = build(paymentRequest(coffee), fallbackMerchantName = "My App")

        assertEquals("My App", json.merchantInfo().getString("merchantName"))
    }

    @Test
    fun merchantName_fallsBackWhenBlank() {
        val json = build(
            paymentRequest(coffee, merchantName = "   "),
            fallbackMerchantName = "My App"
        )

        assertEquals("My App", json.merchantInfo().getString("merchantName"))
    }

    @Test
    fun merchantName_isOmittedWithoutRequestValueOrFallback() {
        val json = build(paymentRequest(coffee), fallbackMerchantName = " ")

        assertFalse(json.merchantInfo().has("merchantName"))
        assertFalse(json.toString().contains("Example Merchant"))
    }

    @Test
    fun production_usesFallbackMerchantNameAndMerchantId() {
        val json = build(
            paymentRequest(
                coffee,
                environment = GooglePayEnvironment.PRODUCTION,
                googlePayMerchantId = "BCR2DN4T000000",
                googlePayGateway = "stripe",
                googlePayGatewayMerchantId = "acct_123"
            ),
            environment = WalletConstants.ENVIRONMENT_PRODUCTION,
            fallbackMerchantName = "My App"
        )

        val merchantInfo = json.merchantInfo()
        assertEquals("My App", merchantInfo.getString("merchantName"))
        assertEquals("BCR2DN4T000000", merchantInfo.getString("merchantId"))
    }

    // PRODUCTION validation (regression)

    @Test
    fun production_requiresGatewayConfiguration() {
        val error = assertThrows(IllegalArgumentException::class.java) {
            build(
                paymentRequest(coffee, googlePayMerchantId = "BCR2DN4T000000"),
                environment = WalletConstants.ENVIRONMENT_PRODUCTION
            )
        }

        assertTrue(error.message!!.contains("googlePayGateway"))
    }

    @Test
    fun production_requiresMerchantId() {
        val error = assertThrows(IllegalArgumentException::class.java) {
            build(
                paymentRequest(
                    coffee,
                    googlePayGateway = "stripe",
                    googlePayGatewayMerchantId = "acct_123"
                ),
                environment = WalletConstants.ENVIRONMENT_PRODUCTION
            )
        }

        assertTrue(error.message!!.contains("googlePayMerchantId"))
    }

    // Tokenization

    private fun JSONObject.tokenizationSpec(): JSONObject =
        getJSONArray("allowedPaymentMethods").getJSONObject(0)
            .getJSONObject("tokenizationSpecification")

    private val publicKey =
        "BOdoXP+9Aq473SnGwg3JU1aiNpsd9vH2ognq4PtDtlLGa3Kj8TPf+jaQNPyDSkh3JUhiS0KyrrlWhAgNZKHYF2Y="

    private fun gatewaySpec(gateway: String, gatewayMerchantId: String) =
        """{"type":"PAYMENT_GATEWAY","parameters":{"gateway":"$gateway","gatewayMerchantId":"$gatewayMerchantId"}}"""

    // org.json's JVM build doesn't keep key order, so compare as maps.
    private fun JSONObject.toMap(): Map<String, Any?> = keys().asSequence().associateWith { key ->
        get(key).let { if (it is JSONObject) it.toMap() else it }
    }

    private fun assertJsonEquals(expected: String, actual: JSONObject) {
        assertEquals(JSONObject(expected).toMap(), actual.toMap())
    }

    @Test
    fun tokenization_defaultsToExampleGatewayInTest() {
        val json = build(paymentRequest(coffee))

        assertJsonEquals(gatewaySpec("example", "exampleGatewayMerchantId"), json.tokenizationSpec())
    }

    @Test
    fun tokenization_gatewayTypeSendsTheSameJsonAsOmitted() {
        val gateway = GooglePayTokenization(GooglePayTokenizationType.GATEWAY, publicKey)
        listOf(WalletConstants.ENVIRONMENT_TEST, WalletConstants.ENVIRONMENT_PRODUCTION).forEach { env ->
            fun request(tokenization: GooglePayTokenization?) = paymentRequest(
                coffee,
                googlePayMerchantId = "BCR2DN4T000000",
                googlePayGateway = " stripe ",
                googlePayGatewayMerchantId = "acct_123",
                googlePayTokenization = tokenization
            )

            val omitted = build(request(null), environment = env)
            val explicit = build(request(gateway), environment = env)

            assertEquals(omitted.toString(), explicit.toString())
            assertJsonEquals(gatewaySpec("stripe", "acct_123"), explicit.tokenizationSpec())
        }
    }

    @Test
    fun tokenization_directSendsPublicKey() {
        val json = build(
            paymentRequest(
                coffee,
                googlePayGateway = "stripe",
                googlePayGatewayMerchantId = "acct_123",
                googlePayTokenization = GooglePayTokenization(
                    GooglePayTokenizationType.DIRECT,
                    " $publicKey\n"
                )
            )
        )

        assertJsonEquals(
            """{"type":"DIRECT","parameters":{"protocolVersion":"ECv2","publicKey":"$publicKey"}}""",
            json.tokenizationSpec()
        )
    }

    @Test
    fun tokenization_directInProductionNeedsNoGateway() {
        val json = build(
            paymentRequest(
                coffee,
                googlePayMerchantId = "BCR2DN4T000000",
                googlePayTokenization = GooglePayTokenization(GooglePayTokenizationType.DIRECT, publicKey)
            ),
            environment = WalletConstants.ENVIRONMENT_PRODUCTION
        )

        assertEquals("DIRECT", json.tokenizationSpec().getString("type"))
        assertEquals("BCR2DN4T000000", json.merchantInfo().getString("merchantId"))
    }

    @Test
    fun tokenization_directInProductionStillRequiresMerchantId() {
        val error = assertThrows(IllegalArgumentException::class.java) {
            build(
                paymentRequest(
                    coffee,
                    googlePayTokenization = GooglePayTokenization(GooglePayTokenizationType.DIRECT, publicKey)
                ),
                environment = WalletConstants.ENVIRONMENT_PRODUCTION
            )
        }

        assertTrue(error.message!!.contains("googlePayMerchantId"))
    }

    @Test
    fun tokenization_directRequiresPublicKeyInEveryEnvironment() {
        listOf(WalletConstants.ENVIRONMENT_TEST, WalletConstants.ENVIRONMENT_PRODUCTION).forEach { env ->
            listOf(null, "", "  ").forEach { key ->
                val error = assertThrows(IllegalArgumentException::class.java) {
                    build(
                        paymentRequest(
                            coffee,
                            googlePayMerchantId = "BCR2DN4T000000",
                            googlePayTokenization = GooglePayTokenization(
                                GooglePayTokenizationType.DIRECT,
                                key
                            )
                        ),
                        environment = env
                    )
                }

                assertEquals(
                    "googlePayTokenization.publicKey is required for 'direct' tokenization",
                    error.message
                )
            }
        }
    }

    // Gateway parameters

    private val stripeParameters = mapOf(
        "stripe:version" to "2018-10-31",
        "stripe:publishableKey" to "pk_test_123"
    )

    private val environments =
        listOf(WalletConstants.ENVIRONMENT_TEST, WalletConstants.ENVIRONMENT_PRODUCTION)

    private fun gatewayError(request: PaymentRequest, environment: Int): String {
        val error = assertThrows(IllegalArgumentException::class.java) {
            build(request, environment = environment)
        }
        return error.message!!
    }

    @Test
    fun gatewayParameters_stripeSendsNoGatewayMerchantId() {
        environments.forEach { env ->
            val json = build(
                paymentRequest(
                    coffee,
                    googlePayMerchantId = "BCR2DN4T000000",
                    googlePayGateway = "stripe",
                    googlePayGatewayParameters = stripeParameters
                ),
                environment = env
            )

            assertJsonEquals(
                """{"type":"PAYMENT_GATEWAY","parameters":{"gateway":"stripe","stripe:version":"2018-10-31","stripe:publishableKey":"pk_test_123"}}""",
                json.tokenizationSpec()
            )
        }
    }

    @Test
    fun gatewayParameters_areAddedToGatewayMerchantId() {
        environments.forEach { env ->
            val json = build(
                paymentRequest(
                    coffee,
                    googlePayMerchantId = "BCR2DN4T000000",
                    googlePayGateway = "examplegateway",
                    googlePayGatewayMerchantId = "acct_123",
                    googlePayGatewayParameters = mapOf("examplegateway:region" to "eu")
                ),
                environment = env
            )

            assertJsonEquals(
                """{"type":"PAYMENT_GATEWAY","parameters":{"gateway":"examplegateway","gatewayMerchantId":"acct_123","examplegateway:region":"eu"}}""",
                json.tokenizationSpec()
            )
        }
    }

    @Test
    fun gatewayParameters_trimKeysAndValues() {
        val json = build(
            paymentRequest(
                coffee,
                googlePayGateway = "stripe",
                googlePayGatewayParameters = mapOf(" stripe:publishableKey " to " pk_test_123\n")
            )
        )

        assertJsonEquals(
            """{"type":"PAYMENT_GATEWAY","parameters":{"gateway":"stripe","stripe:publishableKey":"pk_test_123"}}""",
            json.tokenizationSpec()
        )
    }

    @Test
    fun gatewayParameters_emptyMapKeepsTestDefaults() {
        val json = build(paymentRequest(coffee, googlePayGatewayParameters = emptyMap()))

        assertJsonEquals(gatewaySpec("example", "exampleGatewayMerchantId"), json.tokenizationSpec())
    }

    @Test
    fun gatewayParameters_matchingGatewayKeysAreAccepted() {
        val json = build(
            paymentRequest(
                coffee,
                googlePayGateway = "stripe",
                googlePayGatewayParameters = stripeParameters + ("gateway" to "stripe")
            )
        )

        assertEquals("stripe", json.tokenizationSpec().getJSONObject("parameters").getString("gateway"))
    }

    @Test
    fun gatewayParameters_gatewayMerchantIdKeyIsSentWithoutTheField() {
        val json = build(
            paymentRequest(
                coffee,
                googlePayGateway = "examplegateway",
                googlePayGatewayParameters = mapOf("gatewayMerchantId" to "acct_123")
            )
        )

        assertJsonEquals(gatewaySpec("examplegateway", "acct_123"), json.tokenizationSpec())
    }

    @Test
    fun gatewayParameters_cannotOverrideTheirFields() {
        environments.forEach { env ->
            assertEquals(
                "googlePayGatewayParameters[\"gateway\"] is \"adyen\" but googlePayGateway is \"stripe\": set it with googlePayGateway only",
                gatewayError(
                    paymentRequest(
                        coffee,
                        googlePayMerchantId = "BCR2DN4T000000",
                        googlePayGateway = "stripe",
                        googlePayGatewayParameters = stripeParameters + ("gateway" to "adyen")
                    ),
                    env
                )
            )
            assertEquals(
                "googlePayGatewayParameters[\"gatewayMerchantId\"] is \"acct_2\" but googlePayGatewayMerchantId is \"acct_1\": set it with googlePayGatewayMerchantId only",
                gatewayError(
                    paymentRequest(
                        coffee,
                        googlePayMerchantId = "BCR2DN4T000000",
                        googlePayGateway = "stripe",
                        googlePayGatewayMerchantId = "acct_1",
                        googlePayGatewayParameters = mapOf("gatewayMerchantId" to "acct_2")
                    ),
                    env
                )
            )
        }
    }

    @Test
    fun gatewayParameters_needGatewayInEveryEnvironment() {
        environments.forEach { env ->
            listOf(null, " ").forEach { gateway ->
                assertEquals(
                    "googlePayGateway is required with googlePayGatewayParameters",
                    gatewayError(
                        paymentRequest(
                            coffee,
                            googlePayMerchantId = "BCR2DN4T000000",
                            googlePayGateway = gateway,
                            googlePayGatewayParameters = stripeParameters
                        ),
                        env
                    )
                )
            }
        }
    }

    @Test
    fun gatewayParameters_rejectBlankKeysAndValues() {
        environments.forEach { env ->
            fun request(parameters: Map<String, String>) = paymentRequest(
                coffee,
                googlePayMerchantId = "BCR2DN4T000000",
                googlePayGateway = "stripe",
                googlePayGatewayParameters = parameters
            )

            assertEquals(
                "googlePayGatewayParameters must not have a blank key",
                gatewayError(request(stripeParameters + (" " to "x")), env)
            )
            assertEquals(
                "googlePayGatewayParameters[\"stripe:publishableKey\"] must not be blank",
                gatewayError(request(mapOf("stripe:publishableKey" to " ")), env)
            )
        }
    }

    @Test
    fun gatewayParameters_rejectKeysThatTrimToTheSameKeyInEitherOrder() {
        listOf(
            "gateway" to listOf(" gateway" to "adyen", "gateway" to "stripe"),
            "gatewayMerchantId" to listOf("gatewayMerchantId " to "acct_2", "gatewayMerchantId" to "acct_1"),
            "stripe:publishableKey" to listOf("stripe:publishableKey" to "pk_a", " stripe:publishableKey" to "pk_b")
        ).forEach { (key, entries) ->
            listOf(entries, entries.reversed()).forEach { ordered ->
                assertEquals(
                    "googlePayGatewayParameters has the key \"$key\" more than once, counting surrounding spaces",
                    gatewayError(
                        paymentRequest(
                            coffee,
                            googlePayGateway = "stripe",
                            googlePayGatewayMerchantId = "acct_1",
                            googlePayGatewayParameters = linkedMapOf(*ordered.toTypedArray())
                        ),
                        WalletConstants.ENVIRONMENT_TEST
                    )
                )
            }
        }
    }

    @Test
    fun gatewayParameters_areIgnoredForDirect() {
        val json = build(
            paymentRequest(
                coffee,
                googlePayGatewayParameters = mapOf("stripe:publishableKey" to ""),
                googlePayTokenization = GooglePayTokenization(GooglePayTokenizationType.DIRECT, publicKey)
            )
        )

        assertJsonEquals(
            """{"type":"DIRECT","parameters":{"protocolVersion":"ECv2","publicKey":"$publicKey"}}""",
            json.tokenizationSpec()
        )
    }

    @Test
    fun production_needsGatewayMerchantIdOrGatewayParameters() {
        listOf<Map<String, String>?>(null, emptyMap()).forEach { parameters ->
            assertEquals(
                "googlePayGatewayMerchantId or googlePayGatewayParameters is required in PRODUCTION",
                gatewayError(
                    paymentRequest(
                        coffee,
                        googlePayMerchantId = "BCR2DN4T000000",
                        googlePayGateway = "stripe",
                        googlePayGatewayParameters = parameters
                    ),
                    WalletConstants.ENVIRONMENT_PRODUCTION
                )
            )
        }
    }

    // Contact details

    private fun JSONObject.cardParameters(): JSONObject =
        getJSONArray("allowedPaymentMethods").getJSONObject(0).getJSONObject("parameters")

    @Test
    fun contacts_areNotRequestedByDefault() {
        val json = build(paymentRequest(coffee))

        assertFalse(json.has("emailRequired"))
        assertFalse(json.has("shippingAddressRequired"))
        assertFalse(json.has("shippingAddressParameters"))
        assertFalse(json.cardParameters().has("billingAddressRequired"))
        assertFalse(json.cardParameters().has("billingAddressParameters"))
    }

    @Test
    fun billingContact_requestsAFullBillingAddressWithTheIsoRegion() {
        val json = build(paymentRequest(coffee, billingContactRequired = true))

        val parameters = json.cardParameters()
        assertTrue(parameters.getBoolean("billingAddressRequired"))
        assertEquals("FULL-ISO3166", parameters.getJSONObject("billingAddressParameters").getString("format"))
        assertFalse(parameters.getJSONObject("billingAddressParameters").getBoolean("phoneNumberRequired"))
        assertFalse(json.has("shippingAddressRequired"))
    }

    @Test
    fun shippingContact_requestsTheShippingAddressWithThePhoneNumber() {
        val json = build(
            paymentRequest(
                coffee,
                shippingContactRequired = true,
                emailRequired = true,
                phoneNumberRequired = true
            )
        )

        assertTrue(json.getBoolean("emailRequired"))
        assertTrue(json.getBoolean("shippingAddressRequired"))
        val shippingParameters = json.getJSONObject("shippingAddressParameters")
        assertEquals("FULL-ISO3166", shippingParameters.getString("format"))
        assertTrue(shippingParameters.getBoolean("phoneNumberRequired"))
        assertFalse(json.cardParameters().has("billingAddressRequired"))
    }

    @Test
    fun phoneNumberWithoutShipping_requestsItWithAMinimalBillingAddress() {
        val json = build(paymentRequest(coffee, phoneNumberRequired = true))

        val parameters = json.cardParameters()
        assertTrue(parameters.getBoolean("billingAddressRequired"))
        assertEquals("MIN", parameters.getJSONObject("billingAddressParameters").getString("format"))
        assertTrue(parameters.getJSONObject("billingAddressParameters").getBoolean("phoneNumberRequired"))
        assertFalse(json.has("shippingAddressRequired"))
        assertFalse(json.has("emailRequired"))
    }

    @Test
    fun phoneNumberWithBillingContact_requestsItWithTheFullBillingAddress() {
        val json = build(paymentRequest(coffee, billingContactRequired = true, phoneNumberRequired = true))

        val billingParameters = json.cardParameters().getJSONObject("billingAddressParameters")
        assertEquals("FULL-ISO3166", billingParameters.getString("format"))
        assertTrue(billingParameters.getBoolean("phoneNumberRequired"))
    }

    // Shipping methods

    private fun method(identifier: String, label: String, amount: String) =
        ShippingMethod(identifier = identifier, label = label, amount = PaymentAmount.create(amount), detail = null)

    private val shippingMethods = arrayOf(
        method("standard", "Standard", "4.50"),
        method("express", "Express", "9.00")
    )

    @Test
    fun shippingMethods_chargeTheFirstMethodAsAShippingOption() {
        val json = build(paymentRequest(arrayOf(item("Beans", "18.00")), shippingMethods = shippingMethods))

        val items = json.displayItems()
        assertEquals(listOf("Beans", "Standard"), items.map { it.getString("label") })
        assertEquals(listOf("18.00", "4.50"), items.map { it.getString("price") })
        assertEquals(listOf("LINE_ITEM", "SHIPPING_OPTION"), items.map { it.getString("type") })
        assertEquals("FINAL", items[1].getString("status"))
        assertEquals("22.50", json.totalPrice())
        assertEquals("FINAL", json.totalPriceStatus())
    }

    @Test
    fun shippingMethods_emptyListChargesNoShipping() {
        val json = build(paymentRequest(arrayOf(item("Beans", "18.00")), shippingMethods = emptyArray()))

        assertEquals(listOf("Beans"), json.displayItems().map { it.getString("label") })
        assertEquals("18.00", json.totalPrice())
    }

    @Test
    fun shippingMethods_areValidatedLikeOnIos() {
        val beans = arrayOf(item("Beans", "18.00"))
        val cases = listOf(
            arrayOf(method(" ", "Standard", "0")) to
                "Shipping method \"Standard\" needs an identifier",
            arrayOf(method("express", "Express", "7.50"), method("express", "Express (again)", "9.00")) to
                "Shipping method identifier \"express\" is used more than once",
            arrayOf(method("pickup", "Pickup", "-1.00")) to
                "Amount for \"Pickup\" must not be negative",
            arrayOf(method("express", "Express", "7,50")) to
                "Amount for \"Express\" must be a finite number or a decimal string like \"19.99\""
        )

        cases.forEach { (methods, message) ->
            val error = assertThrows(IllegalArgumentException::class.java) {
                build(paymentRequest(beans, shippingMethods = methods))
            }
            assertEquals(message, error.message)
        }
    }

    @Test
    fun shippingMethods_doNotMakeUpForANegativeItemTotal() {
        val error = assertThrows(IllegalArgumentException::class.java) {
            build(
                paymentRequest(
                    arrayOf(item("Coffee", "4.99"), item("Discount", "-10.00")),
                    shippingMethods = arrayOf(method("express", "Express", "6.00"), method("standard", "Standard", "0"))
                )
            )
        }

        assertEquals("Payment total must not be negative, got -5.01", error.message)
    }

    @Test
    fun isReadyToPayRequest_neverAsksForContacts() {
        val parameters = GooglePayRequestBuilder.createIsReadyToPayRequest(GooglePayCardParameters.DEFAULT).cardParameters()

        assertFalse(parameters.has("billingAddressRequired"))
    }

    // Card networks and auth methods

    private fun JSONObject.strings(key: String): List<String> = getJSONArray(key).strings()

    private fun cardParametersOf(
        networks: Array<String>?,
        authMethods: Array<String>? = null,
        merchantCapabilities: Array<String>? = null
    ) = GooglePayCardParameters.from(networks, authMethods, merchantCapabilities)

    @Test
    fun supportedNetworks_areTheOnlyNetworksInTheRequestTheReadinessCheckAndTheButton() {
        val request = build(paymentRequest(coffee, supportedNetworks = arrayOf("visa", "mastercard")))
        val parameters = cardParametersOf(arrayOf("visa", "mastercard"))
        val readiness = GooglePayRequestBuilder.createIsReadyToPayRequest(parameters, existingPaymentMethodRequired = true)
        val button = GooglePayRequestBuilder.createAllowedPaymentMethods(parameters)

        val expected = listOf("VISA", "MASTERCARD")
        assertEquals(expected, request.cardParameters().strings("allowedCardNetworks"))
        assertEquals(expected, readiness.cardParameters().strings("allowedCardNetworks"))
        assertEquals(
            expected,
            button.getJSONObject(0).getJSONObject("parameters").strings("allowedCardNetworks")
        )
        assertEquals(
            readiness.getJSONArray("allowedPaymentMethods").toString(),
            button.toString()
        )
    }

    @Test
    fun supportedNetworks_mapEveryGooglePayNetworkIgnoringCase() {
        val parameters = cardParametersOf(
            arrayOf("VISA", "MasterCard", "amex", "discover", "jcb", "interac", "electron", "maestro", "elo")
        )

        assertEquals(
            listOf("VISA", "MASTERCARD", "AMEX", "DISCOVER", "JCB", "INTERAC", "ELECTRON", "MAESTRO", "ELO"),
            parameters.cardNetworks
        )
    }

    @Test
    fun supportedNetworks_leaveOutNetworksGooglePayDoesNotOffer() {
        val parameters = cardParametersOf(arrayOf("cartesBancaires", "visa", "mada", "VISA"))

        assertEquals(listOf("VISA"), parameters.cardNetworks)
    }

    @Test
    fun supportedNetworks_defaultToTheFourCommonNetworks() {
        val parameters = GooglePayRequestBuilder.createIsReadyToPayRequest(GooglePayCardParameters.DEFAULT).cardParameters()

        assertEquals(
            listOf("VISA", "MASTERCARD", "AMEX", "DISCOVER"),
            parameters.strings("allowedCardNetworks")
        )
        assertEquals(listOf("PAN_ONLY", "CRYPTOGRAM_3DS"), parameters.strings("allowedAuthMethods"))
    }

    @Test
    fun supportedNetworks_rejectUnknownNames() {
        for (name in listOf("vsa", "unknown", "")) {
            val error = assertThrows(IllegalArgumentException::class.java) {
                build(paymentRequest(coffee, supportedNetworks = arrayOf("visa", name)))
            }

            assertEquals(
                "Unknown payment network \"$name\". Use a PaymentNetwork value such as \"visa\" or \"mastercard\"",
                error.message
            )
        }
    }

    @Test
    fun supportedNetworks_rejectAListWithoutAGooglePayNetwork() {
        val empty = assertThrows(IllegalArgumentException::class.java) {
            build(paymentRequest(coffee, supportedNetworks = emptyArray()))
        }
        val iosOnly = assertThrows(IllegalArgumentException::class.java) {
            build(paymentRequest(coffee, supportedNetworks = arrayOf("cartesBancaires", "mada")))
        }

        assertEquals("supportedNetworks needs at least one network", empty.message)
        assertEquals("Google Pay offers none of these networks: cartesBancaires, mada", iosOnly.message)
    }

    @Test
    fun authMethods_canBeRestrictedToCryptogram3ds() {
        val request = build(
            paymentRequest(coffee, googlePayAllowedAuthMethods = arrayOf("cryptogram_3ds"))
        )

        assertEquals(listOf("CRYPTOGRAM_3DS"), request.cardParameters().strings("allowedAuthMethods"))
    }

    @Test
    fun authMethods_keepTheGivenOrderWithoutDuplicates() {
        val parameters = cardParametersOf(null, arrayOf("CRYPTOGRAM_3DS", "PAN_ONLY", "pan_only"))

        assertEquals(listOf("CRYPTOGRAM_3DS", "PAN_ONLY"), parameters.authMethods)
    }

    @Test
    fun authMethods_rejectUnknownAndEmptyLists() {
        val unknown = assertThrows(IllegalArgumentException::class.java) {
            build(paymentRequest(coffee, googlePayAllowedAuthMethods = arrayOf("3DS")))
        }
        val empty = assertThrows(IllegalArgumentException::class.java) {
            build(paymentRequest(coffee, googlePayAllowedAuthMethods = emptyArray()))
        }

        assertEquals(
            "Unknown Google Pay auth method \"3DS\". Use \"PAN_ONLY\" or \"CRYPTOGRAM_3DS\"",
            unknown.message
        )
        assertEquals(
            "Google Pay needs at least one auth method: \"PAN_ONLY\" or \"CRYPTOGRAM_3DS\"",
            empty.message
        )
    }

    // Merchant capabilities

    @Test
    fun debitOnly_leavesCreditCardsOutOfTheRequestTheReadinessCheckAndTheButton() {
        val request = build(paymentRequest(coffee, merchantCapabilities = arrayOf("3DS", "Debit")))
        val parameters = cardParametersOf(null, merchantCapabilities = arrayOf("3DS", "Debit"))
        val readiness = GooglePayRequestBuilder.createIsReadyToPayRequest(parameters, existingPaymentMethodRequired = true)
        val button = GooglePayRequestBuilder.createAllowedPaymentMethods(parameters)

        assertFalse(request.cardParameters().getBoolean("allowCreditCards"))
        assertFalse(readiness.cardParameters().getBoolean("allowCreditCards"))
        assertFalse(button.getJSONObject(0).getJSONObject("parameters").getBoolean("allowCreditCards"))
        assertEquals(
            readiness.getJSONArray("allowedPaymentMethods").toString(),
            button.toString()
        )
    }

    @Test
    fun debitOnly_isMatchedIgnoringCase() {
        for (capabilities in listOf(arrayOf("debit"), arrayOf("3ds", "DEBIT"))) {
            val parameters = build(paymentRequest(coffee, merchantCapabilities = capabilities)).cardParameters()

            assertFalse(capabilities.joinToString(), parameters.getBoolean("allowCreditCards"))
        }
    }

    @Test
    fun creditOnly_acceptsEveryCardType() {
        // Google Pay cannot leave debit cards out.
        val parameters = build(paymentRequest(coffee, merchantCapabilities = arrayOf("3DS", "Credit")))
            .cardParameters()

        assertFalse(parameters.has("allowCreditCards"))
        assertFalse(parameters.has("allowPrepaidCards"))
    }

    @Test
    fun creditAndDebit_acceptEveryCardType() {
        val parameters = build(paymentRequest(coffee, merchantCapabilities = arrayOf("Debit", "credit")))
            .cardParameters()

        assertFalse(parameters.has("allowCreditCards"))
    }

    @Test
    fun neitherCreditNorDebit_acceptsEveryCardType() {
        for (capabilities in listOf(arrayOf("3DS"), arrayOf("EMV"), emptyArray())) {
            val parameters = build(paymentRequest(coffee, merchantCapabilities = capabilities)).cardParameters()

            assertFalse(capabilities.joinToString(), parameters.has("allowCreditCards"))
        }
        val readiness = GooglePayRequestBuilder.createIsReadyToPayRequest(GooglePayCardParameters.DEFAULT)
        assertFalse(readiness.cardParameters().has("allowCreditCards"))
    }

    @Test
    fun merchantCapabilities_rejectUnknownValuesLikeIos() {
        for (capability in listOf("Prepaid", "3-D Secure", "")) {
            val error = assertThrows(IllegalArgumentException::class.java) {
                build(paymentRequest(coffee, merchantCapabilities = arrayOf("3DS", capability)))
            }

            assertEquals(
                "Unknown merchant capability \"$capability\". Use \"3DS\", \"EMV\", \"Credit\" or \"Debit\"",
                error.message
            )
        }
        assertThrows(IllegalArgumentException::class.java) {
            cardParametersOf(null, merchantCapabilities = arrayOf("Unknown"))
        }
    }

    // Prepaid cards

    @Test
    fun allowPrepaidCardsFalse_leavesPrepaidCardsOutOfTheRequestTheReadinessCheckAndTheButton() {
        val request = build(paymentRequest(coffee, googlePayAllowPrepaidCards = false))
        val parameters = GooglePayCardParameters.from(arrayOf("visa"), null, null, allowPrepaidCards = false)
        val readiness = GooglePayRequestBuilder.createIsReadyToPayRequest(parameters, existingPaymentMethodRequired = true)
        val button = GooglePayRequestBuilder.createAllowedPaymentMethods(parameters)

        assertFalse(request.cardParameters().getBoolean("allowPrepaidCards"))
        assertFalse(readiness.cardParameters().getBoolean("allowPrepaidCards"))
        assertFalse(button.getJSONObject(0).getJSONObject("parameters").getBoolean("allowPrepaidCards"))
        assertEquals(
            readiness.getJSONArray("allowedPaymentMethods").toString(),
            button.toString()
        )
    }

    @Test
    fun allowPrepaidCardsOmittedOrTrue_sendsTheSameRequestAsBefore() {
        val omitted = build(paymentRequest(coffee))
        val allowed = build(paymentRequest(coffee, googlePayAllowPrepaidCards = true))

        assertFalse(omitted.cardParameters().has("allowPrepaidCards"))
        assertEquals(omitted.toString(), allowed.toString())
        assertFalse(
            GooglePayRequestBuilder.createIsReadyToPayRequest(GooglePayCardParameters.DEFAULT)
                .cardParameters().has("allowPrepaidCards")
        )
    }

    @Test
    fun allowPrepaidCardsFalse_combinesWithDebitOnly() {
        val parameters = build(
            paymentRequest(coffee, merchantCapabilities = arrayOf("3DS", "Debit"), googlePayAllowPrepaidCards = false)
        ).cardParameters()

        assertFalse(parameters.getBoolean("allowCreditCards"))
        assertFalse(parameters.getBoolean("allowPrepaidCards"))
    }

    // Assurance details

    @Test
    fun assuranceDetailsRequired_asksForThemInThePaymentRequestOnly() {
        val request = build(paymentRequest(coffee, googlePayAssuranceDetailsRequired = true))
        val readiness = GooglePayRequestBuilder.createIsReadyToPayRequest(GooglePayCardParameters.DEFAULT)
        val button = GooglePayRequestBuilder.createAllowedPaymentMethods(GooglePayCardParameters.DEFAULT)

        assertTrue(request.cardParameters().getBoolean("assuranceDetailsRequired"))
        assertFalse(readiness.cardParameters().has("assuranceDetailsRequired"))
        assertFalse(button.getJSONObject(0).getJSONObject("parameters").has("assuranceDetailsRequired"))
    }

    @Test
    fun assuranceDetailsOmittedOrFalse_sendsTheSameRequestAsBefore() {
        val omitted = build(paymentRequest(coffee))
        val notRequired = build(paymentRequest(coffee, googlePayAssuranceDetailsRequired = false))

        assertFalse(omitted.cardParameters().has("assuranceDetailsRequired"))
        assertEquals(omitted.toString(), notRequired.toString())
    }

    @Test
    fun assuranceDetailsRequired_combinesWithABillingAddress() {
        val parameters = build(
            paymentRequest(coffee, billingContactRequired = true, googlePayAssuranceDetailsRequired = true)
        ).cardParameters()

        assertTrue(parameters.getBoolean("assuranceDetailsRequired"))
        assertTrue(parameters.getBoolean("billingAddressRequired"))
    }

    // Payment data callbacks

    private fun buildWithCallbacks(request: PaymentRequest, callbacks: CallbackIntents): JSONObject =
        GooglePayRequestBuilder.createPaymentDataRequest(
            request,
            WalletConstants.ENVIRONMENT_TEST,
            callbacks = callbacks
        )

    @Test
    fun onAuthorize_asksGooglePayForThePaymentAuthorizationCallback() {
        val request = buildWithCallbacks(
            paymentRequest(arrayOf(item("Coffee", "4.50"))),
            CallbackIntents(authorization = true)
        )

        assertEquals(listOf("PAYMENT_AUTHORIZATION"), request.getJSONArray("callbackIntents").strings())
        assertFalse(request.has("shippingOptionRequired"))
    }

    @Test
    fun withoutCallbacks_theRequestIsUnchanged() {
        val request = paymentRequest(
            arrayOf(item("Coffee", "4.50")),
            shippingContactRequired = true,
            shippingMethods = shippingMethods
        )
        val withCallbacks = buildWithCallbacks(request, CallbackIntents(authorization = true))

        val plain = build(request)

        assertFalse(plain.has("callbackIntents"))
        assertFalse(plain.has("shippingOptionRequired"))
        withCallbacks.remove("callbackIntents")
        assertEquals(withCallbacks.toString(), plain.toString())
    }

    @Test
    fun sheetCallbacks_askForEveryIntentInGooglesOrder() {
        val request = buildWithCallbacks(
            paymentRequest(arrayOf(item("Coffee", "4.50")), shippingContactRequired = true),
            CallbackIntents(authorization = true, shippingAddress = true, shippingOption = true, paymentMethod = true)
        )

        assertEquals(
            listOf("PAYMENT_AUTHORIZATION", "SHIPPING_ADDRESS", "SHIPPING_OPTION", "PAYMENT_METHOD"),
            request.getJSONArray("callbackIntents").strings()
        )
    }

    @Test
    fun shippingOption_letsThePayerPickAShippingMethod() {
        val methods = arrayOf(
            ShippingMethod("standard", "Standard", PaymentAmount.create("4.50"), "3-5 days"),
            ShippingMethod("express", "Express", PaymentAmount.create("9.00"), " ")
        )
        val request = buildWithCallbacks(
            paymentRequest(arrayOf(item("Beans", "18.00")), shippingContactRequired = true, shippingMethods = methods),
            CallbackIntents(authorization = true, shippingOption = true)
        )

        assertTrue(request.getBoolean("shippingOptionRequired"))
        val parameters = request.getJSONObject("shippingOptionParameters")
        assertEquals("standard", parameters.getString("defaultSelectedOptionId"))
        val options = parameters.getJSONArray("shippingOptions").objects()
        assertEquals(listOf("standard", "express"), options.map { it.getString("id") })
        assertEquals(listOf("Standard", "Express"), options.map { it.getString("label") })
        assertEquals("3-5 days", options[0].getString("description"))
        assertFalse(options[1].has("description"))
        // The first method is charged until the payer picks another.
        assertEquals("22.50", request.totalPrice())
    }

    @Test
    fun shippingOption_rejectsAMethodGooglePayCantCharge() {
        // KWD allows three decimal places; Google Pay takes two.
        val methods = arrayOf(
            ShippingMethod("standard", "Standard", PaymentAmount.create("0.000"), null),
            ShippingMethod("express", "Express", PaymentAmount.create("1.005"), null)
        )
        val request = paymentRequest(
            arrayOf(item("Beans", "18.000")),
            currencyCode = "KWD",
            shippingContactRequired = true,
            shippingMethods = methods
        )

        val error = assertThrows(IllegalArgumentException::class.java) {
            buildWithCallbacks(request, CallbackIntents(authorization = true, shippingOption = true))
        }
        assertEquals("Google Pay accepts at most two decimal places, got 1.005", error.message)
        // Without the picker only the first method is charged, as before.
        assertEquals("18.00", build(request).totalPrice())
    }

    @Test
    fun transactionInfoUpdate_chargesTheGivenItemsAndMethod() {
        val request = paymentRequest(arrayOf(item("Beans", "18.00")), shippingMethods = shippingMethods)

        val update = GooglePayRequestBuilder.createTransactionInfoUpdate(
            request,
            arrayOf(item("Beans", "18.00"), item("Tax", "1.50", kind = PaymentItemKind.TAX)),
            shippingMethods[1]
        )

        assertEquals("28.50", update.getString("totalPrice"))
        assertEquals("FINAL", update.getString("totalPriceStatus"))
        assertEquals("USD", update.getString("currencyCode"))
        assertEquals("US", update.getString("countryCode"))
        assertEquals("Total", update.getString("totalPriceLabel"))
        // Required in an update.
        assertEquals("DEFAULT", update.getString("checkoutOption"))
        assertEquals(
            listOf("Beans", "Tax", "Express"),
            update.getJSONArray("displayItems").objects().map { it.getString("label") }
        )
    }

    @Test
    fun transactionInfoUpdate_keepsTheRequestsCheckoutOption() {
        val request = paymentRequest(
            arrayOf(item("Beans", "18.00")),
            googlePayCheckoutOption = GooglePayCheckoutOption.COMPLETEIMMEDIATEPURCHASE
        )

        val update = GooglePayRequestBuilder.createTransactionInfoUpdate(request, request.paymentItems, null)

        assertEquals("COMPLETE_IMMEDIATE_PURCHASE", update.getString("checkoutOption"))
    }

    @Test
    fun transactionInfoUpdate_rejectsWhatTheRequestWouldReject() {
        val request = paymentRequest(arrayOf(item("Beans", "18.00")))

        assertThrows(IllegalArgumentException::class.java) {
            GooglePayRequestBuilder.createTransactionInfoUpdate(request, arrayOf(item("Refund", "-1.00")), null)
        }
        assertThrows(IllegalArgumentException::class.java) {
            GooglePayRequestBuilder.createTransactionInfoUpdate(request, arrayOf(item("Beans", "1.005")), null)
        }
    }
}
