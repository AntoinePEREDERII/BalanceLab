# Clean-room policy and the protocol dossier

BalanceLab is MIT-licensed. Much of the existing Wii Balance Board code is GPL. We **learn from** other projects and **never copy** them.

## Rules (spec §8.1)

1. **Every protocol fact lives in `docs/protocol/`.** Each fact has:
   - an ID (`PRT-xx`);
   - a value;
   - **at least two independent sources**;
   - a confidence level: `confirmed`, `probable`, `verify` (on hardware) or `research` (unknown).
2. **Read others' code to understand it. Never copy code, comments, identifiers, data tables or file structure from it.** Write our own implementation from the documented facts, and cite the fact IDs (`// PRT-05`), not the other project.
3. **Facts are free to use** once documented: addresses, byte layouts, constants, formulas and timing are not copyrightable.
4. **Every fact gets at least one simulator conformance test** (`packages/simulator`), and the test name cites the ID.

Two sources are independent when one is not derived from the other. A wiki page and the driver it documents may count as two sources only if the wiki states facts the driver confirms. When only one source exists, mark the fact `single-source` and plan a hardware check.

## Sources and how we may use them

| Source | License | Use |
|---|---|---|
| WiiBrew wiki (Wiimote, Wii Balance Board pages) | Wiki content license, to verify | Facts, citations |
| Linux `drivers/hid/hid-wiimote-*.c`, sysfs ABI doc | GPL-2.0 | Read only, for facts |
| xwiimote | Verify | Read only |
| wiiuse and its forks | GPL-3.0 (ambiguous LGPL variant) | Read only |
| WiimoteLib, WiiBalanceWalker | MS-PL | Read only |
| Dolphin emulator | GPL-2.0+ | Read only |
| Bluepad32 | Apache-2.0, built on BTstack (non-commercial terms) | Dependency candidate (ADR) |
| `wii-balance-board-pi` (npm) | ISC | Read |
| Research papers (spec §23) | Copyright of the publisher | Cite; reuse data only if its license allows |

- **"Read only"**: you may read it to understand behaviour. None of its text goes into this repository, quotes included, except short factual excerpts in the dossier with a citation.
- **Dependencies:**
  - A new dependency must have a permissive license compatible with MIT: MIT, BSD, Apache-2.0, ISC, Zlib or MPL-2.0 used as a library.
  - Anything else needs an ADR and the owner's approval (`needs-human`).

## Dossier entry format

```markdown
### PRT-05 — Calibration block
- **Value:** 24 bytes at 0xA40024: 0 kg x4, 17 kg x4, 34 kg x4; u16 big-endian; order TR, BR, TL, BL.
- **Sources:**
  1. WiiBrew, "Wii Balance Board", section "Calibration data" (URL, date read)
  2. Linux hid-wiimote-modules.c, wiimod_bboard_* (kernel version, read only)
- **Confidence:** confirmed
- **Verification:** conformance test `prt05_calibration_layout`; J+21 step 3 reads the real block.
- **Notes:** the kernel reads it as 2 x 12 bytes.
```

## Never

- Paste code, or translate it line by line, from a GPL or unknown-license project, even "temporarily".
- Use Nintendo artwork, sounds, fonts, product photos, or UI that imitates Nintendo's.
- Present a guess as a fact. Mark it `research` and make it configurable.
