# BalanceLab

**Évaluation open source de l'équilibre et du poids pour la kinésithérapie, avec une Wii Balance Board.**

**[Essayer la démo web](https://antoineperederii.github.io/BalanceLab/)** · [English](README.md) · [Feuille de route](#feuille-de-route) · [Contribuer](CONTRIBUTING.md) · [Spécification](docs/superpowers/specs/2026-12-16-balancelab-design.md)

> **État : en construction.** La première version (v0.1.0, avec installeurs Windows, macOS et Linux) est prévue pour janvier 2027, juste après la première session de test sur la vraie planche. Rien n'est encore téléchargeable. La démo web suit la branche de développement : elle montre aujourd'hui la structure de l'application, et la planche simulée arrivera avec l'écran Mesure.

> **BalanceLab n'est pas un dispositif médical. C'est un outil d'aide à l'évaluation et à la rééducation ; il ne fournit aucun diagnostic.**
>
> BalanceLab n'est ni affilié à Nintendo, ni approuvé ou sponsorisé par Nintendo. Wii et Wii Balance Board sont des marques de Nintendo.

## Ce que fait l'application

BalanceLab transforme une Wii Balance Board en un outil qui s'installe en quelques minutes. La planche est une plateforme de force à quatre capteurs, bon marché et facile à trouver. L'outil s'adresse aux kinés, aux cliniciens, aux chercheurs et aux curieux.

| Module | Contenu |
|---|---|
| **Mesure** | Poids en direct, les quatre capteurs, le centre de pression sur un schéma de la planche, pesée stable avec tare |
| **Santé / Kiné** | Profils patients (pseudonymes), tests d'équilibre standardisés (Romberg, répartition du poids, d'autres ensuite), rapports PDF et courbes de progression |
| **Jeux** | Petits jeux de rééducation pilotés par les transferts de poids |
| **Manette** | La planche comme périphérique d'entrée pour d'autres jeux et applis (touches, souris, API locale) |
| **Labo** | Expériences : balistocardiographie, deux planches, lecture directe des capteurs (masqué par défaut) |

Chaque résultat est accompagné d'un indicateur de qualité. L'application est honnête sur deux limites de la planche :
- sa précision : environ ±9 N en force et ±4 mm pour le centre de pression (Bartlett et al. 2014) ;
- son échantillonnage irrégulier.

Toutes les données restent sur votre ordinateur : pas de compte, pas de cloud, pas de télémétrie.

## Comment l'application se connecte à la planche

1. **BalanceLab Link (recommandé).**
   - Une petite clé USB faite avec une carte **ESP32 d'origine**, environ 6 €. Les ESP32-S2/S3/C3/C6 et l'ESP8266 ne fonctionnent pas.
   - Elle marche de la même façon sur tous les ordinateurs.
   - Le firmware s'installera depuis le navigateur, en un clic.
2. **Bluetooth direct.** Aucun matériel en plus. Windows d'abord, puis Linux ; macOS est à l'étude.
3. **Simulateur et rejeu.** Tout essayer sans planche, dans l'application ou dans la démo web.

## Plateformes (prévues pour la v0.1.0)

| Plateforme | Téléchargement |
|---|---|
| Windows 11 (x64 et ARM64) | Installeur `.exe`, `.msi` |
| macOS (Apple Silicon et Intel, une seule appli universelle) | `.dmg` |
| Linux (Ubuntu 22.04/24.04 et dérivées) | `.AppImage`, `.deb` |
| Tout navigateur | Démo web avec planche simulée (accès au matériel dans Chrome/Edge) |

Les premières versions ne sont pas encore signées. Le [guide d'installation](docs/install.fr.md) explique l'étape unique « ouvrir quand même » sur Windows et macOS. La [politique de support](docs/support-policy.md) (en anglais) liste les versions prises en charge.

## Feuille de route

| Jalon | Cible | Contenu |
|---|---|---|
| M0 Fondations | déc. 2026 | Monorepo, CI, coquilles de l'appli |
| M1 MVP pour le test matériel | janv. 2027 | Connexion (Link, Bluetooth), mesure en direct, pesée, enregistreur, simulateur, installeurs |
| M2 Validation matérielle — **v0.1.0** | janv. 2027 | Journée de test sur la vraie planche, traces de référence, première version |
| M3 Santé/Kiné — v0.2.0 | févr. 2027 | Profils, test de Romberg, répartition du poids, rapports PDF |
| M4 Jeux & Manette — v0.3.0 | mars 2027 | Jeu « Cibles », mode manette, Bluetooth Linux, boîtier imprimable en 3D |
| M5 Avancé — v0.4+ | T2 2027 | Plus de tests et de jeux, API locale, mises à jour auto, PCB du Link |

L'avancement est suivi dans les [issues](../../issues) et les [jalons](../../milestones).

## Comment ce projet est construit

BalanceLab est développé en public, à partir d'une [spécification écrite](docs/superpowers/specs/2026-12-16-balancelab-design.md).
- **Qui écrit le code :** des fils d'agents autonomes **Claude Code**, qui traitent les issues GitHub.
- **Qui valide :** le propriétaire relit leur travail et publie chaque version.
- **Règles du dépôt** (pour les humains comme pour les agents) : [`CLAUDE.md`](CLAUDE.md) et [`.claude/rules/`](.claude/rules/).
- **Tests sans planche :** un simulateur fidèle à l'octet près, construit à partir d'un dossier de protocole sourcé (`docs/protocol/`, en cours de rédaction).
- **Clean-room :** les faits viennent de documentation publique et de la recherche. Nous ne copions jamais de code de projets sous GPL.

## Contribuer

Idées, rapports de bugs, comptes rendus de tests matériels et pull requests sont bienvenus.
- **Pour commencer :** [CONTRIBUTING.md](CONTRIBUTING.md) (en anglais) et notre [code de conduite](CODE_OF_CONDUCT.md).
- **Aide :** [SUPPORT.md](SUPPORT.md).
- **Sécurité :** [SECURITY.md](SECURITY.md).

## Licences

| Partie | Licence |
|---|---|
| Code de l'application et du firmware | [MIT](LICENSE) |
| Conception matérielle (`hardware/`) | [CERN-OHL-P-2.0](LICENSES/CERN-OHL-P-2.0.txt) |
| Documentation et protocoles cliniques (`docs/`, `packages/clinical/protocols/`) | [CC BY 4.0](LICENSES/CC-BY-4.0.txt) |

Les paquets tiers gardent leur propre licence : [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) (en anglais). Pour citer BalanceLab, utilisez [CITATION.cff](CITATION.cff).

## Remerciements

- La communauté WiiBrew, qui a documenté le protocole de la Wii Remote et de la Balance Board.
- Les auteurs du pilote Linux `hid-wiimote`.
- Les chercheurs qui ont mesuré la précision de la planche et défini les indicateurs de posturographie que nous utilisons (voir les références de la spécification).
