# Measure: live values

Connect a board first (see [Connecting the board](connection.md)), then open **Measure**.

BalanceLab is compatible with the Wii Balance Board. BalanceLab is not affiliated with, endorsed or sponsored by Nintendo. Wii and Wii Balance Board are trademarks of Nintendo.

- **Total weight**, with its quality flag (Complete, Interrupted, Low battery, Clipped or Overload). With the simulator, a "Simulated data" label is shown too.
- **Centre of pressure**: the dot on the board drawing, with a short trail of the last second. The front of the board (the power-button side) is at the top. The text under the drawing gives x (+ to the right) and y (+ to the front) in millimetres from the centre. There is no dot when the load is too light.
- **Sensors**: the load on each of the four corners, in kilograms.
- **Indicators**: connection, battery, packet loss and the number of gaps over 50 ms between reports.

The values are indicative. The board is a research-grade sensor (about ±9 N, PRT-16) and samples irregularly (PRT-15).

In the web demo the simulator carries a fixed synthetic load of 74 kg; it is not a recording of a person.

## Simulator controls

In the web demo and in the desktop app's development mode, the Measure screen also shows the simulator controls when the simulator is connected. They are hidden in production desktop builds.

- **Scenario**: the demo (a still 74 kg load) or one of the simulator's scenarios.
- **Seed**: the seed in use is shown under the controls. Type a seed and press **Restart with this seed** to replay the same run.
- **Sliders**: mass, sway, COP x and y, noise and battery.
- **Buttons**: step on, step off, press the front button and drop the connection.

All values from the simulator are synthetic.

BalanceLab is not a medical device. It is a support tool for assessment and rehabilitation and does not provide any diagnosis.
