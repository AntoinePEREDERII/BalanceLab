# Installer BalanceLab

*English version: [install.md](install.md).*

> **Aucune version n'est encore publiée.** La première, la v0.1.0, est prévue pour janvier 2027. D'ici là, vous pouvez ouvrir la [démo web](https://antoineperederii.github.io/BalanceLab/), qui ne demande aucune installation.

> BalanceLab n'est pas un dispositif médical. C'est un outil d'aide à l'évaluation et à la rééducation ; il ne fournit aucun diagnostic.
>
> BalanceLab n'est ni affilié à Nintendo, ni approuvé ou sponsorisé par Nintendo. Wii et Wii Balance Board sont des marques de Nintendo.

## 1. Télécharger

Ouvrez la [page des versions](https://github.com/AntoinePEREDERII/BalanceLab/releases) et téléchargez le fichier qui correspond à votre ordinateur :

| Votre ordinateur | Fichier qui se termine par |
|---|---|
| Windows 11, processeur Intel ou AMD | `_x64-setup.exe` (les services informatiques peuvent utiliser le `.msi`) |
| Windows 11, processeur ARM | `_arm64-setup.exe` |
| Mac, Apple Silicon ou Intel | `_universal.dmg` |
| Ubuntu 22.04, 24.04 et dérivées | `_amd64.deb`, ou `_amd64.AppImage` pour l'utiliser sans l'installer |

Vous ne connaissez pas le processeur de votre PC ? Regardez dans **Paramètres → Système → Informations système → Type du système**. La [politique de support](support-policy.md) (en anglais) liste les versions prises en charge.

**Vérification facultative.** `SHA256SUMS.txt`, sur la même page, contient la somme de contrôle de chaque fichier. Comparez-la avec le résultat de `Get-FileHash <fichier>` (Windows PowerShell), `shasum -a 256 <fichier>` (macOS) ou `sha256sum <fichier>` (Linux).

## 2. Ouvrir l'application la première fois

Les premières versions ne sont pas signées avec un certificat payant : Windows et macOS vous demandent donc de confirmer. Ne le faites que pour un fichier qui vient de la page des versions ci-dessus.

### Windows

1. Double-cliquez sur le fichier `.exe`.
2. Si une fenêtre bleue indique que Windows a protégé votre ordinateur, cliquez sur **Informations complémentaires**, puis sur **Exécuter quand même**.
3. Suivez l'installeur.

### macOS

1. Ouvrez le `.dmg` et glissez **BalanceLab** dans **Applications**.
2. Ouvrez BalanceLab depuis **Applications**. macOS refuse la première fois : fermez le message.
3. Ouvrez **Réglages Système → Confidentialité et sécurité**, descendez jusqu'au message sur BalanceLab, puis cliquez sur **Ouvrir quand même**. Confirmez avec votre mot de passe ou Touch ID.

### Linux

- **`.deb` :** dans le dossier de téléchargement, lancez `sudo apt install ./BalanceLab_*_amd64.deb`.
- **`.AppImage` :** lancez `chmod +x BalanceLab_*_amd64.AppImage`, puis ouvrez le fichier. Si Ubuntu indique que FUSE manque, démarrez-le avec `./BalanceLab_*_amd64.AppImage --appimage-extract-and-run`.

## 3. Connecter la planche

Le **BalanceLab Link** est la manière recommandée sur tous les ordinateurs. C'est une petite clé USB faite avec une carte **ESP32 d'origine** ; les cartes ESP32-S2, S3, C3, C6, H2 et ESP8266 ne conviennent pas.

1. Utilisez un câble USB **de données** : beaucoup de câbles bon marché ne font que charger.
2. [Flashez le Link et appairez la planche](link/flashing-and-pairing.fr.md). Une page web en un clic remplacera cette étape ([#17](https://github.com/AntoinePEREDERII/BalanceLab/issues/17)).

Le Bluetooth sans le Link dépend du système. Sur macOS, il est expérimental : voir [Bluetooth direct sur macOS](user/fr/macos-bluetooth.md).

## 4. Autorisations

BalanceLab ne demande que ce dont une fonction a besoin, au moment où vous l'utilisez.

| Système | Autorisation | Nécessaire pour |
|---|---|---|
| macOS | **Bluetooth** (Réglages Système → Confidentialité et sécurité → Bluetooth) | le Bluetooth direct seulement, pas le Link |
| macOS | **Accessibilité** (Réglages Système → Confidentialité et sécurité → Accessibilité) | le mode Manette, qui envoie des touches et des mouvements de souris aux autres applications. Prévu pour la v0.3.0. |
| Linux | accès au port série USB : `sudo usermod -aG dialout $USER`, puis fermez et rouvrez votre session | le Link |
| Windows | aucune | |

Tout reste sur votre ordinateur : pas de compte, pas de cloud, pas de télémétrie.

## Désinstaller BalanceLab

- **Windows :** Paramètres → Applications → Applications installées → BalanceLab → Désinstaller.
- **macOS :** glissez BalanceLab du dossier Applications vers la Corbeille.
- **Linux :** `sudo apt remove balance-lab`, ou supprimez le fichier `.AppImage`.

Quelque chose ne marche pas ? Voir [SUPPORT.md](../SUPPORT.md) (en anglais).
