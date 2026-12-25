# Support policy

**Date:** 2026-12-24. **Next review:** 2027-03-24, then every quarter, and before each release (spec §14.3).

"Supported" means that we build for the system, that we fix the bugs specific to it, and that a release waits for them. Release dates and ends of support below were read on [endoflife.date](https://endoflife.date) on 2026-12-24.

## Desktop app

| System | Supported versions | Notes |
|---|---|---|
| **macOS** on Apple Silicon | the last 3 major versions: 15, 26 and 27 | The oldest one leaves the list when Apple releases a new major version. |
| **macOS** on Intel | 15 and 26, **best effort** | macOS 26 is the last version for Intel Macs. |
| **Windows** x64 and ARM64 | Windows 11, versions that Microsoft still updates | Windows 10 is not supported. |
| **Linux** x64 | Ubuntu 22.04 LTS and 24.04 LTS, and derivatives | See the next table for 26.04. |

**Intel Macs and Rosetta.** The macOS app is universal: it holds native code for Apple Silicon and for Intel, and it never needs Rosetta. Every release fails if one of the two is missing. Intel support lasts as long as our tests can run on Intel Macs. The last GitHub runner for them is expected until about autumn 2027; we decide again then.

## Coming changes

| Date | What | Effect |
|---|---|---|
| to decide at the next review | Ubuntu 26.04 LTS, released on 2026-04-23 | Not tested yet, so not supported yet. |
| 2027-04-17 | GitHub removes its Ubuntu 22.04 runner, which builds our Linux app | The Linux build moves before this date. Ubuntu 22.04 stays supported until June only if the new build still runs on it. |
| 2027-06-01 | Ubuntu 22.04 LTS leaves standard support | It leaves this policy. |
| 2027-10-12 | Windows 11 24H2 and 25H2 end for some editions | Update Windows 11 to a newer version. |
| autumn 2027 | next major macOS version | macOS 15 leaves this policy. |

A [monthly workflow](../.github/workflows/platform-watch.yml) reads endoflife.date and opens a `platform-watch` issue 6 months before an end of life that affects this page. The versions it watches are in `tools/platform-watch/watch.json`: change that file together with this page. ESP-IDF is not on endoflife.date, so check it at each review.

## Web demo

| Browser | Simulated board | BalanceLab Link (USB) |
|---|---|---|
| Chrome and Edge on a computer, current versions | supported | planned: Web Serial, [#15](https://github.com/AntoinePEREDERII/BalanceLab/issues/15) |
| Firefox and Safari, current versions | supported | not supported |
| Phones and tablets | the pages open, but they are not tested | not supported |

The simulated board is not connected to the screens yet ([#16](https://github.com/AntoinePEREDERII/BalanceLab/issues/16)).

## Hardware

- **Board:** compatible with the Wii Balance Board. The first tests with a real board are planned on 2027-01-06.
- **BalanceLab Link:** an **original ESP32** only (ESP32-WROOM-32, WROVER, or a chip marked ESP32-D0WD). ESP32-S2, S3, C3, C6, H2 and ESP8266 boards cannot work.

## BalanceLab versions

Only the latest release receives fixes. Before 1.0, install the newest version before you report a bug.

BalanceLab is not affiliated with, endorsed or sponsored by Nintendo. Wii and Wii Balance Board are trademarks of Nintendo.
