# Contributing

## Repository layout

- `package/`: the published library (`@gmisoftware/react-native-pay`). Its
  layers are described in [ARCHITECTURE.md](ARCHITECTURE.md).
- `example/`: Expo SDK 57 development-build app with a checkout, both pay
  buttons and a simulated server. It also runs the iOS unit tests.
- `docs/`: setup, guides, provider cookbooks and the API reference.
- `.ai/specs/`: design specs for the module, the checkout flow, the Expo plugin
  and the quality gates.

Bun workspaces: one `bun install` at the root installs the library, the
example and the dev tooling.

## Setup

```sh
bun install
```

Toolchain: Node 22.13+ (Expo SDK 57), Bun 1.3, Xcode with CocoaPods, JDK 17
and the Android SDK. `bun install` also installs the Husky `commit-msg` hook.

## Everyday commands

```sh
bun run lint                            # library and example, fails on warnings; Prettier formatting included
bun run typecheck
bun run test                            # Jest, single run
cd package && bun run specs             # regenerate Nitro bindings after editing *.nitro.ts
cd package && bun run check:docs        # compile every TypeScript snippet in the docs, check every relative link
cd package && bun run check:pack        # build lib/ and check what npm pack would publish
```

A single test file:

```sh
cd package && bun run test -- src/hooks/__tests__/usePaymentCheckout.integration.test.ts
```

Android JVM unit tests (request building, mapping, the sheet's authorization
and updates), with JDK 17:

```sh
cd example && npx expo prebuild --platform android
cd android && ./gradlew :gmisoftware_react-native-pay:testDebugUnitTest
```

iOS unit tests (PassKit mapping, request builders, the sheet session). They
live in `package/ios/Tests`, and the example links them through
`expo-build-properties` in `app.json`:

```sh
cd example && npx expo prebuild --platform ios
cd ios && xcodebuild test -workspace example.xcworkspace -scheme NitroPay-Unit-Tests \
  -destination 'platform=iOS Simulator,name=<iPhone>'   # a name from `xcrun simctl list devices available`
```

## Running the example

```sh
cd example && npx expo prebuild
npx expo run:ios                        # or run:android
```

The Apple Pay sheet opens on the iOS Simulator, but its token can't be
charged; Google Pay needs a device or an emulator with Google Play services.
To run a payment end to end, see [Testing payments](docs/guides/testing.md).
The example's [README](example/README.md) lists what the checkout screen
shows.

## Change guidelines

- Keep pull requests small and scoped to one objective. Avoid drive-by
  refactors and formatting-only changes.
- After editing a `*.nitro.ts` spec, run `cd package && bun run specs` and
  commit `package/nitrogen/` with it. CI fails when the generated code is out
  of date.
- For public API changes, update the types' JSDoc, the page in `docs/api/`,
  the feature's guide in `docs/guides/` and `CHANGELOG.md`. A new page goes in
  the README's Documentation table.
- Docs snippets must compile: include their imports. Mark one that can't
  compile on its own (type listings, fragments, server code) with `no-check`
  after the language (` ```ts no-check `). Snippets that render
  `ApplePayButton` or `GooglePayButton` can't be `no-check`.
- Validate both iOS and Android for native changes.
- Significant changes to the module, the checkout flow or the Expo plugin
  update the matching spec in `.ai/specs/`, with a dated changelog entry.

## Commit messages

This project uses [Conventional Commits](https://www.conventionalcommits.org/).
Commit messages are validated locally by a Husky hook (installed by
`bun install`) and on pull requests in CI.

```text
<type>[optional scope]: <description>
```

Common types: `feat`, `fix`, `perf`, `docs`, `refactor`, `test`, `build`,
`ci`, `chore`. Scopes in use: `ios`, `android`, `example`. Mark a breaking
change with `!`.

```text
feat(android): Google Pay gateway parameters
fix: free the auth token once payment settles
feat!: startPayment never returns null
```

## Pull requests

CI runs on every pull request:

- **Commit messages**: commitlint on the pull request's commits
- **Lint, Typecheck and Tests**: lint, typecheck, the docs check, Jest and the
  Nitro bindings check
- **Package contents**: `npm pack`, then the tarball installed into an app
- **Android** and **iOS**: the example's native build and the library's unit
  tests

The pull request template asks for a summary, a test plan and the risk. Say
what you ran, on which platform and device, and in which environment (Apple
Pay sandbox, Google Pay `TEST`, the Simulator).

## Releasing

Maintainers cut releases from CI, see [RELEASING.md](RELEASING.md).

## Code of conduct

This project follows the [Contributor Covenant](CODE_OF_CONDUCT.md). By taking
part you are expected to uphold it.

## Security

Do not report vulnerabilities through issues or pull requests. See
[SECURITY.md](SECURITY.md) for the private reporting channel.
