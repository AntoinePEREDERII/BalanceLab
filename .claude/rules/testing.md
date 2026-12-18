# Testing rules

## Test-first

- Write the failing test, watch it fail for the right reason, write the smallest code that passes it, then refactor.
- Bugs start with a test that reproduces them.
- Protocol behaviour is tested against the facts in `docs/protocol/` (PRT IDs in test names), never against another project's code.

## Tools per layer (spec §12)

| Layer | Tools | What |
|---|---|---|
| Pure logic: protocol, device, signal, clinical, link-protocol | Vitest + fast-check | Hand-computed cases plus property tests: decode∘encode = identity, COP inside the board, total = Σ sensors, calibration monotonic… |
| Simulator | Vitest | At least one conformance test per PRT fact; scenarios reproducible by seed |
| Driver + simulator | Vitest | Faults: disconnects, lost reports, jitter, bad calibration, low battery |
| Clinical metrics | Vitest | Reference values with documented tolerances; public datasets only if their license allows |
| UI end-to-end | Playwright on the web build with the simulator | Connect → weigh → test → export; screenshot baselines |
| Rust | `cargo test`, `clippy -D warnings`, `rustfmt --check` | Unit tests; serial transport against the virtual Link over a pty; on Windows, macOS and Linux |
| Firmware | ESP-IDF build + host-side unit tests | Framing codec against the shared test vectors |

## Thresholds and determinism

- **Coverage:** at least **90 % lines** on `packages/protocol`, `packages/device`, `packages/signal`, `packages/clinical` and `packages/link-protocol`. CI enforces it. Never lower a threshold to make a PR pass.
- **Determinism:**
  - Every random process takes a **seed**; time comes from a virtual clock.
  - A failing seed is printed, and reproducing it is one command.
  - Tests never sleep on real time.
- **Playwright:**
  - Always run it with `--trace off` (`pnpm e2e -- --trace off`). Turn traces on only to debug one failing test.
  - Screenshots meant for people (PR descriptions) use `deviceScaleFactor: 2`.

## Honesty

- **Never skip**, quarantine, `.only`, delete or weaken a test to get green, and never mark a failing test as expected-to-fail without an issue and the owner's agreement.
- A flaky test gets an issue (`type:test`) with its seed and logs. Fix the cause; do not retry until green.
- **Never fabricate data, results, measurements, sources or test outcomes.** Simulated data is labelled simulated. A claim about the real board needs a hardware recording or a cited source.
- Report failures as they are: paste the failing output in the PR or issue.
