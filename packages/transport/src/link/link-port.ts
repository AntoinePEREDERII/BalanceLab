/**
 * A byte pipe to a BalanceLab Link: a serial port opened at 921600 baud, 8N1
 * (docs/link/serial-protocol.md §1). The Link adapters frame and parse the
 * bytes; a port only moves them. Implementations: Web Serial
 * (`createWebSerialPort`), the desktop app's native layer (Tauri), and the
 * in-memory virtual Link in tests.
 */
export interface LinkPort {
  /** Opens the port. Rejects when it cannot (missing, busy, no permission). */
  open(signal?: AbortSignal): Promise<void>;
  write(bytes: Uint8Array): Promise<void>;
  /** Bytes from the Link, in whatever chunks the port delivers. */
  onData(listener: (bytes: Uint8Array) => void): () => void;
  /** The port went away while open: unplugged, or an I/O error. Not called after `close`. */
  onLost(listener: (error: unknown) => void): () => void;
  /**
   * Notes from the native side about how the port was set up, for diagnostics:
   * for example that it refused 921600 baud and was opened without a speed.
   * Optional: Web Serial has none.
   */
  onNotice?(listener: (text: string) => void): () => void;
  /** Closes the port. Idempotent. */
  close(): Promise<void>;
}

/** Serial speed of the Link (serial-protocol.md §1). */
export const LINK_BAUD_RATE = 921_600;

/**
 * USB-to-UART bridges found on original-ESP32 boards, by USB vendor and product ID.
 * The values are the chip makers' published IDs: Silicon Labs CP210x, WCH CH340 and
 * CH9102, FTDI FT232R/FT2232/FT232H/FT231X. The list only sorts ports: any port can
 * still be chosen by hand.
 */
export const LINK_USB_BRIDGES = [
  { usbVendorId: 0x10c4, usbProductId: 0xea60, chip: 'CP210x' },
  { usbVendorId: 0x1a86, usbProductId: 0x7523, chip: 'CH340' },
  { usbVendorId: 0x1a86, usbProductId: 0x55d4, chip: 'CH9102' },
  { usbVendorId: 0x0403, usbProductId: 0x6001, chip: 'FT232R' },
  { usbVendorId: 0x0403, usbProductId: 0x6010, chip: 'FT2232' },
  { usbVendorId: 0x0403, usbProductId: 0x6014, chip: 'FT232H' },
  { usbVendorId: 0x0403, usbProductId: 0x6015, chip: 'FT231X' },
] as const;

/** The bridge chip of a USB serial port, or undefined when it is not a known one. */
export function linkUsbBridge(usbVendorId?: number, usbProductId?: number): string | undefined {
  return LINK_USB_BRIDGES.find(
    (b) => b.usbVendorId === usbVendorId && b.usbProductId === usbProductId,
  )?.chip;
}

/** One event of the desktop app's `transport_open` channel, kind `link-serial`. */
export type TauriSerialEvent =
  | { type: 'data'; bytes: number[] }
  | { type: 'lost'; error: unknown }
  | { type: 'notice'; message: string };

/** What {@link createTauriLinkPort} needs from `@tauri-apps/api/core`. */
export interface TauriSerialApi {
  invoke<T>(command: string, args?: Record<string, unknown>): Promise<T>;
  /** Builds a Tauri `Channel` whose messages go to `onMessage`. */
  channel(onMessage: (message: unknown) => void): unknown;
}

/** A serial port as the desktop app's `transport_list` returns it. */
export interface TauriSerialPortEntry {
  kind: 'link-serial';
  /** Port path, to open. */
  id: string;
  label: string;
  usbVendorId?: number;
  usbProductId?: number;
  /** Known USB-to-UART bridge: a likely Link. */
  bridge?: string;
}

/** The desktop app's serial ports, known Link bridges first (`transport_list`). */
export function listTauriSerialPorts(api: TauriSerialApi): Promise<TauriSerialPortEntry[]> {
  return api.invoke<TauriSerialPortEntry[]>('transport_list');
}

/**
 * A {@link LinkPort} on the desktop app's native serial layer: the commands
 * `transport_open`, `transport_send` and `transport_close` with kind `link-serial`.
 * The native side only moves bytes; the Link session frames them.
 */
export function createTauriLinkPort(api: TauriSerialApi, path: string): LinkPort {
  const dataListeners = new Set<(bytes: Uint8Array) => void>();
  const lostListeners = new Set<(error: unknown) => void>();
  const noticeListeners = new Set<(text: string) => void>();
  let session = 0;
  let open = false;
  return {
    async open() {
      const current = ++session;
      await api.invoke('transport_open', {
        kind: 'link-serial',
        id: path,
        onEvent: api.channel((message) => {
          if (current !== session) return;
          const event = message as TauriSerialEvent;
          if (event.type === 'data') {
            const bytes = Uint8Array.from(event.bytes);
            for (const l of [...dataListeners]) l(bytes);
          } else if (event.type === 'notice') {
            for (const l of [...noticeListeners]) l(event.message);
          } else {
            open = false;
            for (const l of [...lostListeners]) l(event.error);
            void api.invoke('transport_close', { id: path }).catch(() => undefined);
          }
        }),
      });
      open = true;
    },
    async write(bytes) {
      if (!open) throw new Error('the serial port is not open');
      await api.invoke('transport_send', { id: path, bytes: Array.from(bytes) });
    },
    onData(listener) {
      dataListeners.add(listener);
      return () => dataListeners.delete(listener);
    },
    onLost(listener) {
      lostListeners.add(listener);
      return () => lostListeners.delete(listener);
    },
    onNotice(listener) {
      noticeListeners.add(listener);
      return () => noticeListeners.delete(listener);
    },
    async close() {
      if (!open) return;
      open = false;
      session++;
      await api.invoke('transport_close', { id: path });
    },
  };
}
