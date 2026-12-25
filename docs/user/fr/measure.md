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
