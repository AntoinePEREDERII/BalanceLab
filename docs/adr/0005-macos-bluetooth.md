# ADR-005: macOS Bluetooth direct (spike)

- **Status:** accepted as a spike when merged. **Outcome: to confirm on 2027-01-06** (J+21, steps MBT-1 to MBT-8, `docs/hardware/test-plan-j21.md` §8).
- **Date:** 2026-12-19
- **Issue:** #19 (feature CON-03)
- **Spec:** §7.1 (priorities), §7.3 (Bluetooth direct, macOS), §6.3 (Transport, `RawReport`), §6.5 (`bl-native-bt`), §11 (errors), §20 (risk "macOS direct Bluetooth impossible")
- **Protocol facts:** PRT-02 (name), PRT-14 (pairing PIN, `verify`), PRT-21 (PSMs and `0xA1`/`0xA2` framing), PRT-32 (initialisation, in TypeScript)

## Context

On macOS the BalanceLab Link is the supported path (spec §7.1). Spec §7.3 asks for a spike: can the app reach the board with no extra hardware, through IOBluetooth, an L2CAP channel on PSM `0x11` (control) and one on `0x13` (interrupt)? The spike must end with a documented outcome: **works**, **partial** or **not feasible**. The owner tests it once, on an Apple Silicon Mac (M2 Pro), on J+21. Supported macOS versions are 15, 26 and 27 (spec §14.3); the exact version on the test Mac is recorded in SET-4.

No source found so far shows a Wii Balance Board working on recent macOS. The evidence below is about the Wii Remote, which uses the same Bluetooth protocol (PRT-01).

## Evidence

Read on 2026-12-19. "Read" means the page itself was read; "summary" means only a search engine's summary was available, because the cloud environment cannot reach the site. Third-party code was not read for this ADR; the GPL projects below are cited for the behaviour they report, never for code (`.claude/rules/clean-room.md`).

| # | What it says | Source | Read |
|---|---|---|---|
| E1 | Since macOS 12 (Monterey), Wii Remotes stopped pairing or being recognised; the reporter links it to Apple removing the older `IOBluetoothHIDDriver` interface for Classic devices. | Dolphin bug tracker, issue 12662, `https://bugs.dolphin-emu.org/issues/12662` | summary |
| E2 | Since Monterey, Wii Remotes need the PIN code to pair on macOS; a command-line Bluetooth tool can automate the PIN pairing. | gingerbeardman.com, "Automatically pairing a Wii Remote on macOS", 2023-03-21 | summary |
| E3 | On macOS 27 the system never passes the Wii Remote's PIN request on to the app, so pairing through public IOBluetooth times out. A working tool answers the request through **private, undocumented** CoreBluetooth and IOBluetooth interfaces, and warns that any macOS update can break it. Tested with a genuine Wii Remote on macOS 27.0.1, Apple Silicon; the Balance Board is listed as "untested, should work". | MacWiiPair README (GPL-3.0-or-later), `https://github.com/aureliothuerch/MacWiiPair` | read |
| E4 | Same root cause, analysed independently: IOBluetooth answers the PIN request itself with "Just Works", the PIN delegate method is never called, and pairing ends with a timeout (HCI `0x1F`). Workaround through the same private interfaces. Genuine Wii Remote pairs on macOS 27.0.1; a third-party remote does not. | WiimotePair pull request 1, `https://github.com/MaxfieldKassel/WiimotePair/pull/1`, merged 2026-11-28 | read |
| E5 | With third-party Wii Remotes on macOS 27 (Apple Silicon): pairing with the SYNC PIN and **opening the L2CAP control and interrupt channels from user space work**, output reports reach the remote (its LEDs change), but **macOS delivers no input reports to the channel**. The same remote streams on Linux. Virtual HID devices need a restricted entitlement. The proposed workaround drives a USB Bluetooth dongle directly through libusb, bypassing the macOS stack. | Dolphin pull request 14963, `https://github.com/dolphin-emu/dolphin/pull/14963`, opened 2026-10-30 (open) | read |
| E6 | `NSBluetoothAlwaysUsageDescription` is required for an app that uses Bluetooth (macOS 11+). Without it, apps that touch Bluetooth stop at launch or are silently denied; TCC checks the *responsible* app, so a binary started from Terminal is judged by Terminal's entry. Since macOS 14, IOBluetooth access goes through TCC. | Apple, `https://developer.apple.com/documentation/bundleresources/information-property-list/nsbluetoothalwaysusagedescription` (read); Qt bug QTBUG-98090 and Apple Developer Forums threads 675773 and 738748 (summary) | read / summary |
| E7 | Public API: `IOBluetoothDeviceInquiry`, `IOBluetoothDevicePair` (PIN through `devicePairingPINCodeRequest:` and `replyPINCode:PINCode:`), `IOBluetoothDevice.openL2CAPChannelSync:withPSM:delegate:`, data through the channel delegate. | Apple IOBluetooth reference, `https://developer.apple.com/documentation/iobluetooth` | read |

**Reading of the evidence.**
- **Pairing** through public API is expected to **fail on macOS 27** (E3, E4) and is uncertain on 15 and 26 (E1, E2).
- **Channels** on PSM `0x11`/`0x13` open from user space (E5), but **input reports may not arrive** (E5, third-party remotes). Whether a genuine board streams is the main unknown: E3 implies genuine remotes work in Dolphin once paired, but we found no first-hand statement of how Dolphin connects on macOS 27.
- **Apple Silicon** has no specific constraint beyond these: the module builds natively for `aarch64-apple-darwin` and `x86_64-apple-darwin`.

## Decision

1. **Build the spike with public IOBluetooth API only**, through the `objc2` bindings (`objc2`, `objc2-foundation`, `objc2-io-bluetooth`; MIT, or MIT/Apache-2.0/Zlib). Module `crates/bl-native-bt/src/macos.rs`, compiled only on macOS:
   - `scan`: the devices macOS already paired, then an inquiry; both filtered on the name `Nintendo RVL-WBC-01` (PRT-02).
   - `pair`: `IOBluetoothDevicePair`, answering the PIN request with the 6-byte binary PIN of PRT-14. Both PIN variants stay selectable (`PinSource`, shared with the Windows path), since PRT-14 is `verify`.
   - `open`: baseband connection, control channel `0x11`, then interrupt channel `0x13` (PRT-21), on a dedicated thread that runs its own run loop, because IOBluetooth calls delegates on the run loop of the thread that started the operation. Input packets lose their `0xA1` header and become `RawReport`s with `clock: native`; output reports get `0xA2` and go on the interrupt channel (PRT-21). Board initialisation stays in TypeScript (PRT-32), as on every other path (invariant 1).
2. **Off by default.** `MacosBtSettings::default().enabled` is `false`, and every entry point returns `DirectError::Disabled` until the user turns the option on. Tests check this on every OS.
3. **No private API, no libusb host.** The private-interface workaround of E3/E4 is fragile by its authors' own account and would tie a release to undocumented internals. A libusb Bluetooth host (E5) replaces the macOS stack and needs a dedicated dongle, which the Link already does better. Both are out of scope for this spike; they can be revisited only through a new ADR.
4. **Permission.** `apps/desktop/src-tauri/Info.plist` declares `NSBluetoothAlwaysUsageDescription`; Tauri merges it into the bundle. A test in `bl-native-bt` fails if the key disappears. On J+21 the spike is tested from the **bundled app**, not from `pnpm tauri dev` in Terminal, because TCC would judge Terminal (E6). The probe of decision 6 runs from Terminal on purpose, and macOS then asks Terminal.
5. **Errors** map to spec §11 through `DirectError::remedy()`, into the `Remedy` keys the Windows path also uses (`BtErrorKind::remedy()`):

   | Error | Remedy shown |
   |---|---|
   | `Disabled` | turn the experimental option on |
   | `PermissionDenied` (`kIOReturnNotPermitted`) | System Settings → Privacy & Security → Bluetooth |
   | `BluetoothOff` | turn Bluetooth on |
   | `Inquiry`, `NotFound`, `Pairing`, `Connect` | retry with the SYNC-button instructions |
   | `ConnectionLost`, `Write` | reconnect with backoff |
   | `PairingTimeout`, `ChannelOpen`, `Framing`, `Unsupported` | use the BalanceLab Link |

6. **A probe for J+21.** `cargo run -p bl-native-bt --example macos_probe` runs `scan`, `pair` and `stream` from Terminal with the same code, so the spike can be tested even if the app wiring is not ready. It sends only the bytes the plan gives it; protocol logic stays in TypeScript. A pairing timeout says whether macOS asked for the PIN, which tells the known macOS 27 breakage (E3, E4) apart from a refused PIN.
7. **If public pairing fails but the board is already paired** (for example by a separate pairing tool the owner chooses to run, step MBT-4b), `scan` lists it as paired and `open` connects without pairing. BalanceLab neither ships nor recommends such a tool; the step only separates "pairing fails" from "streaming fails".

## Outcome (to fill in after J+21)

| Result on the M2 Pro | Outcome | What follows |
|---|---|---|
| MBT-1 to MBT-6 pass | **works** | Issue: wire `bt_scan`/`bt_pair`/`transport_open` for macOS and the settings toggle; keep the option labelled experimental. |
| Pairing fails (MBT-4), but MBT-5 to MBT-6 pass after MBT-4b | **partial** (pairing) | Document the pre-pairing step; the option stays experimental; the Link stays the default. |
| Channels open but no input reports (MBT-5b) | **not feasible** with public API (as E5) | Keep the Link as the only macOS path; leave the module off; record the logs. |
| Channels do not open (MBT-5) | **not feasible** | Same as above. |
| Pairing fails (MBT-4) and MBT-4b is skipped | **not feasible** at pairing with public API | Same as above; note whether macOS asked for the PIN. |

Outcome: _to confirm on 2027-01-06._ The follow-up issue records it.

## Consequences

- The macOS module compiles in CI on `macos-latest` (clippy `-D warnings`, tests) and is type-checked for both Mac architectures. It cannot be exercised before J+21: no CI runner has a board, and the tests stop at the setting check on purpose.
- `unsafe` is allowed in that one module only, as ADR-001 §3 foresaw, with a `SAFETY` comment on each block.
- Not yet done, because they depend on the Tauri shell (#3, PR #51) or on other areas: the Tauri commands for macOS, the settings toggle in the UI, the French text of the permission prompt (`InfoPlist.strings`), and the install-guide section on the Bluetooth permission. Each has a follow-up issue.

## Alternatives considered

- **Do nothing; Link only on macOS.** Lowest effort, and it stays the fallback. Rejected for now because spec S3 asks for a documented outcome, and a working direct path would help Mac users without a Link.
- **Private-interface pairing (E3, E4).** Rejected (decision 3).
- **libusb Bluetooth host on a USB dongle (E5).** Rejected (decision 3); the Link covers the same need with hardware we control.
- **IOKit HID (`hidapi`) on the board after pairing.** E1 links the Monterey breakage to the removal of the Bluetooth HID driver interface for Classic devices, and spec §7.3 already chose L2CAP for macOS. Not pursued; it can be tried with `bl-native-hid` if a later test shows the board as a HID device.
