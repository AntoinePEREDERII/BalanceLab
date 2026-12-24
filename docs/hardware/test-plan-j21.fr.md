# Jour du matériel, 6 janvier 2027 — résumé

Résumé du plan [`test-plan-j21.md`](test-plan-j21.md) (en anglais, il fait foi). Un thread Claude t'accompagne sur ton ordinateur via Remote Control et lit chaque étape avec toi.

## À avoir avant le 26 décembre

- **Un ESP32 « original »** : module ESP32-WROOM-32 ou WROVER, ou puce ESP32-D0WD. Pas de S2, S3, C3, C6, H2 ni d'ESP8266. Environ 5 à 10 € (issue #31).
- **Un câble USB de données** (pas seulement de charge).
- **Des piles AA neuves**, et si possible un jeu usagé.
- **Un pèse-personne de référence**, idéalement au 0,1 kg.
- **Des poids connus** jusqu'à environ 30 kg (haltères, packs d'eau pesés à l'avance).
- Un mètre ruban, du scotch de peinture, un feutre.
- Une personne de **60 à 90 kg** (toi, ou un volontaire d'accord).
- En option : un thermomètre, un multimètre, une Wiimote.

## Le déroulé (environ 5 h 30)

| Bloc | Quoi | Où | Durée |
|---|---|---|---|
| 1 | Flasher le Link, installer l'app | PC + Mac | 45 min |
| 2 | Link sur Windows, sondes du protocole, puis mesures | PC | 2 h 30 |
| 3 | Bluetooth direct Windows | PC | 45 min |
| 4 | Link sur macOS, pesée | Mac | 45 min |
| 5 | Essai Bluetooth direct macOS | Mac | 30 min |
| 6 | Relecture des enregistrements, rapport | PC ou Mac | 30 min |

## Les mesures clés

- **Pesée (S1)** : 3 pesées sur le pèse-personne, puis 3 sur la planche. L'écart moyen doit rester sous **1,0 kg**, sur Windows et sur Mac.
- **Coins de la planche** : un poids de 10 kg sur chaque coin, pour vérifier l'ordre des capteurs.
- **Écartement des pieds** : mesuré au mm, pour trancher entre 228 et 238 mm.
- **Station debout immobile** : 60 s, pour le rythme des mesures.
- **Piles et température** : valeurs brutes, piles neuves puis usagées.
- **Sondes du protocole** (LNK-16 à LNK-23) : des commandes tapées dans `link-cli.py` pour vérifier ce que l'app ne montre pas : état des piles, accusés de réception, lectures mémoire, délais de réponse. Pendant la pause, la planche reste connectée sans rien faire 15 min, pour voir si elle s'éteint seule. La sonde LNK-23 (écriture à `0xA400F1`) ne sert que si un capteur reste figé : elle est expérimentale, une seule source dit qu'elle répare un capteur mort, et son effet est sinon inconnu. Dans le doute, on la saute.
- **Étiquette sous la planche** : charge maximale. On ne la dépasse jamais.
- **Bluetooth direct sur Mac (S3)** : un échec est un résultat valable. Sur macOS 27, l'appairage par l'API publique est réputé échouer ; on note à quelle étape ça s'arrête. Un petit outil en ligne de commande (`macos_probe`) permet l'essai même si l'app n'a pas encore l'option.

## Les règles du jour

- Chaque mesure est **enregistrée** (fichier `.blrec`), même quand elle échoue.
- Aucun nom réel : `owner` pour toi, `volunteer-1` pour un volontaire.
- Les poids exacts restent dans ta copie privée. Les rapports publics ne donnent que l'écart avec le pèse-personne.
- Une étape n'est « réussie » qu'avec une preuve.
- Débrancher le Link avant les essais Bluetooth direct, et retirer la planche des réglages Bluetooth après.

## Après

Le thread lance `/hw-report` : une issue par problème, mise à jour du dossier protocole, et une PR avec les enregistrements utiles. Tu reçois un point S1–S6 en français.

> BalanceLab n'est pas un dispositif médical. C'est un outil d'aide à l'évaluation et à la rééducation ; il ne fournit aucun diagnostic.
>
> BalanceLab n'est ni affilié à Nintendo, ni approuvé ou sponsorisé par Nintendo. Wii et Wii Balance Board sont des marques de Nintendo.
