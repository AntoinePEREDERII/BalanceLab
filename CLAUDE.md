# BalanceLab — guide for Claude Code threads

BalanceLab is an open-source desktop app (Windows, macOS, Linux) and web demo. It turns a Wii Balance Board into a low-cost balance and weight assessment tool for physiotherapists. Its modules are Measure, Health/Physio, Games, Controller and an experimental Lab.

- **Spec (source of truth):** `docs/superpowers/specs/2026-12-16-balancelab-design.md`
- **Launch plan:** `docs/superpowers/plans/2026-12-18-launch-kit.md`
- **Rules:** `.claude/rules/` (loaded automatically)
- **Thread prompts:** `docs/agents/thread-prompts.md`

## State of the repository

- **Scaffold phase (M0).** The pnpm and Cargo workspaces exist, with stubs for every package of the map below. The 2025 Java prototype is archived on branch `archive/prototype-2025`.
- No real board is available before the hardware day, **2027-01-06** (J+21). Everything is developed and tested against the simulator.

## Repository map (spec §6.2)

```
apps/desktop/          Tauri 2 shell (src-tauri/) embedding packages/ui
apps/web/              same UI as a static site: demo, Web Serial/WebHID, E2E target
packages/protocol/     pure codec: output/input reports, memory map, calibration
packages/device/       BoardSession state machine over a Transport -> Frames
packages/transport/    Transport contract + sim/replay/web-serial/webhid/tauri adapters
packages/link-protocol/ Link dongle serial framing (test vectors shared with firmware)
packages/simulator/    virtual board, virtual Link, body model, scenarios, faults
packages/signal/       resampling, filters, COP, weighing stability
packages/clinical/     versioned test protocols, metrics, quality flags
packages/storage/      data model, SQLite/IndexedDB repositories, exports
packages/games/        mini-games + COP input abstraction
packages/ui/           React app: screens, design system, charts, i18n (fr/en)
crates/                Rust: bl-native-serial, -hid, -bt, -input, -api
firmware/esp32-link/   ESP32 firmware (ESP-IDF), host-side tests, web flasher
hardware/              case (parametric CAD), later PCB (KiCad)
tools/                 GitHub setup scripts (tools/github), release and license checks, platform watch, board sync, blrec and trace tools
docs/                  spec, ADRs, protocol dossier, clinical methods, setup, test plans
```

## Commands

Toolchains (ADR-001, `docs/adr/0001-tech-stack.md`): Node.js 26 (Active LTS), pnpm 12 through corepack, Rust stable from `rust-toolchain.toml`. Node.js 26 no longer bundles corepack, so install it once.

```bash
npm install -g corepack && corepack enable    # once per machine
pnpm install --frozen-lockfile
pnpm lint                 # ESLint (type-checked) + Prettier check
pnpm typecheck            # tsc in every package; also checks the contract type tests
pnpm test                 # Vitest, every package and app
pnpm test:coverage        # v8 coverage; fails below 90 % lines on the core packages
pnpm format               # Prettier, write mode
pnpm build                # builds apps/web and apps/desktop (Vite)
pnpm e2e -- --trace off   # Playwright smoke test on the web build (builds and serves it)
pnpm --filter @balancelab/web dev        # web shell on http://localhost:5173
pnpm --filter @balancelab/desktop tauri dev   # desktop app (Linux needs the Tauri system libraries)
# The Tauri crate embeds apps/desktop/dist: run `pnpm build` once before the cargo commands.
cargo fmt --all --check && cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
python3 tools/github/sync.py labels --repo AntoinePEREDERII/BalanceLab --dry-run
```

One package only: `pnpm --filter @balancelab/protocol typecheck`, `pnpm vitest run --project @balancelab/protocol`.

Outside CI, Playwright reuses a server already listening on port 4173: stop any old `pnpm preview` first, or the tests run against a stale build.

pnpm enforces a minimum release age on new package versions. When an install adds `minimumReleaseAgeExclude` entries to `pnpm-workspace.yaml`, do not commit them: pin an older version, or wait until the release is old enough. An exclusion needs a recorded decision (ADR or PR text).

In a cloud session, Playwright cannot download its browser: point it at the preinstalled Chromium with `BL_CHROMIUM_PATH=/opt/pw-browsers/chromium-<n>/chrome-linux64/chrome pnpm e2e -- --trace off`.

CI (`.github/workflows/ci.yml`) runs the same commands. Its check names are listed in `docs/setup/required-checks.md`.

## Architecture invariants

1. **Every connection path carries the same raw board reports:** Link dongle, Bluetooth direct, simulator and replay. Layers above the transport (driver, signal, features, UI) never know which path is used.
2. **Logic lives in TypeScript.** Rust is a thin layer for OS access only: serial, HID, Bluetooth pairing, synthetic input, local WebSocket API.
3. **Contracts change only through an ADR in `docs/adr/`:** the `Transport` interface (spec §6.3), the `Frame` model (§6.4), the Link serial protocol (§7.2) and the `.blrec` format (§6.8).
4. **Coordinates:**
   - the origin is the board centre;
   - +x points to the user's right;
   - +y points to the board front (power-button side);
   - formulas as in spec §6.4.
5. **No result without a quality flag** (`complete`, `interrupted`, `noisy`, `low-battery`, `clipped`, `overload`).

## Workflow

1. `/next-issue [area]` claims the next `agent-ready` + `status:ready` issue and creates the branch.
2. Read the issue, the spec sections it cites, and the PRT facts in `docs/protocol/`.
3. Work test-first (`.claude/rules/testing.md`), in small commits.
4. `/ship` runs the checks, opens the PR into `dev` and watches CI.
5. The Reviewer thread runs `/review-pr`. When its checklist passes, it adds `review:approved`.
6. With CI green and `review:approved`, the author thread squash-merges into `dev`.

The owner alone merges `dev` into `main` (release PR).

## GitHub from a cloud session

Only the **REST API through `gh api`** works. GraphQL and the porcelain commands (`gh pr …`, `gh issue …`) are refused. The session proxy also refuses repository settings, Actions settings, secrets, Pages and environments: those are owner actions (`docs/setup/github-checklist.md`). Use `per_page=100&page=N` rather than `--paginate`.

```bash
R=repos/AntoinePEREDERII/BalanceLab

# Issues an agent may take in one area (labels are AND-ed)
gh api "$R/issues?state=open&labels=agent-ready,status:ready,area:protocol&per_page=100" \
  --jq '.[] | select(.pull_request | not) | "#\(.number) \(.title)"'

# Read an issue and its comments
gh api "$R/issues/42" --jq '.title, .body'
gh api "$R/issues/42/comments?per_page=100" --jq '.[] | "\(.user.login): \(.body)"'

# Claim an issue: swap the status label, then comment
gh api -X DELETE "$R/issues/42/labels/status%3Aready"
gh api -X POST "$R/issues/42/labels" -f 'labels[]=status:in-progress'
gh api -X POST "$R/issues/42/comments" -f body='Claimed by thread T2. Branch: feat/42-calibration-codec.'

# Open a pull request into dev, then label it (labels go through the issues API)
gh api -X POST "$R/pulls" -f base=dev -f head=feat/42-calibration-codec \
  -f title='feat(protocol): parse the calibration block' -F body=@pr-body.md   # file written in your scratch dir
gh api -X POST "$R/issues/57/labels" -f 'labels[]=type:feat' -f 'labels[]=area:protocol'

# Check runs on the PR head
SHA=$(gh api "$R/pulls/57" --jq .head.sha)
gh api "$R/commits/$SHA/check-runs?per_page=100" \
  --jq '.check_runs[] | "\(.name): \(.status) \(.conclusion)"'

# Squash-merge, only when the option-A conditions hold (.claude/rules/git-workflow.md)
gh api -X PUT "$R/pulls/57/merge" -f merge_method=squash \
  -f commit_title='feat(protocol): parse the calibration block (#57)'

# GraphQL-only features exposed by the session proxy
gh api "$R/pulls/57/ccr/review_threads"
gh api -X PUT "$R/pulls/57/ccr/auto_merge" -f merge_method=squash   # needs rulesets
```

The cloud proxy appends a "Generated by Claude Code" footer to texts written through it: issue bodies, comments, milestone descriptions. Ignore that footer when comparing texts.

## Issue conventions

- `agent-ready` means the issue is fully specified, so a thread may take it. `status:ready` means nothing blocks it.
- Dependencies are written on one line of the issue body:

  `**Blocked by:** #12, #13`

  When every listed issue is closed, `/next-issue` or `/groom` replaces `status:blocked` with `status:ready`.
- Labels are the source of truth. The Projects board only mirrors them.
- Owner-only work carries `needs-human` and never `agent-ready`. Work that needs the real board carries `needs-hardware`. Code for it can still be written against the simulator; the final validation waits for J+21.

## Definition of Done (every PR, spec §16.6)

- [ ] Linked issue; acceptance criteria met.
- [ ] Tests written first or alongside; all CI checks green; coverage threshold kept.
- [ ] Docs updated:
  - protocol facts cited with PRT IDs;
  - an ADR for contract changes;
  - user docs for UI changes.
- [ ] Screenshots for UI changes; recording or scenario for device changes.
- [ ] No GPL code copied; no Nintendo assets; no medical claims.
- [ ] Conventional Commit title; small, focused diff.

## Hardware reality

- **Board details:**
  - The board behaves as a Wii Remote with a permanently attached extension (PRT-01).
  - It talks over Bluetooth Classic (HID over L2CAP).
  - The facts and their confidence levels live in `docs/protocol/` (spec §8.3 until the dossier exists).
- **Facts versus memory:**
  - Never trust memory or another project's code over the dossier.
  - A fact marked `verify` or `research` must stay configurable in code and get a check in the J+21 test plan.
- **ESP32:** the BalanceLab Link needs an **original ESP32** (WROOM-32, WROVER, D0WD), because the board uses Bluetooth Classic. ESP32-S2/S3/C3/C6/H2 and ESP8266 cannot be used.
- **Hardware day:** the owner tests on Windows 11 and on an Apple Silicon Mac (M2 Pro). A thread can join through Remote Control (`docs/agents/thread-prompts.md`, "Hardware day").

## Pitfalls

- **Byte layout:**
  - Sensor values and calibration points are **big-endian** u16.
  - The sensor order is **TR, BR, TL, BL** everywhere: reports, calibration, `Quad<T>`.
- **Calibration:**
  - Weight is a piecewise-linear interpolation between the 0, 17 and 34 kg points (PRT-06). It is not one linear scale.
  - Values below the 0 kg point are kept negative in our maths and flagged when extreme. The Linux driver clamps them; we do not.
- **Timing:** sampling is irregular (PRT-15). Never assume 100 Hz before resampling, and never interpolate across gaps over 50 ms.
- **Cloud sessions:**
  - `.claude/settings.json` permissions and `env` are **not applied** in cloud threads. Rules live in this file, in `.claude/rules/` and in the Project instructions.
  - `gh pr`, `gh issue` and GraphQL calls fail by design; use `gh api` REST.
- **Repository content:**
  - Never put model identifiers, the owner's personal data, or secrets in commits, code, fixtures, logs or PR texts.
  - Recordings committed as fixtures must be synthetic, or consented, pseudonymous golden traces.

## Glossary

| Term | Meaning |
|---|---|
| WBB | Wii Balance Board |
| Link | BalanceLab Link, the ESP32 dongle bridging Bluetooth Classic to USB serial |
| J+21 | The real-hardware test day, 2027-01-06 |
| PRT-xx | A protocol fact in the dossier, with sources and a confidence level |
| COP | Centre of pressure, in millimetres, origin at the board centre |
| `.blrec` | Recording format: JSON Lines of raw reports with a header (spec §6.8) |
| Golden trace | A real recording committed as a test fixture and replayed in CI |
| ADR | Architecture decision record, in `docs/adr/` |
| Option A | The autonomy and merge policy of spec §16.5 |
