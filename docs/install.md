# Install BalanceLab

*Version française : [install.fr.md](install.fr.md).*

> **No release exists yet.** The first one, v0.1.0, is planned for January 2027. Until then, you can open the [web demo](https://antoineperederii.github.io/BalanceLab/), which needs no installation.

> BalanceLab is not a medical device. It is a support tool for assessment and rehabilitation and does not provide any diagnosis.
>
> BalanceLab is not affiliated with, endorsed or sponsored by Nintendo. Wii and Wii Balance Board are trademarks of Nintendo.

## 1. Download

Open the [releases page](https://github.com/AntoinePEREDERII/BalanceLab/releases) and download the file for your computer:

| Your computer | File that ends with |
|---|---|
| Windows 11, Intel or AMD processor | `_x64-setup.exe` (IT departments can use the `.msi`) |
| Windows 11, ARM processor | `_arm64-setup.exe` |
| Mac, Apple Silicon or Intel | `_universal.dmg` |
| Ubuntu 22.04, 24.04 and derivatives | `_amd64.deb`, or `_amd64.AppImage` to run without installing |

Not sure about your Windows processor? Look in **Settings → System → About → System type**. The [support policy](support-policy.md) lists the supported versions.

**Optional check.** `SHA256SUMS.txt`, on the same page, holds the checksum of each file. Compare it with the result of `Get-FileHash <file>` (Windows PowerShell), `shasum -a 256 <file>` (macOS) or `sha256sum <file>` (Linux).

## 2. Open it the first time

The first versions are not signed with a paid certificate, so Windows and macOS ask you to confirm. Do this only for a file that comes from the releases page above.

### Windows

1. Double-click the `.exe` file.
2. If a blue window says that Windows protected your PC, click **More info**, then **Run anyway**.
3. Follow the installer.

### macOS

1. Open the `.dmg` and drag **BalanceLab** into **Applications**.
2. Open BalanceLab from **Applications**. macOS refuses the first time: close the message.
3. Open **System Settings → Privacy & Security**, scroll down to the message about BalanceLab, and click **Open Anyway**. Confirm with your password or Touch ID.

### Linux

- **`.deb`:** in the download folder, run `sudo apt install ./BalanceLab_*_amd64.deb`.
- **`.AppImage`:** run `chmod +x BalanceLab_*_amd64.AppImage`, then open the file. If Ubuntu says that FUSE is missing, start it with `./BalanceLab_*_amd64.AppImage --appimage-extract-and-run`.

## 3. Connect the board

The **BalanceLab Link** is the recommended way on every computer. It is a small USB dongle made from an **original ESP32** board; ESP32-S2, S3, C3, C6, H2 and ESP8266 boards cannot work.

1. Use a USB **data** cable: many cheap cables only charge.
2. [Flash the Link and pair the board](link/flashing-and-pairing.md). A one-click page in the browser will replace this step ([#17](https://github.com/AntoinePEREDERII/BalanceLab/issues/17)).

Bluetooth without the Link depends on the system. On macOS, it is experimental: see [Bluetooth direct on macOS](user/en/macos-bluetooth.md).

## 4. Permissions

BalanceLab asks only for what a feature needs, when you use it.

| System | Permission | Needed for |
|---|---|---|
| macOS | **Bluetooth** (System Settings → Privacy & Security → Bluetooth) | Bluetooth direct only, not the Link |
| macOS | **Accessibility** (System Settings → Privacy & Security → Accessibility) | Controller mode, which sends keys and mouse moves to other apps. Planned for v0.3.0. |
| Linux | access to the USB serial port: `sudo usermod -aG dialout $USER`, then log out and in again | the Link |
| Windows | none | |

Everything stays on your computer: no account, no cloud, no telemetry.

## Remove BalanceLab

- **Windows:** Settings → Apps → Installed apps → BalanceLab → Uninstall.
- **macOS:** drag BalanceLab from Applications to the Bin.
- **Linux:** `sudo apt remove balance-lab`, or delete the `.AppImage` file.

Something does not work? See [SUPPORT.md](../SUPPORT.md).
