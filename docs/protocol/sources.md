# Protocol dossier — sources

Every fact in this dossier cites sources by the IDs below. All sources were read on **2026-12-18** by thread T2.
Code sources were read to understand behaviour only (`.claude/rules/clean-room.md`); nothing from them is copied into this repository.

| ID | Source | Version read | License | Use |
|---|---|---|---|---|
| S1 | WiiBrew, "Wii Balance Board" — https://wiibrew.org/wiki/Wii_Balance_Board | live page, 2026-12-18 | wiki content | facts, citations |
| S2 | WiiBrew, "Wiimote" — https://wiibrew.org/wiki/Wiimote (sections Bluetooth Pairing, SDP information, HID Interface, Status Reporting, Data Reporting, Memory and Registers, Buttons, Player LEDs, Rumble) | live page, 2026-12-18 | wiki content | facts, citations |
| S3 | WiiBrew, "Wiimote/Extension Controllers" — https://wiibrew.org/wiki/Wiimote/Extension_Controllers (sections Registers / Initialization, Identification) | live page, 2026-12-18 | wiki content | facts, citations |
| S4 | Linux kernel `drivers/hid/hid-wiimote-core.c`, `drivers/hid/hid-wiimote-modules.c` (balance-board module), `drivers/hid/hid-wiimote.h`, `drivers/hid/hid-ids.h` — https://git.kernel.org/pub/scm/linux/kernel/git/torvalds/linux.git | torvalds `master` at `93204efc` (v7.4-rc7) | GPL-2.0 | **read only**, facts |
| S5 | Linux kernel `Documentation/ABI/testing/sysfs-driver-hid-wiimote` (attribute `bboard_calib`) | same commit as S4 | GPL-2.0 | **read only**, facts |
| S6 | Bluepad32 `README.md` and `docs/supported_gamepads.md` — https://github.com/ricardoquesada/bluepad32 | `main` at `d49ff7a` | Apache-2.0 | facts |
| S7 | Bluepad32 `src/components/bluepad32/parser/uni_hid_parser_wii.c` | `main` at `d49ff7a` | Apache-2.0 | facts (its comments cite WiiBrew: **not independent of S1** for the battery and temperature bytes) |
| S8 | wiiuse `src/wiiboard.c` — https://github.com/wiiuse/wiiuse | `master` at `e769bd7` | GPL-3.0 | **read only**, facts |
| S9 | Bartlett H.L., Ting L.H., Bingham J.T. (2014). Accuracy of force and center of pressure measures of the Wii Balance Board. *Gait & Posture* 39(1):224–228. doi:10.1016/j.gaitpost.2013.07.010 — https://pmc.ncbi.nlm.nih.gov/articles/PMC3842432/ | author manuscript | publisher copyright | citations |
| S10 | Leach J.M., Mancini M., Peterka R.J., Hayes T.L., Horak F.B. (2014). Validating and calibrating the Nintendo Wii Balance Board to derive reliable center of pressure measures. *Sensors* 14(10):18244–18267. doi:10.3390/s141018244 — https://pmc.ncbi.nlm.nih.gov/articles/PMC4239899/ | open access | CC-BY | citations |
| S11 | Audiffren J., Contal E. (2016). Preprocessing the Nintendo Wii Board signal to derive more accurate descriptors of statokinesigrams. *Sensors* 16(8):1208. doi:10.3390/s16081208 — https://pmc.ncbi.nlm.nih.gov/articles/PMC5017374/ | open access | CC-BY | citations |

## Independence notes

- S1–S3 are one wiki, but the pages document observations by different contributors. They count as **one** source family.
- S4/S5 (Linux) were written against real hardware by a different author from WiiBrew. Where the kernel's behaviour agrees with WiiBrew, the two count as independent (rule in `.claude/rules/clean-room.md`).
- S6/S7 (Bluepad32) is an independent implementation, except where its own comments point to WiiBrew as the origin of a value (battery thresholds, temperature byte).
- S8 (wiiuse) is independent of the kernel; it is older and its board support is a community addition.
- S9–S11 are peer-reviewed measurements and are independent of the code sources.

## Sources not reachable from the cloud environment

Dolphin, WiimoteLib, WiiBalanceWalker, the BlueZ Wii plugin, Wikipedia and the consumer pages about the board's rated load were not readable from this session (host or path not available). Facts that would have used them are marked `single-source` where needed and get a J+21 check instead.
