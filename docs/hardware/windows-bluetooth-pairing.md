# Windows Bluetooth direct: pairing, errors and logs

Issue #18 (CON-02), spec §7.3. Used by the J+21 steps **WBT-1 to WBT-8** in [`test-plan-j21.md`](test-plan-j21.md), section 6.

Nothing here is verified on a real board yet. The pairing PIN (PRT-14) is rated `verify` and single-source, so both PIN variants stay selectable in the code (`bl-native-bt`, `PairingConfig::pin_sources`).

> BalanceLab is not affiliated with, endorsed or sponsored by Nintendo. Wii and Wii Balance Board are trademarks of Nintendo.

## 1. What the app does

The pairing assistant runs this sequence (`bl-native-bt`, `Pairer`):

| # | Step | Win32 call | Notes |
|---|---|---|---|
| 1 | Find the adapter | `BluetoothFindFirstRadio`, `BluetoothGetRadioInfo` | No radio → `no-adapter`. |
| 2 | Scan | `BluetoothFindFirstDevice` / `BluetoothFindNextDevice` with an inquiry of 4 × 1.28 s, repeated for up to 30 s | Matches the exact name `Nintendo RVL-WBC-01` (PRT-02). Wii Remotes (`Nintendo RVL-CNT-01…`) are counted but never paired. |
| 3 | Forget an old pairing | `BluetoothRemoveDevice` | Only if Windows already remembers the board. A failure here is logged and ignored. |
| 4 | Authenticate | `BluetoothRegisterForAuthenticationEx` + `BluetoothAuthenticateDeviceEx`; the callback answers with `BluetoothSendAuthenticationResponseEx` and a 6-byte binary PIN | PRT-14: host adapter address reversed first (SYNC pairing), then the board address reversed. 2 attempts each. |
| 5 | Enable HID | `BluetoothSetServiceState` with the HID service class (`0x1124`) | 2 attempts. |
| 6 | Wait for the HID device | hidapi enumeration of VID `0x057E` / PID `0x0306` (PRT-03), every 0.5 s for up to 20 s | `bl-native-hid` then opens it. |

After pairing, `bt_pair` returns the board's HID path (`hidPath`). The app passes that path, not the Bluetooth address, as the `id` of `transport_open`. `bt_scan` also gives `hidPath` for a board that is already paired and whose HID device is present, so the app can reconnect without pairing again (WBT-6). `bt_pair` also returns the board's Bluetooth `address`, which the app uses as the board identity (calibration cache); the HID path can change when Windows re-enumerates the device. One board at a time is supported: a confirmed board (PRT-02 name) is preferred over an unconfirmed candidate (PRT-03), and a Wii Remote is never chosen. When several board HID devices are present, `bt_pair` adds a `warning:` line to its diagnostics (WBT-6).

Then `bl-native-hid` sends output reports with `WriteFile` first and falls back to `HidD_SetOutputReport` if Windows refuses it. The method that worked is remembered and shown in the diagnostics (WBT-4).

Every duration, the PIN order, the number of attempts and the old-pairing removal are settings (`PairingConfig`), so the J+21 results can change them without new code.

## 2. Failures and what the assistant shows (spec §11)

| Failure id | When | Suggestions shown, in order |
|---|---|---|
| `no-adapter` | No Bluetooth radio, or it is off | Check that Bluetooth is on; use the Link |
| `board-not-found` | No board answered within the scan timeout | Press SYNC again and retry; use the Link. If a Wii Remote answered: "this is not a balance board" first |
| `authentication-failed` | Every PIN variant and retry refused | Remove the board in Settings → Bluetooth & devices; press SYNC and retry; use the Link |
| `hid-service-failed` | `BluetoothSetServiceState` kept failing | Same as `authentication-failed` |
| `hid-device-timeout` | Paired, but no HID device appeared | Press SYNC and retry; use the Link |
| `cancelled` | The user stopped the assistant | — |

The assistant stops a running pairing with the `bt_pair_cancel` command (same on macOS and Windows). Windows stops at the next step of the sequence; macOS stops once the system pairing call returns. The cancelled `bt_pair` then fails with `cancelled`.

The suggestion ids (`check-adapter`, `press-sync-and-retry`, `remove-board-in-settings`, `not-a-balance-board`, `use-link`) are the UI translation keys. Win32 error codes are kept in the diagnostics (`ERROR_TIMEOUT` 1460, `ERROR_NOT_AUTHENTICATED` 1244, `ERROR_CANCELLED` 1223, …).

## 3. Diagnostics and personal data

The pairing diagnostics are a list of timestamped lines. They never contain:

- the host adapter address, nor the PIN;
- the names of other Bluetooth devices (only counts: "5 devices, 1 board, 0 Wii Remotes");
- the full board address: it is shown as `XX:XX:XX:XX:BB:CC`.

## 4. Logs to collect on failure (WBT-7)

Collect these **before** retrying, and attach them to the hardware report:

1. The app's **Copy diagnostics** text (it includes the pairing lines above and the failure id).
2. PowerShell, Bluetooth and HID devices related to the board and the adapter:

   ```powershell
   Get-PnpDevice -Class Bluetooth,HIDClass |
     Where-Object { $_.FriendlyName -match 'Nintendo|RVL|Bluetooth|HID-compliant' } |
     Format-Table Status, Class, FriendlyName -AutoSize
   ```

   This filter leaves out personal device names. Do not paste `InstanceId` values publicly: they contain Bluetooth addresses.
3. The board's hardware IDs, if a device appeared (WBT-3): Device Manager → Human Interface Devices → the new device → Details → Hardware Ids.
4. A screenshot of Settings → Bluetooth & devices.
5. The adapter: model (built-in or USB dongle, brand) and driver version (Device Manager → Bluetooth → the adapter → Driver).
6. The Windows version (`winver`).
7. Which step of section 1 it stopped at, and how long after pressing SYNC.

## 5. Manual pairing procedure (fallback, try once)

Use it only after WBT-7 has collected the logs. It is **not verified** for the board: it is a commonly reported workaround for the Wii Remote, and PRT-14 notes that the PIN is binary, which the Windows dialog cannot type.

1. Settings → Bluetooth & devices → remove any `Nintendo RVL-WBC-01` entry.
2. Press the board's SYNC button (note where it is: J+21 records its location).
3. Settings → Bluetooth & devices → Add device → Bluetooth. Select `Nintendo RVL-WBC-01`.
4. If Windows asks for a PIN, leave it empty and press **Connect** / **Next**.
5. Within 20 s, open BalanceLab → Connection → Bluetooth direct and press **Connect** (no new pairing).
6. Write down whether Windows showed the board as "Connected" or "Paired", and whether the app received reports.

If it fails, the workaround for the day is the Link (LNK steps).
