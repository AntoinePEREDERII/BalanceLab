# Connecter la planche

Ouvrez **Connexion** dans le menu. L'écran liste les voies par lesquelles BalanceLab peut joindre la planche, dans cet ordre :

1. **BalanceLab Link** (recommandé) : la clé USB qui fait le pont avec la planche. Elle fonctionne de la même façon sur tous les ordinateurs.
2. **Bluetooth direct** : le Bluetooth de l'ordinateur, une fois la planche appairée. Application de bureau uniquement.
3. **Simulateur** : une planche virtuelle aux valeurs simulées, pour essayer BalanceLab sans planche.
4. **Relecture** : rejoue un enregistrement `.blrec`. Choisissez le fichier, puis **Connecter**.

Une voie inutilisable ici dit pourquoi, par exemple « Disponible dans l'application de bureau ». Dans cette version, la démo web atteint le Link par Web Serial dans Chrome et Edge : **Connecter** vous fait choisir son port série, puis attend la planche appairée. Dans l'application de bureau, la carte du Link liste les ports série : celui qui ressemble à un Link (puce CP210x, CH340, CH9102 ou FTDI) vient en premier et est choisi pour vous. Choisissez-en un autre si besoin, ou **Actualiser les ports** après avoir branché le Link. Le Bluetooth direct n'est pas encore branché. Le simulateur et la relecture fonctionnent partout.

La démo web démarre sur le simulateur. Choisir une autre voie le remplace, et **Déconnecter** l'arrête jusqu'au rechargement de la page.

BalanceLab est compatible avec la Wii Balance Board. BalanceLab n'est ni affilié à Nintendo, ni approuvé ou sponsorisé par Nintendo. Wii et Wii Balance Board sont des marques de Nintendo.

## État de la planche

Une fois connecté, **État de la planche** affiche la voie, l'adaptateur, la version du firmware du Link (Link uniquement) et les piles. Avec le simulateur, il précise aussi que les données sont simulées.

Si la connexion est perdue, l'état indique « Connexion perdue. Reconnexion… » et BalanceLab réessaie tout seul. Les enregistrements faits pendant la coupure sont marqués **interrompus**.

## Enregistrer la connexion

Activez **Enregistrer dès le début de la connexion** avant de vous connecter. L'enregistrement contient alors aussi la façon dont la planche se connecte, ce qui aide à comprendre pourquoi une connexion échoue. Si la connexion échoue ou si vous l'annulez, l'enregistrement reste sur cet écran : sauvegardez-le ou supprimez-le avant l'essai suivant, sinon la connexion suivante n'est pas enregistrée. Si aucune planche n'a été jointe, il n'y a rien à sauvegarder.

L'option est désactivée à chaque démarrage de BalanceLab et ne s'applique pas à une relecture. Voir [Mesure](measure.md) pour sauvegarder et relire.

## En cas de problème

| Message | Que faire |
|---|---|
| Le port du Link est occupé | Un autre programme utilise le port série (moniteur série, IDE Arduino, esptool). Fermez-le, puis **Réessayer**. |
| BalanceLab Link introuvable | Branchez le Link sur un port USB, attendez quelques secondes, puis **Réessayer**. Essayez un autre câble ou un autre port. |
| Le firmware du Link est trop ancien | **Mettre à jour le firmware du Link** ouvre le flasheur web dans votre langue (dans le navigateur du système avec l'application de bureau). Flashez le Link, puis reconnectez-vous. |
| BalanceLab doit être mis à jour | Le Link a un firmware plus récent que ce que cette version de BalanceLab comprend. **Télécharger la dernière version de BalanceLab** ouvre la page des versions. |
| La planche ne répond pas | Vérifiez les piles et que la planche est allumée. Appuyez sur son bouton SYNC, puis **Réessayer** tout de suite, ou utilisez le Link. |
| Cet appareil n'est pas une planche d'équilibre | Éteignez les autres manettes à proximité, puis **Réessayer**. |
| Les mesures sont bloquées | L'étalonnage de la planche n'a pas pu être lu et aucun n'est en mémoire pour elle. Éteignez puis rallumez la planche, puis **Réessayer**. |
| Cet enregistrement est illisible | Le fichier n'est pas un enregistrement `.blrec` valide. Choisissez un autre fichier. |

BalanceLab n'est pas un dispositif médical. C'est un outil d'aide à l'évaluation et à la rééducation ; il ne fournit aucun diagnostic.
