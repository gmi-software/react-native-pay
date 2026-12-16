# Quick Start

Get a minimal Apple Pay / Google Pay checkout running in your app.

## What this quick start covers

- Native button rendering and payment-sheet trigger.
- Charging the token on your backend while the sheet waits (`onAuthorize`).
- Getting back a `PaymentResult` that reflects your server's answer.

This guide does **not** replace platform onboarding (Apple/Google) or gateway-specific backend implementation.

## 1. Prerequisites

- React Native **0.70+** with the **New Architecture** (the pay buttons are Nitro Views)
- **react-native-nitro-modules** **0.36.0+** (required)
- **Android minSdkVersion** **26+** (required)
- **Expo 53–57** if you use Expo (SDK 57 requires Node.js 22.13+)

## 2. Install dependencies

```bash
# Install Nitro Modules first
bun add react-native-nitro-modules
# or: npm install react-native-nitro-modules

# Then the payment library
bun add @gmisoftware/react-native-pay
```

## 3. Native configuration

Apply platform setup before testing checkout:

- [Installation](../../README.md#installation) for dependency + setup flow.
- [Expo plugin](../setup/expo-plugin.md) for Expo projects.
- [iOS Apple Pay setup](../setup/ios-apple-pay.md) for Merchant ID and certificates.
- [Android Google Pay setup](../setup/android-google-pay.md) for Google Pay API and gateway configuration.
- [Bare React Native setup](../setup/bare-react-native.md) for manual native configuration.

If you are using Expo, run `npx expo prebuild --clean` after plugin changes and rebuild.

## 4. Minimal checkout screen

Use the hook and the platform-specific button. Your server creates the order and prices it; the screen shows its lines and pays for that order. Pass `onAuthorize` to charge the token on your server: `startPayment()` resolves with `status: 'success'` only when your server charged the payment. The Apple Pay or Google Pay sheet waits for your server and shows its answer. If Google Pay returns the payment without asking first, `onAuthorize` runs after its sheet has closed, so the sheet can't show the outcome.

```tsx
import React, { useEffect } from 'react'
import {
  usePaymentCheckout,
  ApplePayButton,
  GooglePayButton,
  formatAmount,
} from '@gmisoftware/react-native-pay'
import { Platform, View, Text, ActivityIndicator } from 'react-native'

// An order your server created and priced, for example when the user opened
// checkout. Use your own type. Render the screen with `key={order.id}`, so a
// new order starts with an empty cart instead of the previous order's lines.
type Order = {
  id: string
  lines: { label: string; amount: string }[]
}

function CheckoutScreen({ order }: { order: Order }) {
  const {
    // Payment availability
    isSupported,
    isCheckingStatus,

    // Cart
    items,
    total,
    addItems,
    clearItems,

    // Payment processing
    startPayment,
    isProcessing,
    error,
  } = usePaymentCheckout({
    merchantName: 'Your Store',
    currencyCode: 'USD',
    countryCode: 'US',
    // Charge on your server. It charges the order's stored amount, not one
    // the app sends, and allows one charge per order, so a retry after
    // a timeout can't charge twice.
    onAuthorize: async (token) => {
      const response = await fetch('https://api.yourserver.com/process-payment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // `total` is what the sheet showed: the server rejects the charge
        // if the order no longer matches it.
        body: JSON.stringify({ token, orderId: order.id, total: formatAmount(total, 'USD') }),
      })
      return response.ok
        ? { status: 'success' }
        : { status: 'failure', error: 'Payment failed' }
    },
  })

  // The sheet shows the lines your server priced. startPayment() fails
  // for an empty cart, so fill it before the user taps pay.
  useEffect(() => {
    addItems(order.lines)
    return clearItems
  }, [order, addItems, clearItems])

  const handlePay = async () => {
    const result = await startPayment()
    if (result.status === 'success') {
      // Your server charged the payment: show your confirmation here.
    }
    // 'failed': `error` is set, including when your server declined or
    // could not be reached.
    // 'cancelled': the user closed the sheet, and `error` stays null.
  }

  if (isCheckingStatus) {
    return <View><ActivityIndicator /></View>
  }

  if (!isSupported) {
    return <View><Text>Apple Pay / Google Pay is not available</Text></View>
  }

  return (
    <View style={{ padding: 20 }}>
      {items.map((item, index) => (
        <Text key={index}>{item.label}: ${formatAmount(item.amount)}</Text>
      ))}
      <Text style={{ fontSize: 20, marginVertical: 10 }}>Total: ${total.toFixed(2)}</Text>
      {error && <Text style={{ color: 'red' }}>Error: {error.message}</Text>}
      {isProcessing ? (
        <ActivityIndicator size="large" />
      ) : (
        Platform.OS === 'ios' ? (
          <ApplePayButton buttonType="buy" buttonStyle="black" onPress={handlePay} style={{ width: '100%', height: 48 }} />
        ) : (
          <GooglePayButton buttonType="buy" theme="dark" radius={4} onPress={handlePay} style={{ width: '100%', height: 48 }} />
        )
      )}
    </View>
  )
}
```

Without `onAuthorize`, Apple Pay shows its success checkmark as soon as the user authorizes, and `startPayment()` resolves with `status: 'success'` before your server has charged anything. Don't tell the user the payment succeeded until your server answers. See [Server-side processing](server-processing.md#charge-before-the-sheet-closes) for timeouts, retries and Android behavior.

If the user builds the cart in the app, have your server create or update the order for that cart before the user taps pay, and keep the same order ID across retries so the idempotency key stays the same. See [Dynamic cart](dynamic-cart.md).

If you are integrating with Stripe or Przelewy24, follow the provider cookbook: [Stripe](../integrations/stripe.md) or [Przelewy24](../integrations/przelewy24.md).

## 5. Run and test

- **iOS:** Real device with a card in Wallet; Simulator has limited support.
- **Android:** Real device or emulator with Google Play Services; add a card in Google Pay.
- For **Google Pay**, configure `googlePayMerchantId`, `googlePayEnvironment`, `googlePayGateway`, and `googlePayGatewayMerchantId` or `googlePayGatewayParameters` (Stripe, for example, takes parameters: see [Stripe](../integrations/stripe.md)) when you move to a real gateway (see [Android setup](../setup/android-google-pay.md) and [API: usePaymentCheckout](../api/use-payment-checkout.md)).

## 6. Before you ship

- [ ] `react-native-nitro-modules` and `@gmisoftware/react-native-pay` installed.
- [ ] Native config done (Expo plugin + prebuild, or bare iOS entitlements + Android manifest).
- [ ] Checkout screen uses `usePaymentCheckout` and the platform-specific button.
- [ ] Apple and/or Google account/platform configuration is complete.
- [ ] Backend endpoint validates order amount/currency and processes the token with your gateway.
- [ ] Idempotency and retry handling are implemented server-side.
- [ ] Real-device tests passed on iOS and Android.

Next: [Payment flow](payment-flow.md) or [Installation & Setup](../../README.md#installation).
