# Mesure : valeurs en direct et poids stable

Connectez d'abord une planche (voir [Connecter la planche](connection.md)), puis ouvrez **Mesure**.

BalanceLab est compatible avec la Wii Balance Board. BalanceLab n'est ni affilié à Nintendo, ni approuvé ou sponsorisé par Nintendo. Wii et Wii Balance Board sont des marques de Nintendo.

- **Poids total**, avec son indicateur de qualité (Complet, Bruité, Interrompu, Pile faible, Écrêté ou Surcharge). Avec le simulateur, l'étiquette « Données simulées » s'affiche aussi.
  - **Mesure en cours…** : la valeur est en direct et change encore.
  - **Stable** : la personne est restée immobile une seconde. La valeur est verrouillée sur la moyenne de cette seconde. Elle se déverrouille quand la personne bouge ou descend.
  - **Planche vide** : 5 kg ou moins. Rien ne se verrouille.
- **Unité** : kilogrammes ou livres (lb). Le choix est mémorisé.
- **Tare** : remet à zéro le total et les capteurs, par exemple avec un tapis sur la planche. La planche doit être vide (5 kg au plus) et immobile depuis une seconde. **Effacer la tare** l'annule. Une nouvelle connexion démarre sans tare. La tare ne modifie pas le centre de pression.
- **Centre de pression** : le point sur le dessin de la planche, avec une courte traînée de la dernière seconde. L'avant de la planche (côté bouton marche) est en haut. Le texte sous le dessin donne x (+ vers la droite) et y (+ vers l'avant) en millimètres depuis le centre. Aucun point ne s'affiche quand la charge est trop légère.
- **Capteurs** : la charge sur chacun des quatre coins, dans l'unité choisie.
- **Indicateurs** : connexion, piles, paquets perdus et nombre de trous de plus de 50 ms entre deux rapports.

## Enregistrer et relire

- **Enregistrer** démarre un enregistrement des rapports bruts de la planche. **Arrêter** le termine. Vous pouvez changer d'écran pendant ce temps.
- **Sauvegarder l'enregistrement** écrit un fichier `.blrec`. L'application de bureau demande où ; la version web le télécharge. D'ici là, l'enregistrement n'est qu'en mémoire : BalanceLab vous avertit avant la fermeture de la page. **Supprimer** demande une confirmation.
- Si le fichier ne peut pas être sauvegardé, par exemple sur un disque plein, l'enregistrement reste en mémoire. Utilisez **L'exporter maintenant** pour le sauvegarder dans un autre dossier ou sur un autre disque.
- Si la connexion est perdue pendant l'enregistrement, le fichier est marqué **Interrompu**, et il le reste à la relecture.
- Pour relire un fichier, choisissez **Relecture** dans [Connexion](connection.md), puis ouvrez **Mesure**. Vous pouvez mettre en pause, lire et changer la vitesse (de 0,5× à 4×). La vitesse ne change que l'affichage : les valeurs sont les mêmes.

Le fichier contient les rapports, la calibration de la planche, la date et le nom de la planche. Il ne contient ni le nom d'un patient, ni l'adresse Bluetooth de la planche. Si les valeurs peuvent être rattachées à une personne, traitez le fichier comme une donnée de santé.

Les valeurs sont indicatives. « Stable » veut dire que la lecture ne bouge plus, pas qu'elle est exacte. La planche est un capteur de niveau recherche (environ ±9 N, PRT-16) et son échantillonnage est irrégulier (PRT-15).

Dans la démo web, le simulateur porte une charge synthétique fixe de 74 kg ; ce n'est pas l'enregistrement d'une personne.

## Commandes du simulateur

Dans la démo web et dans le mode développement de l'application de bureau, l'écran Mesure affiche aussi les commandes du simulateur quand le simulateur est connecté. Elles sont masquées dans les versions de production de l'application de bureau.

- **Scénario** : la démo (une charge immobile de 74 kg) ou l'un des scénarios du simulateur.
- **Graine** : la graine utilisée s'affiche sous les commandes. Saisissez une graine et appuyez sur **Redémarrer avec cette graine** pour rejouer la même séquence.
- **Curseurs** : masse, oscillation, décalage du CdP en x et en y, bruit des capteurs et octet des piles.
- **Boutons** : monter sur la planche, descendre de la planche, appuyer sur le bouton avant et couper la connexion.

Toutes les valeurs du simulateur sont synthétiques.

BalanceLab n'est pas un dispositif médical. C'est un outil d'aide à l'évaluation et à la rééducation ; il ne fournit aucun diagnostic.
