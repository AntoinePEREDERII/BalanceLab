# ADR-001: Tech stack, workspace layout and app identifier

- **Status:** accepted when merged
- **Date:** 2026-12-18
- **Issue:** #1
- **Spec:** §6.2 (layout and default choices), §6.3 (Transport), §6.4 (Frame), §6.5 (native layer), §12 (testing)

## Context

Spec §6.2 lists default technical choices and asks the Foundations thread to confirm or amend them. The bootstrap also has to settle points the spec leaves open: the exact toolchain versions, how the internal packages are built, the type of `TransportInfo`, and the app identifier.

## Decision

### 1. Toolchains

| Tool | Choice | Why |
|---|---|---|
| Node.js | **26** (Active LTS since 2026-10-28, end of life 2029-04-30, read on endoflife.date on 2026-12-18). `engines.node >= 26`, `.nvmrc` = `26`. | Current Active LTS, as the T1 prompt asks. |
| pnpm | **12.30.1**, pinned in `packageManager` and installed through corepack | Latest release on the day. |
| corepack | Installed with `npm install -g corepack`, then `corepack enable` | Node.js stopped bundling corepack in version 25, so Node 26 needs this extra step. |
| TypeScript | **6.0** (`typescript@6.0.3`), not 7 | `typescript-eslint` 8.76 supports TypeScript `>=4.8.4 <6.1.0`. We move to TypeScript 7 when `typescript-eslint` supports it; Dependabot ignores TypeScript `>=6.1` until then. |
| Rust | **stable** through `rust-toolchain.toml` (rustfmt, clippy), edition 2024, resolver 3, `rust-version = 1.97` | Spec §6.2. |

### 2. Workspace layout

- One pnpm workspace (`apps/*`, `packages/*`) and one Cargo workspace (`crates/*`; `apps/desktop/src-tauri` joins it with issue #3).
- npm scope **`@balancelab/`**: `@balancelab/protocol`, `@balancelab/device`, and so on.
- **Internal packages ship TypeScript source.** Each package exports `./src/index.ts`; there is no per-package build step. Vite (apps) and Vitest (tests) compile the source directly, and `pnpm typecheck` runs `tsc` in every package. The root `build` script runs the `build` script of the packages that have one, which today is none; the apps add theirs with #3.
- One strict base config, `tsconfig.base.json`: `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax`, with the ES2023 and DOM libraries (the packages run in browsers and in the Tauri webview).

### 3. Quality tools

- **ESLint 10** flat config with `typescript-eslint` `strictTypeChecked`, then `eslint-config-prettier`. **Prettier 3** formats code; Markdown stays hand-formatted.
- **Vitest 5** with one project per package and app, and **v8 coverage**. A **90 % line threshold** applies per core package: `protocol`, `device`, `signal`, `clinical`, `link-protocol` (spec §12). A run below it fails, which was checked when the threshold was added.
- **fast-check** is installed at the root for the property tests of spec §12.
- **Rust lints**, workspace-wide: clippy `all` and `pedantic` as warnings (errors in CI with `-D warnings`); `unwrap_used`, `expect_used` and `panic` denied outside tests; `unsafe_code` denied. A crate that needs FFI (for example `objc2` in `bl-native-bt`) allows `unsafe` in the one module that needs it, with a `// SAFETY:` comment on every block.

### 4. Contracts

- `packages/transport` exports `TransportKind`, `RawReport`, `TransportState` and `Transport` exactly as spec §6.3 writes them.
- `packages/device` exports `Frame` and `Quad<T>` exactly as spec §6.4 writes them. `Quad` is exported because every layer needs it; its definition is unchanged.
- **`TransportInfo`**: spec §6.3 uses it without defining it ("adapter, OS, firmware version, board address…"). This ADR fixes its shape:

  ```ts
  export interface TransportInfo {
    adapter: string;          // for example "BalanceLab Link" or "Simulator"
    os?: string;
    firmwareVersion?: string; // Link firmware, on the link-* paths
    boardAddress?: string;
  }
  ```

- Type-level tests (`contract.test.ts`, `frame.test.ts`) hold a reference copy of the spec types and fail `pnpm typecheck` when an exported type drifts. Changing a contract means changing the spec, the reference copy and the type in the same PR, with an ADR.

### 5. Default choices of spec §6.2

Confirmed without amendment: React + Vite, Tailwind CSS + shadcn/ui (Radix), Zustand, uPlot, i18next, Vitest + fast-check, Playwright, ESLint + Prettier, Tauri 2, `pdf-lib`. The thread that introduces each library picks its current version and checks that its license is in the allowed list of `.claude/rules/clean-room.md`.

### 6. App identifier and names

- **Tauri identifier:** `io.github.antoineperederii.balancelab`. It follows reverse DNS on the project's GitHub Pages domain, which the project controls, and contains no "Wii".
- **Product name:** `BalanceLab`. **Executable and package name:** `balancelab`.
- The identifier must not change after the first release, because macOS and Windows tie settings and app data to it.

## Consequences

- Every contributor needs Node.js 26 and runs `npm install -g corepack && corepack enable` once.
- Packages can be imported from source with no build step, which keeps the inner loop fast. If a package is ever published to npm, it gets its own build then.
- TypeScript 7 (the native compiler) waits for `typescript-eslint`. A follow-up issue tracks it.
- Any later change to these choices needs a new ADR that supersedes the relevant section.
