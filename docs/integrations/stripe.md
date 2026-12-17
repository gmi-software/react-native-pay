# Stripe

This cookbook shows how to take Apple Pay and Google Pay with `@gmisoftware/react-native-pay` and charge the token with Stripe on your backend, without Stripe's mobile SDKs.

The library only presents the native payment sheet and returns the wallet's token. Your backend turns that token into a Stripe token (`tok_…`) and confirms a PaymentIntent with it.

## References

- Google Pay's [gateway list](https://developers.google.com/pay/api/android/reference/request-objects#gateway), with Stripe's tokenization parameters.
- Stripe's [Google Pay](https://docs.stripe.com/google-pay) and [Apple Pay](https://docs.stripe.com/apple-pay) guides. They use Stripe's SDKs, so they cover account setup (such as the Apple Pay certificate) but not the token mapping below.
- Stripe API: [create a PaymentIntent](https://docs.stripe.com/api/payment_intents/create), [confirm a PaymentIntent](https://docs.stripe.com/api/payment_intents/confirm), and the PaymentMethod [`card` hash](https://docs.stripe.com/api/payment_methods/create), which takes a token as `card: {token: "tok_…"}`.

Stripe's API reference doesn't describe the Apple Pay token fields (`pk_token…`) below: they come from Stripe's [iOS SDK](https://github.com/stripe/stripe-ios), which sends them to `POST /v1/tokens`. Test the whole flow in Stripe's test mode before you go live.

## Prerequisites

### Android (Google Pay)

1. Complete [Android (Google Pay) setup](../setup/android-google-pay.md).
2. Pass Stripe's parameters as `googlePayGatewayParameters`. Stripe takes no `gatewayMerchantId`:

```ts
import { usePaymentCheckout } from '@gmisoftware/react-native-pay'

const isRelease = !__DEV__

usePaymentCheckout({
  merchantName: 'Your Store',
  googlePayMerchantId: 'your_google_pay_merchant_id',
  googlePayEnvironment: isRelease ? 'PRODUCTION' : 'TEST',
  googlePayGateway: 'stripe',
  googlePayGatewayParameters: {
    'stripe:version': '2018-10-31',
    // Your publishable key, not the secret one: pk_test_… with TEST.
    'stripe:publishableKey': isRelease ? 'pk_live_…' : 'pk_test_…',
  },
})
```

The card's `tokenizationSpecification` is then `{"type":"PAYMENT_GATEWAY","parameters":{"gateway":"stripe","stripe:version":"2018-10-31","stripe:publishableKey":"pk_live_…"}}`. In `PRODUCTION`, the library requires `googlePayMerchantId`, `googlePayGateway` and these parameters (or a `googlePayGatewayMerchantId`); a blank key or value fails the payment with `code: 'CONFIGURATION'` in every environment. See [`PaymentRequest`](../api/types.md#paymentrequest).

Use the publishable key of the same Stripe account and mode (test or live) as the secret key your server charges with: Stripe issues the token to that account.

When Google asks for the integration type in the [Google Pay & Wallet Console](https://pay.google.com/business/console), choose **Gateway**. See [Production access](../guides/testing.md#production-access).

### iOS (Apple Pay)

Apple Pay encrypts the token with your Merchant ID's Payment Processing Certificate, so Stripe must hold that certificate's private key. Create the certificate from a request Stripe issues:

1. Complete [iOS (Apple Pay) setup](../setup/ios-apple-pay.md) up to the Merchant ID, and use the same Merchant ID as the Expo plugin's `merchantIdentifier`.
2. In the Stripe Dashboard, open the [iOS certificate settings](https://dashboard.stripe.com/settings/ios_certificates), click **Add new application**, and download Stripe's Certificate Signing Request (CSR).
3. In Apple's [Certificates, Identifiers & Profiles](https://developer.apple.com/account/resources/identifiers/list/merchant), open the Merchant ID, create a **Payment Processing Certificate** from Stripe's CSR, and download it.
4. Upload the certificate in the same Stripe page.

A CSR gives exactly one certificate. Don't create the certificate from a CSR of your own: Stripe couldn't decrypt the token. See Stripe's [Apple Pay guide](https://docs.stripe.com/apple-pay?platform=ios) for the current steps.

Stripe doesn't take Apple's sandbox tokens. Test with a real card in Wallet and Stripe's test keys: Stripe doesn't charge the card. See [Testing](../guides/testing.md).

## Client

The server prices the order and creates its PaymentIntent. The app shows that amount and sends the token from `onAuthorize`, so the sheet waits for the charge:

```ts
import { Platform } from 'react-native'
import {
  HybridPaymentHandler,
  createPaymentRequest,
} from '@gmisoftware/react-native-pay'

const API_URL = 'https://api.yourserver.com/payments/stripe'

export async function payForCart(cartId: string) {
  // The server returns the cart's existing order on a retry.
  const orderResponse = await fetch(`${API_URL}/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ cartId }),
  })
  if (!orderResponse.ok) throw new Error('Could not create the order')
  const order: { orderId: string; amount: string; currency: string } =
    await orderResponse.json()

  const request = createPaymentRequest({
    amount: order.amount, // what the server charges, for the sheet
    label: 'Your Store',
    merchantName: 'Your Store',
    countryCode: 'US',
    currencyCode: order.currency,
    googlePayMerchantId: 'your_google_pay_merchant_id',
    googlePayEnvironment: 'TEST', // 'PRODUCTION' for live payments
    googlePayGateway: 'stripe',
    googlePayGatewayParameters: {
      'stripe:version': '2018-10-31',
      'stripe:publishableKey': 'pk_test_…',
    },
  })

  return HybridPaymentHandler.startPayment(request, {
    onAuthorize: async (token) => {
      const response = await fetch(`${API_URL}/wallet`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platform: Platform.OS, // 'ios' | 'android'
          orderId: order.orderId,
          token,
        }),
      })
      if (!response.ok) {
        const { error } = await response.json()
        return { status: 'failure', error }
      }
      return { status: 'success' }
    },
  })
}
```

Send the whole `token` and the order ID. Don't send the amount: the server takes it from the order. See [Server processing](../guides/server-processing.md) for what to send and how to show the result.

## Backend

### Turn the wallet token into a Stripe token

**Android.** With the `stripe` gateway, `token.paymentData` is Google Pay's `tokenizationData.token` as is: the JSON of a Stripe token, whose `id` is `tok_…`. Stripe's Android SDK reads it the same way.

**iOS.** `token.paymentData` is Apple's payment data, base64-encoded. Decode it to the JSON text Apple returned and send it to `POST /v1/tokens` as `pk_token`, with the fields Stripe's iOS SDK adds:

| Field | Value |
| --- | --- |
| `pk_token` | `paymentData`, base64-decoded, as UTF-8 text |
| `pk_token_instrument_name` | `token.paymentMethod.displayName` |
| `pk_token_payment_network` | Apple's name for `token.paymentMethod.network`, such as `Visa` |
| `pk_token_transaction_id` | `token.transactionIdentifier` |

Stripe's iOS SDK sends the last three only when Apple sets them, and sends Apple's network name, such as `Visa` or `MasterCard`. The library's `network` is a [`PaymentNetwork`](../api/types.md#paymentnetwork) name, such as `visa` or `mastercard`, so map it back to Apple's name, as below, or leave the field out. It has not been checked whether Stripe accepts the library's names.

### Charge the order once

Take the amount and currency from your stored order, never from the request. Give each order one PaymentIntent, created with the order and stored with it, and confirm that PaymentIntent with each token the payer sends. Once it has succeeded, Stripe refuses to confirm it again, so a retry with a new token can't charge twice. After a decline, the PaymentIntent waits for a new payment method, and the payer can retry from the same sheet.

The one exception is a canceled PaymentIntent. Stripe cancels it when a failed attempt reaches its confirmation limit, or when it expires, and a canceled PaymentIntent can't be confirmed again. It can't charge either, so replace it with a new one for the same order. Derive the new one's idempotency key from the canceled one, so two requests that both find it canceled get the same replacement, not one each. Store it only if the order still points at the canceled one, so a slow request can't put back an older PaymentIntent over a newer one that has already been paid.

Only the PaymentIntent stored with the order is ever confirmed. A PaymentIntent that never gets stored, for example one a request created before another stored its own, or one a failed call created, can't charge the payer. That is also why, after Stripe answers a create with a server error (which it [saves under the idempotency key](https://docs.stripe.com/api/idempotent_requests)), the example retries once with a new key.

```ts no-check
import { randomUUID } from 'node:crypto'
import express from 'express'
import Stripe from 'stripe'

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!)
const app = express()
app.use(express.json())

async function createIntent(order: Order, idempotencyKey: string) {
  const params: Stripe.PaymentIntentCreateParams = {
    amount: order.amountMinor, // stored in the currency's minor unit
    currency: order.currency.toLowerCase(),
    payment_method_types: ['card'],
    metadata: { orderId: order.id },
  }
  try {
    return await stripe.paymentIntents.create(params, { idempotencyKey })
  } catch (error) {
    if (!(error instanceof Stripe.errors.StripeAPIError)) throw error
    // Stripe saves a 500 under its key, so retrying the key only repeats it.
    // A new key is safe: the failed call may have created a PaymentIntent,
    // but the order never stores it, so nothing confirms it.
    return stripe.paymentIntents.create(params, {
      idempotencyKey: `${idempotencyKey}-${randomUUID()}`,
    })
  }
}

// Called by /orders when it creates the order, once per order.
async function createPaymentIntent(order: Order) {
  const intent = await createIntent(order, `order-${order.id}-intent`)
  await orders.update(order.id, { paymentIntentId: intent.id })
}

// The order's PaymentIntent, replaced if Stripe canceled it. The key names
// the canceled one: a new key, so Stripe doesn't return the canceled one
// again, and the same key for every request that replaces it.
async function paymentIntentFor(order: Order) {
  const stored = await stripe.paymentIntents.retrieve(order.paymentIntentId)
  if (stored.status !== 'canceled') return stored
  const replacement = await createIntent(order, `order-${order.id}-after-${stored.id}`)
  // Compare-and-set, such as
  //   UPDATE orders SET payment_intent_id = :to
  //   WHERE id = :id AND payment_intent_id = :from
  // returning the ID stored afterwards: ours, or a newer one that another
  // request stored first. An unused replacement is never confirmed.
  const storedId = await orders.replacePaymentIntent(order.id, {
    from: stored.id,
    to: replacement.id,
  })
  return storedId === replacement.id
    ? replacement
    : stripe.paymentIntents.retrieve(storedId)
}

// Apple's PKPaymentNetwork names for the networks you accept.
const APPLE_NETWORK_NAMES: Record<string, string> = {
  visa: 'Visa',
  mastercard: 'MasterCard',
  amex: 'AmEx',
  discover: 'Discover',
}

async function stripeTokenId(platform: string, token: PaymentToken) {
  if (platform === 'android') {
    return JSON.parse(token.paymentData).id as string // tok_…
  }
  const stripeToken = await stripe.tokens.create({
    pk_token: Buffer.from(token.paymentData, 'base64').toString('utf8'),
    pk_token_instrument_name: token.paymentMethod.displayName,
    pk_token_payment_network: APPLE_NETWORK_NAMES[token.paymentMethod.network ?? ''],
    pk_token_transaction_id: token.transactionIdentifier,
  } as Stripe.TokenCreateParams) // pk_token… aren't in the SDK's types
  return stripeToken.id
}

app.post('/payments/stripe/wallet', async (req, res) => {
  const { platform, token, orderId } = req.body
  const order = await orders.findForUser(orderId, req.user.id)
  if (!order) return res.status(404).json({ error: 'Order not found' })
  if (order.status === 'paid') return res.json({ success: true })

  const current = await paymentIntentFor(order)
  if (current.status === 'succeeded') return res.json({ success: true })

  let tokenId: string
  try {
    tokenId = await stripeTokenId(platform, token)
  } catch {
    // Nothing was charged.
    return res.status(400).json({ error: 'The payment could not be processed.' })
  }

  let intent: Stripe.PaymentIntent
  try {
    // Same as payment_method_data[type]=card&payment_method_data[card][token]=tok_…
    intent = await stripe.paymentIntents.confirm(
      current.id,
      { payment_method_data: { type: 'card', card: { token: tokenId } } } as Stripe.PaymentIntentConfirmParams,
      // One key per PaymentIntent and token, so a replacement isn't answered
      // with the canceled one's result. The PaymentIntent's state, not this
      // key, is what stops a second charge: on iOS every request creates a
      // new tok_.
      { idempotencyKey: `${current.id}-${tokenId}` }
    )
  } catch (error) {
    if (error instanceof Stripe.errors.StripeCardError) {
      // A decline: the payer can try another card in the same sheet.
      return res.status(402).json({ error: 'Your card was declined.' })
    }
    // A lost or failed response, or another request paid this
    // PaymentIntent first, so Stripe refused to confirm it again: ask Stripe.
    const latest = await stripe.paymentIntents.retrieve(current.id).catch(() => null)
    if (latest?.status !== 'succeeded') {
      // The charge may still have gone through. The webhook settles the
      // order, and the next /orders call returns it paid.
      return res.status(502).json({
        error: 'We could not confirm the payment. Check your order before you pay again.',
      })
    }
    intent = latest
  }
  if (intent.status !== 'succeeded') {
    // For example requires_action, for a card that needs 3-D Secure, or
    // canceled, which the next attempt replaces in paymentIntentFor.
    return res.status(402).json({ error: 'The payment was not completed.' })
  }

  // Stripe has charged the card, so answer success even if saving fails:
  // the payment_intent.succeeded webhook marks the order paid later.
  try {
    await orders.markPaid(order.id)
  } catch (error) {
    console.error('Paid, but the order was not updated', order.id, error)
  }
  res.json({ success: true })
})
```

Stripe's API reference documents a token in the `card` hash of [`POST /v1/payment_methods`](https://docs.stripe.com/api/payment_methods/create), but doesn't list `card` under a PaymentIntent's `payment_method_data`. Stripe's Android SDK confirms PaymentIntents with this `payment_method_data` hash from the app, with the publishable key. If Stripe refuses it from your server, create a PaymentMethod from the token first (`type=card&card[token]=tok_…`) and confirm with its ID as `payment_method`.

`stripe.paymentIntents.create` with `confirm: true` and the same `payment_method_data` charges in one call. Without a PaymentIntent stored per order, though, two attempts with different tokens would create two PaymentIntents and could both succeed. A replacement can't succeed alongside the one it replaces, because that one is canceled.

Treat Stripe's `payment_intent.succeeded` webhook as the final state of the order: a response can get lost after the charge.

## 3-D Secure

A PaymentIntent that needs 3-D Secure ends in `requires_action`, which this flow can't complete without Stripe's SDK. Device tokens (Apple Pay, and Google Pay's `'CRYPTOGRAM_3DS'`) carry their own cryptogram. Google Pay's `'PAN_ONLY'` cards don't, and where Strong Customer Authentication applies, such as the EEA, accept only device tokens:

```ts
import { usePaymentCheckout } from '@gmisoftware/react-native-pay'

usePaymentCheckout({
  googlePayAllowedAuthMethods: ['CRYPTOGRAM_3DS'],
})
```

See [Card authentication and 3-D Secure](../setup/android-google-pay.md#card-authentication-and-3-d-secure).

## Security checklist

- Keep the secret key on the server. The app only holds the publishable key.
- Never log `paymentData` or the Stripe token.
- Take the amount and currency from the order, and check that the order belongs to the user.
- One PaymentIntent per order; don't create one per attempt. Replace it only when Stripe has canceled it, and only while the order still points at the canceled one.
- Use the webhook, not the app's `PaymentResult`, as proof of payment.
