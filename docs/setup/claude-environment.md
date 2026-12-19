# Claude cloud environment "BalanceLab"

Every thread of the BalanceLab Project runs in this environment (spec §16.3). It decides which network hosts a thread can reach and what is installed when a thread starts.

## Settings

| Setting | Value |
|---|---|
| Name | `BalanceLab` |
| Scope | Personal (the owner's) |
| Network access | **Limited**, with **Allow package managers** ticked, plus the 20 hosts below |
| Environment variables | none (never put secrets in variables) |
| Setup script | the script below, approved on 2026-12-18 |

*Allow package managers* covers:
- GitHub (`github.com`, `api.github.com`, `raw.githubusercontent.com`, `objects.githubusercontent.com`);
- npm, crates.io, PyPI and the Ubuntu apt mirrors;
- the container registries.

Git and `gh` go through the session's GitHub proxy whatever the network setting.

## Allowed hosts (20, the maximum)

| Host | Why threads need it |
|---|---|
| `wiibrew.org`, `www.wiibrew.org` | WiiBrew wiki: Wii Remote and Balance Board protocol pages (facts, citations) |
| `elixir.bootlin.com` | Linux source browser: the `hid-wiimote` driver (read only, clean-room) |
| `git.kernel.org` | Linux kernel git: driver sources and the sysfs ABI doc |
| `lore.kernel.org` | Kernel mailing-list archives: driver patches and their discussion |
| `pmc.ncbi.nlm.nih.gov`, `www.ncbi.nlm.nih.gov` | Research papers: board accuracy, posturography metrics |
| `physionet.org` | Public physiological datasets (licenses checked before use) |
| `zenodo.org` | Research datasets and supplementary material |
| `docs.espressif.com` | ESP-IDF and ESP32 Bluetooth Classic documentation |
| `dl.espressif.com` | ESP-IDF toolchain downloads |
| `components.espressif.com` | ESP component registry |
| `bluepad32.readthedocs.io` | Bluepad32 documentation (firmware stack candidate) |
| `v2.tauri.app` | Tauri 2 documentation |
| `docs.rs` | Rust crate documentation |
| `developer.apple.com` | IOBluetooth, entitlements, notarization, Rosetta notices |
| `learn.microsoft.com` | Win32 Bluetooth and HID documentation |
| `endoflife.date` | Platform end-of-life data (platform watch) |
| `code.claude.com` | Claude Code documentation |
| `dolphin-emu.org` | Dolphin emulator docs on real Wii Remote I/O (read only) |

List to paste into the environment form:

```
wiibrew.org
www.wiibrew.org
elixir.bootlin.com
git.kernel.org
lore.kernel.org
pmc.ncbi.nlm.nih.gov
www.ncbi.nlm.nih.gov
physionet.org
zenodo.org
docs.espressif.com
dl.espressif.com
components.espressif.com
bluepad32.readthedocs.io
v2.tauri.app
docs.rs
developer.apple.com
learn.microsoft.com
endoflife.date
code.claude.com
dolphin-emu.org
```

The list is full. When a thread needs a new host, it proposes a swap with the environment tools, and the owner approves the card. It names the host it needs, the host it drops, and the evidence: the refused request or the manifest that needs it.

## Setup script

**Status:** proposed by thread T1 and approved by the owner on 2026-12-18 (issue #4). It runs as root when a thread's container is built fresh, from the folder that holds the repository checkouts. A resumed container does not run it again.

What it does:
1. installs the Tauri 2 system libraries for Linux, plus Xvfb to start the desktop app without a screen;
2. installs the latest Node.js 26 from nodejs.org into `/opt` and links `node`, `npm` and `npx` into `~/.local/bin`, which comes before the image's older Node.js on `PATH` (ADR-001);
3. installs corepack (Node.js 26 no longer bundles it) and enables pnpm in `~/.local/bin`;
4. runs `pnpm install --frozen-lockfile` in `BalanceLab/`, when the checkout has the scaffold.

```bash
#!/usr/bin/env bash
# BalanceLab cloud environment setup script (issue #4, spec §16.3).
# Runs as root, from the folder that holds the repository checkouts.
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive

# 1. Tauri 2 system libraries for Linux, plus Xvfb to start the desktop app headless.
apt-get update -y
apt-get install -y --no-install-recommends \
  libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev libayatana-appindicator3-dev \
  libssl-dev patchelf libudev-dev libusb-1.0-0-dev pkg-config xvfb

# 2. Node.js 26 (ADR-001). The image ships an older Node.js, so install the
#    latest 26.x from nodejs.org and put it first on PATH (~/.local/bin comes
#    before the image's Node.js).
NODE_MAJOR=26
BIN="$HOME/.local/bin"
mkdir -p "$BIN"
if ! "$BIN/node" --version 2>/dev/null | grep -q "^v${NODE_MAJOR}\."; then
  version=$(curl -fsSL https://nodejs.org/dist/index.json \
    | python3 -c "import json,sys; print(next(r['version'] for r in json.load(sys.stdin) if r['version'].startswith('v${NODE_MAJOR}.')))")
  curl -fsSL "https://nodejs.org/dist/${version}/node-${version}-linux-x64.tar.xz" | tar -xJ -C /opt
  ln -sfn "/opt/node-${version}-linux-x64" /opt/node${NODE_MAJOR}
fi
for tool in node npm npx; do ln -sf "/opt/node${NODE_MAJOR}/bin/${tool}" "$BIN/${tool}"; done
export PATH="$BIN:$PATH"

# 3. pnpm through corepack. Node.js 26 no longer bundles corepack.
npm install -g corepack@latest
ln -sf "/opt/node${NODE_MAJOR}/bin/corepack" "$BIN/corepack"
corepack enable --install-directory "$BIN"
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0

# 4. Dependencies of the checkout, when it has the scaffold.
if [ -f BalanceLab/package.json ]; then
  (cd BalanceLab && pnpm install --frozen-lockfile)
fi
```

**How it was tested:** on 2026-12-18 the whole script ran on a fresh clone of the scaffold branch, from its parent folder, and exited 0 in about 10 s (the apt packages were already present in that container). Afterwards, a shell with the default `PATH` found Node.js 26.15.1 and pnpm 12.30.1 in `~/.local/bin`, and `pnpm test` passed (30 tests) with no manual install. The first thread started after the approval confirms it in a really fresh container; issue #4 records the result.

The ESP-IDF toolchain is large, and only firmware threads need it. So it is **not** in the setup script: firmware threads install it on demand with `tools/firmware/setup-idf.sh` (created by T3).

**Playwright in cloud sessions:** the script does not download Playwright's browser. Use the image's Chromium: `BL_CHROMIUM_PATH=/opt/pw-browsers/chromium-<n>/chrome-linux64/chrome pnpm e2e -- --trace off`.

## How it was created

- **Creator:** the launch-kit session created it on 2026-12-18 with the environment tools, after the owner approved the card. It is saved for the repository `AntoinePEREDERII/BalanceLab`. If it is ever missing, create it by hand with the values above (claude.ai/code → environment menu → *Add environment*).
- **Where to check or edit it:** claude.ai/code → environment menu → **BalanceLab** → settings.
- **Who uses it:** the Project uses it through *Project settings* → *Environment*.
