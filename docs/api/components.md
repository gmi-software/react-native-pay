# Button components

Native payment buttons: **ApplePayButton** (iOS) and **GooglePayButton** (Android). Use the one that matches the platform. On the other platform a button renders nothing and, in development, logs a warning.

## ApplePayButton (iOS only)

Renders the system Apple Pay button. Only available on iOS.

### Props

| Prop | Type | Required | Description |
|------|------|----------|-------------|
| `buttonType` | `ApplePayButtonType` | Yes | Button label type. |
| `buttonStyle` | `ApplePayButtonStyle` | Yes | Visual style. |
| `disableCardArt` | `boolean` | No | iOS 26+: show the plain button instead of the payer's default card. Defaults to `false`. See [Card art](#card-art). |
| `cornerRadius` | `number` | No | Corner radius in points. Defaults to the system radius. |
| `onPress` | `() => void` | No | Called when the user taps the button. |
| `disabled` | `boolean` | No | Ignores taps while `true`. See [Disabled buttons](#disabled-buttons). |
| `style` | `ViewStyle` | No | Layout/style (e.g. width, height). |

**ApplePayButtonType:**  
`'buy'` | `'setUp'` | `'book'` | `'donate'` | `'continue'` | `'reload'` | `'addMoney'` | `'topUp'` | `'order'` | `'rent'` | `'support'` | `'contribute'` | `'tip'` | `'plain'` | `'checkout'` | `'subscribe'` | `'inStore'`

`'plain'` shows only the Apple Pay mark, for narrow layouts. `'inStore'` reads "Pay with Apple Pay".

**ApplePayButtonStyle:**  
`'white'` | `'whiteOutline'` | `'black'`

### Example

```tsx
import { ApplePayButton } from '@gmisoftware/react-native-pay'

const handlePayment = async () => {
  // Call startPayment() from usePaymentCheckout here
}

<ApplePayButton
  buttonType="buy"
  buttonStyle="black"
  cornerRadius={24}
  onPress={handlePayment}
  style={{ width: '100%', height: 48 }}
/>
```

`cornerRadius={24}` on a 48 pt high button gives a capsule. Set the radius with this prop, not by clipping the button in a `View` with `borderRadius` and `overflow: 'hidden'`: Apple's guidelines ask apps not to crop the Apple Pay button.

### Card art

From iOS 26 the button can show the payer's default card from Wallet instead of the plain Apple Pay label. iOS picks this on its own; it is the default. Pass `disableCardArt` when your layout needs the plain button, for example a white button on a branded background. Earlier iOS versions ignore the prop.

Card art only shows on a real device with a card in Wallet. The simulator always shows the plain button, so check this prop on a device.

---

## GooglePayButton (Android only)

Renders the Google Pay button. Only available on Android.

### Props

| Prop | Type | Required | Description |
|------|------|----------|-------------|
| `buttonType` | `GooglePayButtonType` | Yes | Button label type. |
| `theme` | `'dark' \| 'light'` | Yes | Button theme. |
| `radius` | `number` | No | Corner radius in dp, like other React Native sizes. |
| `supportedNetworks` | `string[]` | No | The card networks your payment accepts, as in `PaymentRequest.supportedNetworks`. Default: `visa`, `mastercard`, `amex`, `discover`. |
| `googlePayAllowedAuthMethods` | `string[]` | No | As in `PaymentRequest.googlePayAllowedAuthMethods`. Default: both. |
| `googlePayAllowPrepaidCards` | `boolean` | No | As in `PaymentRequest.googlePayAllowPrepaidCards`. `false` leaves prepaid cards out. Default: `true`. |
| `merchantCapabilities` | `string[]` | No | As in `PaymentRequest.merchantCapabilities`. `'Debit'` without `'Credit'` leaves credit cards out. Default: every card type. |
| `onPress` | `() => void` | No | Called when the user taps the button. |
| `disabled` | `boolean` | No | Ignores taps while `true`. See [Disabled buttons](#disabled-buttons). |
| `style` | `ViewStyle` | No | Layout/style (e.g. width, height). |

The button can show the payer's card, so give it the same `supportedNetworks`, `googlePayAllowedAuthMethods`, `googlePayAllowPrepaidCards` and `merchantCapabilities` as the payment, under the same names. Otherwise it may show a card the payment then refuses. With `usePaymentCheckout`, pass them from `paymentRequest`. An invalid value (an unknown network, auth method or merchant capability, an empty `supportedNetworks` or `googlePayAllowedAuthMethods` list, or no network Google Pay offers) logs a warning in development, with the same rules as the payment. The button then keeps the cards it showed before, or the default cards on the first render, and still calls the current `onPress`. An empty `merchantCapabilities` list is valid and accepts credit and debit cards.

**GooglePayButtonType:**  
`'buy'` | `'book'` | `'checkout'` | `'donate'` | `'order'` | `'pay'` | `'subscribe'` | `'plain'` | `'pix'` | `'ewallet'`

`'donate'` is only for nonprofits that Google has validated. See [The `donate` button](../setup/android-google-pay.md#the-donate-button).

`'pix'` and `'ewallet'` pass Google's `PIX` and `EWALLET` button types, which Google's API reference does not describe yet. `'pix'` shows "Direct Pix payment" next to the Google Pay logo. Google Play services draws the button, and in our tests (Play services 24.23 and 26.11) `'ewallet'` looked the same as `'buy'`. Both change only the button: the payment sheet still offers cards, because the library asks Google Pay for card payments only.

### Example

```tsx
import { GooglePayButton } from '@gmisoftware/react-native-pay'

const handlePayment = async () => {
  // Call startPayment() from usePaymentCheckout here
}

<GooglePayButton
  buttonType="buy"
  theme="dark"
  radius={8}
  supportedNetworks={['visa', 'mastercard']}
  onPress={handlePayment}
  style={{ width: '100%', height: 48 }}
/>
```

---

## Disabled buttons

With `disabled`, the button ignores taps, for example while a payment is in progress. It looks the same as an enabled button. Apple's [Human Interface Guidelines](https://developer.apple.com/design/human-interface-guidelines/apple-pay) ask you not to make the Apple Pay button appear unavailable, and Google's [brand guidelines](https://developers.google.com/pay/api/android/guides/brand-guidelines) do not allow changing the Google Pay button's color. If the payment cannot start yet, for example before the payer picks a size, Apple suggests keeping the button enabled and explaining the problem after the tap.

```tsx
import { ApplePayButton, usePaymentCheckout } from '@gmisoftware/react-native-pay'

function PayButton() {
  const { startPayment, isProcessing } = usePaymentCheckout({
    merchantName: 'Your Store',
    currencyCode: 'USD',
    countryCode: 'US',
  })

  return (
    <ApplePayButton
      buttonType="buy"
      buttonStyle="black"
      onPress={startPayment}
      disabled={isProcessing}
      style={{ width: '100%', height: 48 }}
    />
  )
}
```

---

## Platform-specific usage

Render one button per platform:

```tsx
import { Platform } from 'react-native'
import { ApplePayButton, GooglePayButton } from '@gmisoftware/react-native-pay'

const handlePayment = async () => {
  // Call startPayment() from usePaymentCheckout here
}

const style = { width: '100%', height: 48 } as const

{Platform.OS === 'ios' ? (
  <ApplePayButton buttonType="buy" buttonStyle="black" onPress={handlePayment} style={style} />
) : (
  <GooglePayButton buttonType="buy" theme="dark" onPress={handlePayment} style={style} />
)}
```

## Custom buttons

Apple and Google require their own buttons to start a payment: don't draw your own "Apple Pay" or "G Pay" button. Use `ApplePayButton` and `GooglePayButton`, and pick the label and look with their `buttonType`, `buttonStyle`, `cornerRadius`, `disableCardArt`, `theme` and `radius` props. See Apple's [Apple Pay guidelines](https://developer.apple.com/design/human-interface-guidelines/apple-pay) and Google's [brand guidelines](https://developers.google.com/pay/api/android/guides/brand-guidelines).

## Next

- [usePaymentCheckout](use-payment-checkout.md) — Hook that provides cart and startPayment
- [HybridPaymentHandler](hybrid-payment-handler.md) — Low-level API
