## Summary

<!-- What the change does, and why, in 2–5 bullets. Link the issue it closes: "Closes #123". -->

## Test plan

<!--
Say what you actually ran, and the result — "builds" is not verification.
For native changes, name the platform, OS version and device, and whether the
payment ran in the Apple Pay sandbox, Google Pay TEST or on the Simulator.
-->

## Risk

- **Platforms:** <!-- iOS / Android / both / JS only -->
- **Compatibility:** <!-- breaking change, migration, or behavior that changes without a type change -->

## Checklist

- [ ] `cd package && bun run lint`, `bun run typecheck` and `bun run test:ci` pass
- [ ] New behavior is covered by a test (Jest, Kotlin JVM or XCTest)
- [ ] Nitro specs changed? `cd package && bun run specs` was re-run and `package/nitrogen/` is committed with it
- [ ] Public API or setup changed? `README.md`, the page in `docs/` and `CHANGELOG.md` are updated, and `cd package && bun run check:docs` passes
- [ ] Native change? Validated on both iOS and Android
- [ ] Commits follow [Conventional Commits](https://www.conventionalcommits.org/)
- [ ] Behavior changed without a type change? Say so explicitly above — it breaks consumers whose code still compiles
