# Measure: live values and stable weight

Connect a board first (see [Connecting the board](connection.md)), then open **Measure**.

BalanceLab is compatible with the Wii Balance Board. BalanceLab is not affiliated with, endorsed or sponsored by Nintendo. Wii and Wii Balance Board are trademarks of Nintendo.

- **Total weight**, with its quality flag (Complete, Noisy, Interrupted, Low battery, Clipped or Overload). With the simulator, a "Simulated data" label is shown too.
  - **Measuring…**: the value is live and still changing.
  - **Stable**: the person has stood still for one second. The value is locked on the average of that second. It unlocks when the person moves or steps off.
  - **Board empty**: 5 kg or less. Nothing locks.
- **Unit**: kilograms or pounds. The choice is remembered.
- **Tare**: sets the total and the sensors to zero, for example with a mat on the board. The board must be empty (5 kg at most) and still for one second. **Clear tare** removes it. A new connection starts without a tare. The tare does not change the centre of pressure.
- **Centre of pressure**: the dot on the board drawing, with a short trail of the last second. The front of the board (the power-button side) is at the top. The text under the drawing gives x (+ to the right) and y (+ to the front) in millimetres from the centre. There is no dot when the load is too light.
- **Sensors**: the load on each of the four corners, in the chosen unit.
- **Indicators**: connection, battery, packet loss and the number of gaps over 50 ms between reports.

## Record and replay

- **Record** starts a recording of the raw board reports. **Stop** ends it. You can move to another screen meanwhile.
- **Save the recording** writes a `.blrec` file. The desktop app asks where; the web version downloads it. The recording stays only in memory until then, so BalanceLab warns before the page closes. **Discard** asks for a confirmation.
- If the file cannot be saved, for example on a full disk, the recording stays in memory. Use **Export it now** to save it to another folder or drive.
- If the connection is lost during the recording, the file is marked **Interrupted**, and it still is when you replay it.
- To replay a file, choose **Replay** in [Connection](connection.md), then open **Measure**. You can pause, play, and change the speed (0.5× to 4×). The speed changes only the display: the values are the same.

The file holds the reports, the board's calibration, the date and the board's name. It does not hold a patient's name or the board's Bluetooth address. If the values can be linked to a person, treat the file as health data.

The values are indicative. "Stable" means that the reading is steady, not that it is exact. The board is a research-grade sensor (about ±9 N, PRT-16) and samples irregularly (PRT-15).

In the web demo the simulator carries a fixed synthetic load of 74 kg; it is not a recording of a person.

## Simulator controls

In the web demo and in the desktop app's development mode, the Measure screen also shows the simulator controls when the simulator is connected. They are hidden in production desktop builds.

- **Scenario**: the demo (a still 74 kg load) or one of the simulator's scenarios.
- **Seed**: the seed in use is shown under the controls. Type a seed and press **Restart with this seed** to replay the same run.
- **Sliders**: mass, sway, COP x and y, noise and battery.
- **Buttons**: step on, step off, press the front button and drop the connection.

All values from the simulator are synthetic.

BalanceLab is not a medical device. It is a support tool for assessment and rehabilitation and does not provide any diagnosis.
