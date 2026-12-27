# BalanceLab

**Open-source balance and weight assessment for physiotherapy, using a Wii Balance Board.**

**[Try the web demo](https://antoineperederii.github.io/BalanceLab/)** · [Français](README.fr.md) · [Roadmap](#roadmap) · [Contributing](CONTRIBUTING.md) · [Spec](docs/superpowers/specs/2026-12-16-balancelab-design.md)

> **Status: under construction.** The first release (v0.1.0, with installers for Windows, macOS and Linux) is planned for January 2027, right after the first real-hardware test session. Nothing is downloadable yet. The web demo follows the development branch: it starts on a simulated board, so you can try the Measure screen without any hardware.

> **BalanceLab is not a medical device. It is a support tool for assessment and rehabilitation and does not provide any diagnosis.**
>
> BalanceLab is not affiliated with, endorsed or sponsored by Nintendo. Wii and Wii Balance Board are trademarks of Nintendo.

## What it does

BalanceLab turns a Wii Balance Board — a cheap, widely available four-sensor force plate — into a tool that physiotherapists, clinicians, researchers and curious users can install in minutes.

| Module | What you get |
|---|---|
| **Measure** | Live weight, the four sensors, the centre of pressure on a board diagram, stable weighing with tare |
| **Health / Physio** | Patient profiles (pseudonyms), standardised balance tests (Romberg, weight distribution, more later), PDF reports and progress charts |
| **Games** | Small rehabilitation games driven by weight shifts |
| **Controller** | The board as an input device for other games and apps (keys, mouse, local API) |
| **Lab** | Experiments: ballistocardiography, two boards, direct sensor reading (hidden by default) |

Every result comes with a quality indicator. The app is honest about the board's accuracy (about ±9 N in force and ±4 mm for the centre of pressure, Bartlett et al. 2014) and its irregular sampling. All data stays on your computer: no account, no cloud, no telemetry.

## How it connects to the board

1. **BalanceLab Link (recommended).** A small USB dongle built from an **original ESP32** board (about 6 €; ESP32-S2/S3/C3/C6 and ESP8266 will not work). It works the same way on every computer. The firmware will be installable from the browser in one click.
2. **Bluetooth direct.** No extra hardware. Windows first, then Linux; macOS is under investigation.
3. **Simulator and replay.** Try everything without a board, in the desktop app or in the web demo.

## Platforms (planned for v0.1.0)

| Platform | Download |
|---|---|
| Windows 11 (x64 and ARM64) | `.exe` installer, `.msi` |
| macOS (Apple Silicon and Intel, one universal app) | `.dmg` |
| Linux (Ubuntu 22.04/24.04 and derivatives) | `.AppImage`, `.deb` |
| Any browser | Web demo with a simulated board (hardware access in Chrome/Edge) |

The first versions are not code-signed yet. The [install guide](docs/install.md) explains the one-time "open anyway" step on Windows and macOS. The [support policy](docs/support-policy.md) lists the supported versions.

## Roadmap

| Milestone | Target | Content |
|---|---|---|
| M0 Foundations | Dec 2026 | Monorepo, CI, app shells |
| M1 MVP for the hardware test | Jan 2027 | Connection (Link, Bluetooth), live measure, weighing, recorder, simulator, installers |
| M2 Hardware validation — **v0.1.0** | Jan 2027 | Real-board test day, recorded reference traces, first release |
| M3 Health/Physio — v0.2.0 | Feb 2027 | Profiles, Romberg test, weight distribution, PDF reports |
| M4 Games & Controller — v0.3.0 | Mar 2027 | Targets game, controller mode, Linux Bluetooth, 3D-printable case |
| M5 Advanced — v0.4+ | Q2 2027 | More tests and games, local API, auto-updates, Link PCB |

Progress is tracked in [issues](../../issues) and [milestones](../../milestones).

## How this project is built

BalanceLab is developed in the open, from a [written spec](docs/superpowers/specs/2026-12-16-balancelab-design.md), by autonomous **Claude Code** agent threads working through GitHub issues. The owner reviews their work and makes every release.
- **Repository rules** for humans and agents: [`CLAUDE.md`](CLAUDE.md) and [`.claude/rules/`](.claude/rules/).
- **Testing without the board:** a byte-accurate simulator built from a sourced protocol dossier (`docs/protocol/`, being written).
- **Clean-room:** facts come from public documentation and research. We never copy code from GPL projects.

## Contributing

Ideas, bug reports, hardware test reports and pull requests are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md) and our [Code of Conduct](CODE_OF_CONDUCT.md). For help, see [SUPPORT.md](SUPPORT.md); for security issues, [SECURITY.md](SECURITY.md).

## License

| Part | License |
|---|---|
| App and firmware code | [MIT](LICENSE) |
| Hardware designs (`hardware/`) | [CERN-OHL-P-2.0](LICENSES/CERN-OHL-P-2.0.txt) |
| Documentation and clinical protocols (`docs/`, `packages/clinical/protocols/`) | [CC BY 4.0](LICENSES/CC-BY-4.0.txt) |

Third-party packages keep their own licenses: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). To cite BalanceLab, use [CITATION.cff](CITATION.cff).

## Acknowledgements

- The WiiBrew community, for documenting the Wii Remote and Balance Board protocol.
- The Linux `hid-wiimote` driver authors.
- The researchers who measured the board's accuracy and defined the posturography metrics we use (see the spec's references).
