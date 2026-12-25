# Releasing BalanceLab

Two workflows do the work (spec §14.1 and §15.3):

| Workflow | When | What |
|---|---|---|
| `installers` | called by `release`; pull requests into `dev` that change the packaging; by hand | builds the six installers and the Link firmware, and checks them; publishes nothing |
| `release` | pull requests into `main` | `installers` only: the build-only run that `/release-check` reads |
| `release` | pushes to `main` | release-please; when a draft release is created, builds the installers from its tag, attaches them, then publishes it |

**The installers:** Windows x64 `.exe` and `.msi`, Windows ARM64 `.exe`, macOS universal `.dmg`, Linux `.AppImage` and `.deb`, plus the list of the libraries inside the `.AppImage`. **The Link firmware:** `balancelab-link-esp32.bin` and `info.json`. `SHA256SUMS.txt` covers all of them. The `windows-11-arm` runner is free for public repositories only: in a private copy, that build may never start. To try a build without a release, download the `installers` artifact at the bottom of a workflow run page.

## Third-party notices

`node tools/licenses/notices.mjs --write` regenerates `THIRD_PARTY_NOTICES.md`. Run it in the release branch, so that the committed file matches the release. Each installer carries a copy generated during its own build. CI runs the same script without `--write` on every pull request, and fails on a license outside the policy (`docs/adr/0006-third-party-licenses.md`).

`tools/licenses/appimage.mjs` lists the system libraries inside the `.AppImage`. When it refuses a library under the GPL, read the copyright file of its package. If the library itself has another license, add it to `REVIEWED` in `tools/licenses/debian.mjs`; otherwise the owner decides (ADR-006).

## Architecture guard (macOS)

`tools/release/check-macos-archs.sh` runs on the app inside the `.dmg`. It fails if one Mach-O binary lacks an `arm64` or an `x86_64` slice. Each macOS build also runs it on two deliberately single-architecture copies, and fails if the guard accepts them.

## Making a release

1. **A thread prepares the pull request into `main`.** `main` receives squash merges only, so Git does not see that it already contains the earlier releases. The release branch therefore records `main` as merged and keeps the content of `dev`:
   ```bash
   git fetch origin dev main
   git switch -c chore/<issue>-release origin/dev
   git merge -s ours origin/main -m "chore(release): record main as merged"
   ```
   `-s ours` discards what only `main` has. It is safe only after step 4 of the previous release brought the version files back to `dev`. For the first release, `dev` already descends from `main`: Git answers "Already up to date", and that is fine.
2. **The body of that pull request lists the changes.** The squash leaves one commit on `main`, so release-please reads the changelog entries from this block:
   ```
   BEGIN_COMMIT_OVERRIDE
   feat(ui): add the design system and app shell (#62)
   fix(ci): untrack the generated files committed by #52 (#60)
   END_COMMIT_OVERRIDE
   Released from dev at <sha>
   ```
   Fill it with `git log --reverse --format=%s <previous sha>..origin/dev`, where the previous sha is on the last line of the previous release's pull request. For the first release, use `git log --reverse --format=%s origin/main..origin/dev`.
3. **The owner merges twice.**
   1. Merge the pull request from step 1. release-please then opens `chore(main): release x.y.z`, with the version and `CHANGELOG.md`.
   2. Close and reopen that second pull request, so that its checks run: GitHub starts no workflow for a pull request opened with the built-in token. Then merge it.

   The tag, the installers and the notes follow without another action. The release stays a draft, which only maintainers see, until every file is attached.
4. **A thread copies the version files back to `dev`** in a normal pull request: `CHANGELOG.md`, `.release-please-manifest.json`, `Cargo.toml`, `Cargo.lock` and `apps/desktop/src-tauri/tauri.conf.json`.

If a build fails, the release stays a draft. Use **Re-run failed jobs** on the `release` run: it is published when the builds pass.

**Versions.** The first release is 0.1.0. Before 1.0, a breaking change raises the minor version. The `.msi` format refuses versions with a text suffix such as `0.1.0-rc.1`: use the `installers` artifact for test builds instead.

## Signing slots

No secret exists today. Windows builds are unsigned, and macOS builds are signed ad hoc, which Apple Silicon requires. The owner adds secrets in **Settings → Secrets and variables → Actions → New repository secret**. Pull requests never receive them.

| Secrets | Effect | Where they come from |
|---|---|---|
| `APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY` | macOS signature. The certificate is the `.p12` file in base64. | Apple Developer Program, *Developer ID Application* certificate |
| `APPLE_ID`, `APPLE_PASSWORD`, `APPLE_TEAM_ID` | macOS notarization. The password is an app-specific one. | the owner's Apple account |

Adding the Apple secrets is enough: the workflow already passes them to Tauri. Two later steps need a workflow change as well as secrets:
- **Windows:** SignPath Foundation (issue #41). Its signing step goes between `build` and `all installers`.
- **Updater key (P2):** `TAURI_SIGNING_PRIVATE_KEY` and its password, together with the updater itself.
