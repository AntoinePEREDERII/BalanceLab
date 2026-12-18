# Claude cloud environment "BalanceLab"

Every thread of the BalanceLab Project runs in this environment (spec §16.3). It decides which network hosts a thread can reach and what is installed when a thread starts.

## Settings

| Setting | Value |
|---|---|
| Name | `BalanceLab` |
| Scope | Personal (the owner's) |
| Network access | **Limited**, with **Allow package managers** ticked, plus the 20 hosts below |
| Environment variables | none (never put secrets in variables) |
| Setup script | empty at creation; T1 proposes one after testing it (draft below) |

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

**At creation:** empty.

**Later:** after the scaffold exists, thread T1 runs the script in a fresh session. When every step works, T1 proposes it with the environment tools; the owner approves the card. The script runs as root when a thread's container is built. It starts in the folder that holds the repository checkouts.

Draft (spec §16.3):

```bash
#!/usr/bin/env bash
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y --no-install-recommends \
  libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev libayatana-appindicator3-dev \
  libssl-dev patchelf libudev-dev libusb-1.0-0-dev pkg-config
corepack enable
if [ -d BalanceLab ]; then (cd BalanceLab && pnpm install --frozen-lockfile); fi
```

The ESP-IDF toolchain is large, and only firmware threads need it. So it is **not** in the setup script: firmware threads install it on demand with `tools/firmware/setup-idf.sh` (created by T3).

## How it was created

- **Creator:** the launch-kit session created it on 2026-12-18 with the environment tools, after the owner approved the card. It is saved for the repository `AntoinePEREDERII/BalanceLab`. If it is ever missing, create it by hand with the values above (claude.ai/code → environment menu → *Add environment*).
- **Where to check or edit it:** claude.ai/code → environment menu → **BalanceLab** → settings.
- **Who uses it:** the Project uses it through *Project settings* → *Environment*.
