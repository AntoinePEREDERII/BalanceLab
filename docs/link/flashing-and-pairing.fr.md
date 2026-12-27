# Flasher le BalanceLab Link et appairer la planche

*English version: [flashing-and-pairing.md](flashing-and-pairing.md).*

Ce guide transforme une carte ESP32 en BalanceLab Link et la vérifie avec la planche, avant que le transport Link de l'application (#15) et le flasheur web (#17) existent. Il prend environ 20 minutes. Les étapes J+21 LNK-11 à LNK-15 (`docs/hardware/test-plan-j21.md`) le suivent.

BalanceLab est compatible avec la Wii Balance Board. BalanceLab n'est ni affilié à Nintendo, ni approuvé ou sponsorisé par Nintendo. Wii et Wii Balance Board sont des marques de Nintendo.

## 1. Ce qu'il faut

- **Une carte ESP32 d'origine.** La planche utilise le Bluetooth classique, que seul l'ESP32 d'origine possède (ESP32-WROOM-32, WROVER, ou une puce marquée ESP32-D0WD). Les cartes ESP32-S2, S3, C3, C6, H2 et ESP8266 (NodeMCU) **ne conviennent pas**.

  | Carte | Usage | LED d'état |
  |---|---|---|
  | WEMOS LOLIN32 Lite (ou clone) | recommandée | GPIO22 (valeur par défaut du firmware ; à vérifier, LNK-11) |
  | ESP32-CAM sur sa base USB ESP32-CAM-MB | secours | GPIO33 : demande un build avec cette option (`firmware/esp32-link/README.md`) |
  | ESP32 DevKit (WROOM-32) | convient | souvent GPIO2 : demande un build avec cette option |

- Un câble USB **de données**. Beaucoup de câbles bon marché ne font que charger : si aucun port série n'apparaît à l'étape 3, essayez un autre câble.
- Python 3.10 ou plus récent, puis dans un terminal : `python -m pip install esptool pyserial` (esptool, GPL-2.0, et pyserial, BSD-3-Clause, sont des outils séparés que vous installez ; aucun des deux ne fait partie de BalanceLab).
- La planche, avec des piles neuves.

## 2. Récupérer le firmware

**Depuis le navigateur (le plus simple).** Ouvrez le [flasheur web](https://antoineperederii.github.io/BalanceLab/flasher.html?lang=fr) dans Google Chrome ou Microsoft Edge sur un ordinateur, branchez l'ESP32, cliquez sur **Installer** et choisissez son port série. La page affiche la version du firmware, son commit et le SHA-256 de l'image. Elle n'accepte qu'un ESP32 d'origine. Passez ensuite à la section 5. Les sections 3 et 4 sont la voie en ligne de commande, qui vérifie aussi la puce d'abord.

**Depuis une version publiée.** Chaque version de la page [Releases](https://github.com/AntoinePEREDERII/BalanceLab/releases) contient le même type d'image, `balancelab-link-esp32.bin`, à flasher à l'adresse `0x0`. À côté, `info.json` donne sa version, son commit et son SHA-256. Aucune version n'est encore publiée : d'ici à la première, passez par le navigateur ou la CI.

**Depuis la CI.** La dernière image vient du workflow `ci` :

1. Ouvrez l'onglet **Actions** du dépôt, workflow **ci**, la dernière exécution réussie sur `dev`.
2. Téléchargez l'artefact **balancelab-link-firmware** et décompressez-le.
3. Il contient `balancelab-link-esp32.bin`, l'image à flasher à l'adresse `0x0`.

## 3. Trouver le port série

Branchez l'ESP32.

- **Windows :** Gestionnaire de périphériques → Ports (COM et LPT). Un nouveau `USB-SERIAL CH340 (COMx)` apparaît. Notez `COMx`. Si rien n'apparaît, essayez un autre câble, puis installez le pilote CH340 du fabricant de la puce (WCH).
- **macOS :** `ls /dev/cu.*` montre un nouveau `/dev/cu.usbserial-…` ou `/dev/cu.wchusbserial…`.
- **Linux :** `/dev/ttyUSB0` (ajoutez-vous au groupe `dialout` si l'accès est refusé).

Vérifiez que la puce est un ESP32 d'origine (remplacez `COM5` par votre port) :

```bash
python -m esptool --port COM5 chip_id
```

Attendu : une ligne `Chip is ESP32-D0WD…` (par exemple `ESP32-D0WDQ6 (revision v1.0)`). Toute autre puce (`ESP32-C6`, `ESP32-S3`, `ESP8266`) ne peut pas servir de Link.

## 4. Flasher

```bash
python -m esptool --chip esp32 --port COM5 -b 460800 write_flash 0x0 balancelab-link-esp32.bin
```

Attendu : `Hash of data verified.` puis `Hard resetting via RTS pin...`.

Si esptool affiche `Failed to connect` : sur une base ESP32-CAM-MB, maintenez le bouton **IO0**, appuyez puis relâchez **RST**, relâchez IO0 et relancez la commande. Sur une LOLIN32 Lite, la puce USB redémarre l'ESP32 toute seule ; essayez un autre câble ou une vitesse plus basse (`-b 115200`).

## 5. Poignée de main

```bash
python tools/firmware/link-cli.py COM5 --log link-test.jsonl
```

Attendu, en moins d'une seconde :

```
HELLO sent. Type 'help' for the commands.
… HELLO_ACK protocolVersion=1 firmwareVersion={'major': 0, 'minor': 1, 'patch': 0} linkAddress=… capabilities=3
```

La LED d'état s'allume tant que cette session est ouverte. Une ligne `(dropped frame: …)` juste après le redémarrage est le message de démarrage de l'ESP32 : elle est sans conséquence.

## 6. Appairer la planche

1. Tapez `scan 10`, puis appuyez sur le bouton **SYNC** de la planche (sans doute près des piles ; LNK-2 note son emplacement).
2. En quelques secondes, une ligne `LINK_STATE state=found address=xx:xx:… name=Nintendo RVL-WBC-01` apparaît (le nom peut être vide). Notez l'adresse.
3. Tapez `connect <adresse>` (la règle par défaut est `host-pin` : le code PIN est l'adresse du Link à l'envers, PRT-14).
4. Attendu : `LINK_STATE state=connecting`, `LINK_STATE state=pairing`, `LOG … pin reply (host address reversed)`, puis `LINK_STATE state=connected`.
5. Si cela finit plutôt par `state=disconnected`, appuyez de nouveau sur SYNC et tapez `connect <adresse> board-pin`. Notez la règle qui a marché : elle tranche PRT-14.

## 7. Rapports en direct

Le pilote de l'application le fait tout seul ; ici, c'est à la main, pour la vérification seulement.

- `out 11 10` allume la LED d'alimentation de la planche, `out 11 00` l'éteint (PRT-10). Cela montre que les commandes arrivent à la planche.
- `out 12 04 34` demande des rapports continus en mode `0x34` (PRT-09). Des lignes `REPORT_IN` avec `report=34…` défilent et changent quand vous appuyez sur la planche. Tapez `quiet` pour les masquer ; elles restent comptées et enregistrées.

## 8. Reconnexion

1. Éteignez la planche avec son bouton d'alimentation, attendez 10 s, rallumez-la et appuyez de nouveau sur le bouton d'alimentation. N'appuyez pas sur SYNC.
2. Attendu : `LOG … board connected to the Link` puis `LINK_STATE state=connected` : la planche a retrouvé le Link toute seule, grâce à l'appairage enregistré sur le Link.

Tapez `quit` pour sortir. Gardez `link-test.jsonl` pour le rapport J+21 : il contient chaque message avec les horodatages du Link.

## Dépannage

| Symptôme | À essayer |
|---|---|
| Pas de port série | Un autre câble USB (données, pas seulement charge) ; le pilote CH340 sous Windows. |
| `chip_id` affiche ESP32-C6, S3, C3 ou ESP8266 | Cette carte ne peut pas être un Link (pas de Bluetooth classique). |
| Pas de `HELLO_ACK` | Vérifiez le nom du port ; débranchez et rebranchez ; flashez de nouveau. |
| `ERROR code=unsupported-version` | L'application ou l'outil et le firmware parlent des versions de protocole différentes : mettez le firmware à jour. |
| `found` n'apparaît jamais | Appuyez sur SYNC pendant le scan ; les piles ; un scan plus long (`scan 20`). |
| `disconnected` avec un statut après `pairing` | Essayez l'autre règle de PIN (étape 6.5) ; notez le numéro du statut. |
| `ERROR code=not-connected` après `out` | La planche n'est pas encore connectée : appairez d'abord. |
