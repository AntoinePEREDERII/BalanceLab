# Diagnostics (developer setting)

The Diagnostics screen shows raw values from the board, as received. It is meant for the hardware test day (`docs/hardware/test-plan-j21.md`, step MEA-9) and is not needed for everyday use. The values are not interpreted, and the screen shows no personal data.

Turn it on in **Settings**, under **Experimental**: **Developer: show the Diagnostics screen**. It then appears in the menu.

- **Reporting mode (PRT-09):** 0x34 (19 extension bytes, the default) or 0x32 (8 extension bytes). Changing it connects to the board again: a recording in progress stops and waits, unsaved, until you save or discard it, and the new connection is not recorded until then. A recording plays in the mode it was recorded in.
- **Live values:**
  - the connection state;
  - the ID of the last data report and the number of reports received;
  - the battery byte (PRT-20) and the temperature byte (PRT-19), which only 0x34 carries;
  - the last status report (PRT-26). **Request a status report** asks the board for a new one.
- **Board:**
  - the extension ID (PRT-04);
  - the calibration block (PRT-05) and the reference temperature bytes, in hex, as read;
  - where the calibration in use came from.
- **Connection path:**
  - the adapter;
  - with the BalanceLab Link, its answer to the handshake (protocol version, firmware, Link address, capabilities);
  - with Bluetooth direct, the output method that worked.

BalanceLab is not a medical device. It is a support tool for assessment and rehabilitation and does not provide any diagnosis.
