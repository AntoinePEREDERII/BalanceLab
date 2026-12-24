# Bluetooth direct sur macOS (expérimental)

Sur macOS, le **BalanceLab Link** est la manière recommandée de connecter la planche. Il fonctionne sur tous les Mac et ne demande aucune autorisation système. Le Bluetooth direct relie la planche au Bluetooth du Mac, sans le Link. Il est **expérimental** : il peut ne pas fonctionner sur votre Mac, et il est désactivé par défaut.

BalanceLab est compatible avec la Wii Balance Board. BalanceLab n'est ni affilié à Nintendo, ni approuvé ou sponsorisé par Nintendo. Wii et Wii Balance Board sont des marques de Nintendo.

## L'activer

1. Ouvrez les **Réglages** de BalanceLab.
2. Sous **Expérimental**, activez **Expérimental : Bluetooth direct sur macOS**.

L'option n'existe que dans l'application de bureau pour macOS. La démo web ne peut pas utiliser le Bluetooth direct.

## Autoriser l'accès au Bluetooth

La première fois que BalanceLab cherche la planche, macOS demande si BalanceLab peut utiliser le Bluetooth. Autorisez-le.

Si vous avez refusé, ou si aucune question n'est apparue et que BalanceLab affiche « BalanceLab n'a pas accès au Bluetooth » :

1. Ouvrez **Réglages Système → Confidentialité et sécurité → Bluetooth**.
2. Activez **BalanceLab** dans la liste.
3. Revenez dans BalanceLab et réessayez.

macOS interroge l'application que vous avez lancée. Lancez BalanceLab depuis le dossier Applications, pas depuis le Terminal : une copie lancée depuis le Terminal dépend de l'accès au Bluetooth du Terminal.

## Quand ça ne marche pas

BalanceLab indique quoi faire :

| Message | Que faire |
|---|---|
| Le Bluetooth direct est désactivé | Activez l'option dans les réglages. |
| BalanceLab n'a pas accès au Bluetooth | Autorisez-le dans Réglages Système → Confidentialité et sécurité → Bluetooth. |
| Le Bluetooth est désactivé | Activez le Bluetooth dans le Centre de contrôle ou dans Réglages Système → Bluetooth. |
| La planche n'a pas répondu | Appuyez sur le bouton SYNC de la planche, puis réessayez tout de suite. |
| La connexion a été perdue | BalanceLab se reconnecte seul ; laissez la planche allumée et près du Mac. |
| Le Bluetooth direct ne fonctionne pas ici | Utilisez le BalanceLab Link. |

Les versions récentes de macOS peuvent refuser d'appairer la planche par les interfaces Bluetooth publiques. Le premier vrai test est prévu le 2027-01-06 ; cette page dira ensuite ce qui fonctionne. D'ici là, utilisez le Link pour toute séance importante.

Pour désactiver l'option : Réglages → Expérimental. Vous pouvez aussi retirer la planche dans Réglages Système → Bluetooth.
