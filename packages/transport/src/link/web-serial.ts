/**
 * Web Serial port for the Link (Chrome and Edge on a computer; spec §7.4). Wraps a
 * `SerialPort` from `navigator.serial` as a {@link LinkPort}. Only the members used
 * here are typed, so the package needs no DOM serial types and tests can pass a fake.
 */
import { LINK_BAUD_RATE, LINK_USB_BRIDGES, type LinkPort } from './link-port.ts';

/** The part of the Web Serial `SerialPort` that the Link needs. */
export interface WebSerialPortLike {
  open(options: {
    baudRate: number;
    dataBits?: number;
    stopBits?: number;
    parity?: string;
    bufferSize?: number;
  }): Promise<void>;
  close(): Promise<void>;
  readonly readable: ReadableStream<Uint8Array> | null;
  readonly writable: WritableStream<Uint8Array> | null;
  getInfo?(): { usbVendorId?: number; usbProductId?: number };
}

/** The part of `navigator.serial` used to pick a port. */
export interface WebSerialLike {
  requestPort(options?: {
    filters?: { usbVendorId: number; usbProductId?: number }[];
  }): Promise<WebSerialPortLike>;
}

/**
 * Asks the user for the Link's port. The browser lists the known USB-to-UART bridges
 * (CP210x, CH340, CH9102, FTDI). Must run in a user gesture (a click).
 */
export function requestLinkPort(serial: WebSerialLike): Promise<WebSerialPortLike> {
  return serial.requestPort({
    filters: LINK_USB_BRIDGES.map(({ usbVendorId, usbProductId }) => ({
      usbVendorId,
      usbProductId,
    })),
  });
}

export function createWebSerialPort(port: WebSerialPortLike): LinkPort {
  const dataListeners = new Set<(bytes: Uint8Array) => void>();
  const lostListeners = new Set<(error: unknown) => void>();
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  let writer: WritableStreamDefaultWriter<Uint8Array> | undefined;
  let open = false;
  let closing: Promise<void> | undefined;

  const pump = async (r: ReadableStreamDefaultReader<Uint8Array>) => {
    let lost: unknown;
    try {
      for (;;) {
        const { value, done } = await r.read();
        if (done) break;
        if (value.length > 0) for (const l of [...dataListeners]) l(value);
      }
      lost = new Error('the serial port closed');
    } catch (error) {
      lost = error;
    }
    if (open && closing === undefined) {
      open = false;
      for (const l of [...lostListeners]) l(lost);
      await release().catch(() => undefined);
    }
  };

  const release = async () => {
    const r = reader;
    const w = writer;
    reader = undefined;
    writer = undefined;
    await r?.cancel().catch(() => undefined);
    r?.releaseLock();
    await w?.close().catch(() => undefined);
    w?.releaseLock();
    await port.close().catch(() => undefined);
  };

  return {
    async open() {
      if (open) return;
      await port.open({
        baudRate: LINK_BAUD_RATE,
        dataBits: 8,
        stopBits: 1,
        parity: 'none',
        bufferSize: 8192,
      });
      if (port.readable === null || port.writable === null) {
        await port.close().catch(() => undefined);
        throw new Error('the serial port has no streams');
      }
      reader = port.readable.getReader();
      writer = port.writable.getWriter();
      open = true;
      closing = undefined;
      void pump(reader);
    },
    async write(bytes) {
      if (!open || writer === undefined) throw new Error('the serial port is not open');
      await writer.write(bytes);
    },
    onData(listener) {
      dataListeners.add(listener);
      return () => dataListeners.delete(listener);
    },
    onLost(listener) {
      lostListeners.add(listener);
      return () => lostListeners.delete(listener);
    },
    async close() {
      if (!open) return;
      open = false;
      closing = release();
      await closing;
    },
  };
}
