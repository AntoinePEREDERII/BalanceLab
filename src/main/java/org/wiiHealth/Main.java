import wiiusej.Wiimote;
import wiiusej.WiiUseApiManager;
import wiiusej.values.BalanceBoardData;
import wiiusej.wiiusejevents.physicalevents.WiimoteListener;

public class WiiBalanceBoardExample {

    public static void main(String[] args) {
        // Initialiser WiiUseJ
        WiiUseApiManager wiiUseApiManager = WiiUseApiManager.getInstance();

        // Obtenir les Wiimotes connectées
        Wiimote[] wiimotes = wiiUseApiManager.getWiimotes();

        if (wiimotes.length == 0) {
            System.out.println("Aucune Wiimote trouvée.");
            return;
        }

        Wiimote wiimote = wiimotes[0];

        // Ajouter un écouteur pour les événements de la Wiimote
        wiimote.addWiiMoteListener(new WiimoteListener() {
            @Override
            public void onBalanceBoardData(BalanceBoardData data) {
                // Lire les données de la balance board
                System.out.println("Poids total: " + data.getWeightKg() + " kg");
                System.out.println("Centre de gravité: (" + data.getCopX() + ", " + data.getCopY() + ")");
            }
        });

        // Activer la balance board
        wiimote.activateBalanceBoard();

        // Garder le programme en cours d'exécution
        try {
            Thread.sleep(60000); // Exécuter pendant 60 secondes
        } catch (InterruptedException e) {
            e.printStackTrace();
        }

        // Désactiver la balance board
        wiimote.deactivateBalanceBoard();
    }
}
