## Install

| Your computer | File |
|---|---|
| Windows 11, Intel or AMD | `…_x64-setup.exe` (or `…_x64_en-US.msi` for IT departments) |
| Windows 11, ARM | `…_arm64-setup.exe` |
| macOS, Apple Silicon or Intel | `…_universal.dmg` |
| Ubuntu 22.04, 24.04 and derivatives | `…_amd64.deb` or `…_amd64.AppImage` |

The firmware of the BalanceLab Link is `balancelab-link-esp32.bin` (original ESP32 only). The [web flasher](https://antoineperederii.github.io/BalanceLab/flasher.html) installs it from Chrome or Edge without a download. `info.json` holds its version and checksum.

These builds are not code-signed yet, so the system asks for a confirmation the first time:

- **Windows:** in the blue SmartScreen window, click *More info*, then *Run anyway*.
- **macOS:** open the app once and close the warning. Then go to *System Settings → Privacy & Security* and click *Open Anyway*.
- **Linux (AppImage):** make the file executable (`chmod +x`), then open it.

`SHA256SUMS.txt` lists the checksum of every file. `…_amd64.AppImage-libraries.tar.gz` lists the system libraries inside the AppImage, with their licenses: you do not need it to use the app.

> BalanceLab is not a medical device. It is a support tool for assessment and rehabilitation and does not provide any diagnosis.
>
> BalanceLab is not affiliated with, endorsed or sponsored by Nintendo. Wii and Wii Balance Board are trademarks of Nintendo.

## Installation (français)

| Votre ordinateur | Fichier |
|---|---|
| Windows 11, Intel ou AMD | `…_x64-setup.exe` (ou `…_x64_en-US.msi` pour les services informatiques) |
| Windows 11, ARM | `…_arm64-setup.exe` |
| macOS, Apple Silicon ou Intel | `…_universal.dmg` |
| Ubuntu 22.04, 24.04 et dérivées | `…_amd64.deb` ou `…_amd64.AppImage` |

Le firmware du BalanceLab Link est `balancelab-link-esp32.bin` (ESP32 d'origine uniquement). Le [flasheur web](https://antoineperederii.github.io/BalanceLab/flasher.html?lang=fr) l'installe depuis Chrome ou Edge, sans téléchargement. `info.json` contient sa version et sa somme de contrôle.

Ces versions ne sont pas encore signées ; le système demande donc une confirmation la première fois :

- **Windows :** dans la fenêtre bleue SmartScreen, cliquez sur *Informations complémentaires*, puis sur *Exécuter quand même*.
- **macOS :** ouvrez l'application une fois et fermez l'avertissement. Allez ensuite dans *Réglages Système → Confidentialité et sécurité* et cliquez sur *Ouvrir quand même*.
- **Linux (AppImage) :** rendez le fichier exécutable (`chmod +x`), puis ouvrez-le.

`SHA256SUMS.txt` donne la somme de contrôle de chaque fichier. `…_amd64.AppImage-libraries.tar.gz` liste les bibliothèques système contenues dans l'AppImage et leurs licences : vous n'en avez pas besoin pour utiliser l'application.

> BalanceLab n'est pas un dispositif médical. C'est un outil d'aide à l'évaluation et à la rééducation ; il ne fournit aucun diagnostic.
>
> BalanceLab n'est ni affilié à Nintendo, ni approuvé ou sponsorisé par Nintendo. Wii et Wii Balance Board sont des marques de Nintendo.
