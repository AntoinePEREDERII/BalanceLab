# Bluetooth direct on macOS (experimental)

On macOS, the **BalanceLab Link** is the recommended way to connect the board. It works on every Mac and needs no system permission. Bluetooth direct connects the board to the Mac's own Bluetooth, without the Link. It is **experimental**: it may not work on your Mac, and it is off by default.

BalanceLab is compatible with the Wii Balance Board. BalanceLab is not affiliated with, endorsed or sponsored by Nintendo. Wii and Wii Balance Board are trademarks of Nintendo.

## Turn it on

1. Open **Settings** in BalanceLab.
2. Under **Experimental**, turn on **Experimental: Bluetooth direct on macOS**.

The option exists only in the macOS desktop app. The web demo cannot use Bluetooth direct.

## Allow Bluetooth access

The first time BalanceLab looks for the board, macOS asks whether BalanceLab may use Bluetooth. Allow it.

If you refused, or no question appeared and BalanceLab says "BalanceLab may not use Bluetooth":

1. Open **System Settings → Privacy & Security → Bluetooth**.
2. Turn on **BalanceLab** in the list.
3. Go back to BalanceLab and try again.

macOS asks the app that you started. Start BalanceLab from the Applications folder, not from Terminal: a copy started from Terminal is judged by Terminal's Bluetooth access instead.

## When it does not work

BalanceLab shows what to do next:

| Message | What to do |
|---|---|
| Bluetooth direct is turned off | Turn the option on in Settings. |
| BalanceLab may not use Bluetooth | Allow it in System Settings → Privacy & Security → Bluetooth. |
| Bluetooth is off | Turn Bluetooth on in the Control Centre or in System Settings → Bluetooth. |
| The board did not answer | Press the board's SYNC button, then try again right away. |
| The connection was lost | BalanceLab reconnects by itself; keep the board on and close to the Mac. |
| Bluetooth direct does not work here | Use the BalanceLab Link. |

Recent versions of macOS may refuse to pair the board through the public Bluetooth interfaces. The first real test is planned on 2027-01-06; this page will say what works after it. Until then, use the Link for any session that matters.

To turn the option off: Settings → Experimental. You can also remove the board from System Settings → Bluetooth.
