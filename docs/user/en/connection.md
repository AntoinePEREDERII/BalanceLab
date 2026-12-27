# Connecting the board

Open **Connection** in the menu. The screen lists the ways BalanceLab can reach the board, in this order:

1. **BalanceLab Link** (recommended): the USB dongle that bridges the board. It works the same on every computer.
2. **Bluetooth direct**: the computer's own Bluetooth, once the board is paired. Desktop app only.
3. **Simulator**: a virtual board with simulated values, to try BalanceLab without a board.
4. **Replay**: plays back a `.blrec` recording. Choose the file, then **Connect**.

A path that cannot be used here says why, for example "Available in the desktop app". In this version, the web demo reaches the Link through Web Serial in Chrome and Edge: **Connect** asks you to pick its serial port, then waits for the paired board. In the desktop app, the Link card lists the serial ports: the one that looks like a Link (CP210x, CH340, CH9102 or FTDI chip) comes first and is chosen for you. Pick another one if needed, or **Refresh the ports** after plugging the Link in. Bluetooth direct is not wired yet. The simulator and replay work everywhere.

The web demo starts on the simulator. Choosing another way replaces it, and **Disconnect** stops it until the page is reloaded.

BalanceLab is compatible with the Wii Balance Board. BalanceLab is not affiliated with, endorsed or sponsored by Nintendo. Wii and Wii Balance Board are trademarks of Nintendo.

## Board status

Once connected, **Board status** shows the path, the adapter, the Link firmware version (Link only) and the battery. With the simulator it also says that the data is simulated.

If the connection is lost, the status reads "Connection lost. Reconnecting…" and BalanceLab retries on its own. Recordings made during the loss are marked **interrupted**.

## Recording the connection

Turn on **Record from the start of the connection** before you connect. The recording then also holds how the board connects, which helps to find out why a connection fails. If the connection fails or you cancel it, the recording stays on this screen: save it or discard it before the next try, otherwise the next connection is not recorded. If no board was reached at all, there is nothing to save.

The option is off each time BalanceLab starts, and it does not apply to a replay. See [Measure](measure.md) for saving and replaying.

## When something goes wrong

| Message | What to do |
|---|---|
| The Link's port is in use | Another program holds the serial port (serial monitor, Arduino IDE, esptool). Close it, then **Try again**. |
| BalanceLab Link not found | Plug the Link into a USB port, wait a few seconds, then **Try again**. Try another cable or port. |
| The Link firmware is too old | **Update the Link firmware** opens the web flasher in your language (in the system browser in the desktop app). Flash the Link, then connect again. |
| BalanceLab needs an update | The Link has a newer firmware than this version of BalanceLab understands. **Download the latest BalanceLab** opens the releases page. |
| The board does not answer | Check the batteries and that the board is on. Press its SYNC button, then **Try again** right away, or use the Link. |
| This device is not a balance board | Switch off other controllers nearby, then **Try again**. |
| Measurements are blocked | The board's calibration could not be read and none is saved for it. Switch the board off and on, then **Try again**. |
| This recording cannot be read | The file is not a valid `.blrec` recording. Choose another file. |

BalanceLab is not a medical device. It is a support tool for assessment and rehabilitation and does not provide any diagnosis.
