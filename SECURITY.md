# Security Policy

## Supported versions

Fixes land on the latest minor release. Older minors do not receive backports:
upgrading is the supported path.

| Version              | Supported |
| -------------------- | --------- |
| Latest minor release | ✅        |
| Older releases       | ❌        |

## Reporting a vulnerability

**Do not open a public issue.**

Report it privately through
[GitHub Security Advisories](https://github.com/gmi-software/react-native-pay/security/advisories/new).
If that is not possible, email <security@gmi.software>.

Please include:

- the version of `@gmisoftware/react-native-pay`, React Native and
  `react-native-nitro-modules`
- the platform and OS version, and whether it happens in the Apple Pay sandbox,
  the Google Pay `TEST` environment or in production
- what an attacker can do with it, and a reproduction if you have one

**Never send a real payment token, card number, merchant certificate or gateway
key**, in the advisory or anywhere else. Use sandbox or `TEST` values, or redact
them.

We aim to acknowledge a report within five working days. If a fix is warranted
we will agree a disclosure timeline with you, credit you in the advisory unless
you prefer otherwise, and publish the advisory alongside the release that fixes
it.

## Payment data

The library handles the payment token and the payer's details only in memory,
on their way from Apple Pay or Google Pay to your `onAuthorize` and your
`PaymentResult`. It does not store them, log them or send them anywhere itself.
On Android, debug builds log the payment request (merchant IDs, item labels and
amounts) to Logcat; release builds log nothing.
The token is encrypted for your payment processor (or, with Google Pay `DIRECT`
tokenization, for you), and your backend charges it.

What we want to hear about:

- a token, card detail, contact detail or billing address written to a log, to
  disk or to any place other than your callbacks and the `PaymentResult`
- a payment reported as `status: 'success'` when your `onAuthorize` did not
  return a success, or one payment's outcome settling another payment
- a request sent to Apple Pay or Google Pay with an amount, currency, merchant
  or gateway other than the one your app passed
- the Expo config plugin writing an entitlement, a manifest entry or a
  permission other than those [its documentation](docs/setup/expo-plugin.md)
  describes

Your app's `PaymentResult` is not proof of payment: your server decides what to
charge and whether a charge succeeded. A flaw in your backend, your gateway's
SDK, PassKit or Google Play services is not a vulnerability of this library.
Report it to us anyway if this library makes it reachable.

## Supply chain

Releases are built and published only by the
[Release workflow](.github/workflows/release.yml), never from a developer
machine (see [RELEASING.md](RELEASING.md)):

- npm publishing uses OIDC trusted publishing, so no long-lived npm token exists
  in the repository or on any laptop
- every version published by the workflow carries
  [npm provenance](https://docs.npmjs.com/generating-provenance-statements),
  which you can verify with `npm audit signatures`
- the release job checks out with `persist-credentials: false`, and CI never
  writes to git

Versions before 0.1.0 were published by a maintainer and carry no provenance.

If you believe a published artifact does not match this repository, treat it as
a vulnerability and report it through the channel above.
