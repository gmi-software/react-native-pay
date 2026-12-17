<img width="1660" height="512" alt="react-native-pay" src="./assets/react-native-pay.png" />

<div align="center">

**Apple Pay and Google Pay are two SDKs, two request formats and two buttons? Take both from one hook.**

Apple Pay (PassKit) on iOS and Google Pay (Play services Wallet) on Android behind one typed API, built on **[Nitro Modules](https://nitro.margelo.com/)**. `usePaymentCheckout()` checks availability, holds the cart, opens the native sheet and hands the payment token to your server while the sheet waits for the answer. The native `ApplePayButton` and `GooglePayButton` start it, and an Expo config plugin sets up the entitlements and the manifest.

[![npm version](https://img.shields.io/npm/v/@gmisoftware/react-native-pay.svg)](https://www.npmjs.com/package/@gmisoftware/react-native-pay)
[![npm downloads](https://img.shields.io/npm/dw/@gmisoftware/react-native-pay.svg)](https://www.npmjs.com/package/@gmisoftware/react-native-pay)
[![GitHub stars](https://img.shields.io/github/stars/gmi-software/react-native-pay?style=flat)](https://github.com/gmi-software/react-native-pay/stargazers)
[![New Architecture](https://img.shields.io/badge/New_Architecture-required-0F52FF.svg)](https://reactnative.dev/architecture/landing-page)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![CI](https://github.com/gmi-software/react-native-pay/actions/workflows/ci.yml/badge.svg)](https://github.com/gmi-software/react-native-pay/actions/workflows/ci.yml)

[How it works](#how-it-works) • [Installation](#installation) • [Usage](#usage) • [Documentation](#documentation) • [Example app](./example)

</div>

## How it works

1. **Check availability.** `isSupported` and `hasActiveCard` tell you which button to show: pay, or set up a card. See [Check availability](docs/guides/availability.md).
2. **Build the cart.** Add the lines your server priced with `addItems()`, or build a `PaymentRequest` yourself with [`HybridPaymentHandler`](docs/api/hybrid-payment-handler.md).
3. **Show the native button.** `ApplePayButton` on iOS, `GooglePayButton` on Android.
4. **Charge on your server.** The user authorizes in the sheet, `onAuthorize` sends the token to your backend, and the sheet shows your server's answer.
5. **Read the result.** `startPayment()` resolves with `status: 'success'` only when your server charged the order.

This library does not charge cards. It returns the token, and your backend charges it with your gateway: [Stripe](docs/integrations/stripe.md), [Przelewy24](docs/integrations/przelewy24.md), Adyen, Braintree or any other that accepts Apple Pay and Google Pay tokens.

| | Apple Pay (iOS) | Google Pay (Android) |
| --- | --- | --- |
| Native button | `ApplePayButton` (`PKPaymentButton`) | `GooglePayButton` (Google's `PayButton`) |
| Cart updates while the sheet is open | Shipping address and method, card, coupon code | Shipping address and method, card (one-off payments) |
| Shipping, email, phone and billing details | ✓ | ✓ |
| Subscriptions and later payments (merchant tokens) | ✓ | ✓ (Merchant Initiated Transactions) |
| Several merchants in one sheet | iOS 16+ | – |

> [!IMPORTANT]
> Use Apple Pay and Google Pay only for physical goods and for services used outside the app. Digital content, subscriptions to digital content and in-app features must use In-App Purchase on iOS and Google Play Billing on Android, or the app can be rejected in App Review or removed from Google Play. See [What you can sell](docs/limitations.md#what-you-can-sell-with-apple-pay-and-google-pay).

## Installation

React Native with the **New Architecture**, `react-native-nitro-modules` 0.36.0+, and Android `minSdkVersion` 26+. Expo SDK 53–57 needs a [development build](https://docs.expo.dev/develop/development-builds/introduction/); Expo Go does not work. See [Compatibility](docs/compatibility.md) for the tested versions.

```bash
npm install @gmisoftware/react-native-pay react-native-nitro-modules
```

With Expo, add the config plugin to `app.json` and rebuild. `merchantIdentifier` adds the Apple Pay entitlement, and `enableGooglePay` adds the Google Pay manifest entry:

```json
{
  "expo": {
    "plugins": [
      [
        "@gmisoftware/react-native-pay",
        {
          "merchantIdentifier": "merchant.com.yourcompany.app",
          "enableGooglePay": true
        }
      ]
    ]
  }
}
```

```bash
npx expo prebuild --clean
npx expo run:ios   # or run:android
```

Without Expo, run `cd ios && pod install` and set up the entitlement and the manifest by hand: see [Bare React Native setup](docs/setup/bare-react-native.md). Both platforms also need an account setup before the sheet opens: a Merchant ID for [Apple Pay](docs/setup/ios-apple-pay.md), and the Google Pay API and your gateway for [Google Pay](docs/setup/android-google-pay.md).

## Usage

```tsx
import { useEffect } from 'react'
import { Platform } from 'react-native'
import {
  ApplePayButton,
  GooglePayButton,
  formatAmount,
  usePaymentCheckout,
} from '@gmisoftware/react-native-pay'

type Order = { id: string; lines: { label: string; amount: string }[] }

export function PayButton({ order }: { order: Order }) {
  const { isSupported, total, addItems, clearItems, startPayment } =
    usePaymentCheckout({
      merchantName: 'Your Store',
      countryCode: 'US',
      currencyCode: 'USD',
      googlePayEnvironment: 'TEST',
      // Charge on your server while the sheet waits for the answer.
      onAuthorize: async (token) => {
        const response = await fetch('https://api.example.com/pay', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            token,
            orderId: order.id,
            total: formatAmount(total, 'USD'),
          }),
        })
        return response.ok
          ? { status: 'success' }
          : { status: 'failure', error: 'Payment failed' }
      },
    })

  // The sheet lists the lines your server priced.
  useEffect(() => {
    addItems(order.lines)
    return clearItems
  }, [order, addItems, clearItems])

  const pay = async () => {
    const result = await startPayment()
    if (result.status === 'success') {
      // Your server charged the order: show the confirmation.
    }
  }

  if (!isSupported) return null

  return Platform.OS === 'ios' ? (
    <ApplePayButton buttonType="buy" buttonStyle="black" onPress={pay} style={{ height: 48 }} />
  ) : (
    <GooglePayButton buttonType="buy" theme="dark" onPress={pay} style={{ height: 48 }} />
  )
}
```

`startPayment()` resolves with `'success'`, `'failed'` (with a `code`, and `error` set) or `'cancelled'` when the user closes the sheet. Without `onAuthorize`, Apple Pay shows its checkmark as soon as the user authorizes, before your server has charged anything. The [Quick start](docs/guides/quick-start.md) builds a whole checkout screen, and [Server-side processing](docs/guides/server-processing.md) covers timeouts, retries and idempotency.

## Documentation

| | |
| --- | --- |
| [Quick start](docs/guides/quick-start.md) | A checkout screen from install to a charged order |
| [Payment flow](docs/guides/payment-flow.md) | The flow end to end, results and error codes |
| **Setup** | |
| [Expo config plugin](docs/setup/expo-plugin.md) | Plugin options for the Apple Pay entitlement and the Google Pay manifest entry |
| [iOS (Apple Pay)](docs/setup/ios-apple-pay.md) | Merchant ID, capability and payment processing certificate |
| [Android (Google Pay)](docs/setup/android-google-pay.md) | Google Pay API, gateway and direct tokenization, 3-D Secure, production access |
| [Bare React Native](docs/setup/bare-react-native.md) | Entitlements and manifest by hand, without the Expo plugin |
| **API reference** | |
| [`usePaymentCheckout`](docs/api/use-payment-checkout.md) | The hook: configuration, cart, availability and `startPayment` |
| [`ApplePayButton` and `GooglePayButton`](docs/api/components.md) | Button props, types and styles |
| [`HybridPaymentHandler`](docs/api/hybrid-payment-handler.md) | The low-level API: service status, `startPayment`, Wallet setup |
| [Utilities](docs/api/utils.md) | Building requests and items, totals and amount formatting |
| [Types](docs/api/types.md) | `PaymentRequest`, `PaymentResult`, tokens, contacts and errors |
| **Guides** | |
| [Check availability](docs/guides/availability.md) | Which button to show, from `isSupported` and `hasActiveCard` |
| [Manual flow](docs/guides/manual-flow.md) | Payments without the hook |
| [Dynamic cart](docs/guides/dynamic-cart.md) | Cart state in the app and updates while the sheet is open |
| [Shipping and contact details](docs/guides/contact-details.md) | Addresses, email, phone and shipping methods |
| [Subscriptions and later payments](docs/guides/merchant-tokens.md) | Recurring, deferred and automatic reload payments with merchant tokens |
| [Paying several merchants](docs/guides/multi-merchant.md) | One Apple Pay sheet for several merchants |
| [Server-side processing](docs/guides/server-processing.md) | Charging the token, idempotency, timeouts and decrypting it yourself |
| [Testing payments](docs/guides/testing.md) | Apple Pay sandbox, Google Pay `TEST`, the Simulator and the release checklist |
| **Payment providers** | |
| [Stripe](docs/integrations/stripe.md) | Apple Pay and Google Pay tokens charged with a Stripe PaymentIntent |
| [Przelewy24](docs/integrations/przelewy24.md) | Wallet payments processed by Przelewy24 |
| **Reference** | |
| [Compatibility](docs/compatibility.md) | Requirements, tested versions and migration notes |
| [Limitations](docs/limitations.md) | What the library leaves to you and what you can sell |
| [Troubleshooting](docs/troubleshooting.md) | Buttons that don't show, sheets that close, build errors |
| [Architecture](ARCHITECTURE.md) | Package layout, the native modules and how a payment runs |
| [Changelog](CHANGELOG.md) | Every release |
| [Example app](./example) | A checkout with both buttons, a cart and a simulated server |

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md) for the toolchain, tests and commit conventions. Releases are published from CI, see [RELEASING.md](./RELEASING.md). Report vulnerabilities privately, see [SECURITY.md](./SECURITY.md).

## License

MIT, see [LICENSE](./LICENSE).

---

<div align="center">

Built and maintained by [GMI Software](https://gmi.software/open-source) on [Nitro Modules](https://nitro.margelo.com/) by [Margelo](https://margelo.com/). If it saves your checkout, a ⭐ helps other React Native developers find it.

</div>
