/**
 * Bluetooth direct (`bt-hid`) on the desktop app: the `BtHidTransport` of
 * `@balancelab/transport` wired to the Tauri commands of issue #57
 * (`transport_open` with an event `Channel`, `transport_send`, `transport_close`).
 */
import {
  BtHidTransport,
  createTauriBtHidBridge,
  type BtHidOptions,
  type TauriApi,
} from '@balancelab/transport';
import { Channel, invoke } from '@tauri-apps/api/core';

/** The two Tauri calls the bridge needs. */
export const tauriApi: TauriApi = {
  invoke: (command, args) => invoke(command, args),
  channel: (onMessage) => {
    const channel = new Channel<unknown>();
    channel.onmessage = onMessage;
    return channel;
  },
};

/**
 * A transport for one board. `id` is the board address on macOS or the HID
 * path on Windows, as `bt_scan` / `bt_pair` gave it; it is also shown as the
 * board address in `info` unless `boardAddress` is given.
 */
export function createBtHidTransport(
  options: BtHidOptions,
  api: TauriApi = tauriApi,
): BtHidTransport {
  return new BtHidTransport(createTauriBtHidBridge(api), {
    boardAddress: options.id,
    ...options,
  });
}
