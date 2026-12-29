# Diagnostic (réglage développeur)

L'écran Diagnostic affiche les valeurs brutes de la planche, telles que reçues. Il sert à la journée de test du matériel (`docs/hardware/test-plan-j21.fr.md`, étape MEA-9) et n'est pas utile pour l'usage courant. Les valeurs ne sont pas interprétées et l'écran n'affiche aucune donnée personnelle.

Activez-le dans **Réglages**, rubrique **Expérimental** : **Développeur : afficher l'écran Diagnostic**. Il apparaît alors dans le menu.

- **Mode de rapport (PRT-09) :** 0x34 (19 octets d'extension, par défaut) ou 0x32 (8 octets d'extension). Changer de mode reconnecte la planche : un enregistrement en cours s'arrête et attend, non sauvegardé, que vous le sauvegardiez ou le supprimiez, et la nouvelle connexion n'est pas enregistrée d'ici là. Un enregistrement se relit dans le mode où il a été enregistré.
- **Valeurs en direct :**
  - l'état de la connexion ;
  - l'ID du dernier rapport de données et le nombre de rapports reçus ;
  - l'octet des piles (PRT-20) et l'octet de température (PRT-19), que seul le mode 0x34 transporte ;
  - le dernier rapport d'état (PRT-26). **Demander un rapport d'état** en redemande un à la planche.
- **Planche :**
  - l'identifiant d'extension (PRT-04) ;
  - le bloc de calibration (PRT-05) et les octets de température de référence, en hexadécimal, tels que lus ;
  - l'origine de la calibration utilisée.
- **Chemin de connexion :**
  - l'adaptateur ;
  - avec le BalanceLab Link, sa réponse à la poignée de main (version du protocole, firmware, adresse du Link, capacités) ;
  - en Bluetooth direct, la méthode de sortie qui a fonctionné.

BalanceLab n'est pas un dispositif médical. C'est un outil d'aide à l'évaluation et à la rééducation ; il ne fournit aucun diagnostic.
