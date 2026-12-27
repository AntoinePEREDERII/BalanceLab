# Required status checks

The owner adds these check names to the rulesets of `docs/setup/github-checklist.md` (Settings → Rules → Rulesets → *Require status checks to pass* → *Add checks*). GitHub matches them by exact name. A check appears in the picker only after it has run once, so add them after the first CI run on a pull request.

| Check name | Workflow | What it runs | `protect-main` | `protect-dev` |
|---|---|---|---|---|
| `typescript` | `.github/workflows/ci.yml` | ESLint + Prettier, `tsc` in every package, Vitest with the 90 % coverage threshold on the core packages, the platform-watch tests, `pnpm build` | required | required |
| `e2e` | `.github/workflows/ci.yml` | Playwright smoke test on the web build (Chromium, Linux) | required | required |
| `rust (ubuntu-latest)` | `.github/workflows/ci.yml` | builds the desktop frontend, then `cargo fmt --check`, `clippy -D warnings`, `cargo test` on the whole workspace, the Tauri app included, on Linux | required | required |
| `rust (windows-latest)` | `.github/workflows/ci.yml` | the same on Windows | required | required |
| `rust (macos-latest)` | `.github/workflows/ci.yml` | the same on macOS (Apple Silicon) | required | required |
| `firmware` | `.github/workflows/ci.yml` | host tests of the Link protocol codec and session (sanitizers, shared vectors), then the ESP-IDF build of `firmware/esp32-link`; uploads the `.bin` | required | required |
| `installers / all installers` | `.github/workflows/release.yml` | builds the installers on Windows x64 and ARM64, macOS and Linux, runs the macOS architecture guard, then checks the list of files | required | — |
| `review-gate` | `.github/workflows/review-gate.yml` | the `review:approved` label (spec §16.5) | — | required |

The `pages build` and `pages deploy` jobs of `.github/workflows/pages.yml` run only after a push to `dev` or `main`, never on a pull request. The `platform watch` job of `.github/workflows/platform-watch.yml` runs once a month. The `project sync` job of `.github/workflows/project-sync.yml` only updates the Projects board, and a newer run cancels it. Do not add them to a ruleset.

## Rules for these names

- A job is renamed only together with this file, and the owner updates the rulesets in the same change. Otherwise a ruleset waits forever for a check that no longer runs.
- New required checks are added here by the PR that introduces them, with a note to the owner in the PR description. Issue #3 added `e2e`; issue #13 added `firmware`; issue #26 added `installers / all installers`.
- When the `GitHub Actions` integration is offered as the source of a check, choose it, so that no other app can satisfy the check.
