/**
 * The pairing assistant (#68) on the desktop app (issue #86): a `PairingBridge`
 * on `bt_pair` and its `onStep` channel, then the board it paired opened as a
 * `bt-hid` transport (#83). Command shapes are those fixed on issue #57.
 */
import type { BtHidTransport, TauriApi } from '@balancelab/transport';
import type { PairingBridge, PairingOptions, PairingOutcome, PairingStep } from '@balancelab/ui';
import { createBtHidTransport, tauriApi } from './bt-hid.ts';
import type { BtDevice, NativeError, PairingResult } from './native.ts';

/**
 * What `bt_pair` returns, with the fields of #84: the HID path (Windows) and the
 * board address. Optional here until #84 lands in `native.ts`.
 */
export type PairedResult = PairingResult & { hidPath?: string; address?: string };

/** The board to open after pairing: the HID path on Windows, the address on macOS. */
export interface PairedBoard {
  id: string;
  address?: string;
}

export interface DesktopPairingOptions {
  os: 'macos' | 'windows' | 'linux';
  /** The experimental macOS path; off by default (ADR-0005). */
  macosBluetoothDirect?: boolean;
  api?: TauriApi;
}

export interface DesktopPairing {
  /** For `<PairingAssistant bridge={…}>`. */
  readonly bridge: PairingBridge;
  /** The board of the last successful pairing, if it can be opened. */
  pairedBoard(): PairedBoard | undefined;
  /** A `bt-hid` transport for the paired board; throws when there is none. */
  openTransport(): BtHidTransport;
}

function abortError(): DOMException {
  return new DOMException('Pairing cancelled', 'AbortError');
}

const boardNotFound: NativeError = {
  kind: 'bluetooth',
  command: 'bt_scan',
  remedy: 'retryWithSync',
  message: 'No balance board in the Bluetooth scan',
  failure: 'board-not-found',
};

export function createDesktopPairing(options: DesktopPairingOptions): DesktopPairing {
  const api = options.api ?? tauriApi;
  const macosBluetoothDirect = options.macosBluetoothDirect ?? false;
  let paired: PairedBoard | undefined;

  /** The macOS path needs the board address. */
  async function scanForBoard(onStep: (step: PairingStep) => void): Promise<string> {
    onStep({ step: 'scanning', round: 1 });
    const devices = await api.invoke<BtDevice[]>('bt_scan', { macosBluetoothDirect });
    const board = devices.find((device) => device.kind === 'board');
    // A `NativeError` is a plain object, as the Rust side sends it; the assistant reads it so.
    // eslint-disable-next-line @typescript-eslint/only-throw-error
    if (!board) throw boardNotFound;
    return board.address;
  }

  async function run({ onStep, signal }: PairingOptions): Promise<PairingOutcome> {
    // A function, so that the checks after each `await` are not narrowed away.
    const cancelled = () => signal.aborted;
    const forward = (step: PairingStep) => {
      if (!cancelled()) onStep(step);
    };
    // Windows finds the board itself (`Pairer`), so it starts pairing at once.
    const address = options.os === 'macos' ? await scanForBoard(forward) : '';
    if (cancelled()) throw abortError();
    const result = await api.invoke<PairedResult>('bt_pair', {
      address,
      macosBluetoothDirect,
      onStep: api.channel((message) => {
        forward(message as PairingStep);
      }),
    });
    if (cancelled()) throw abortError();
    const id = options.os === 'macos' ? address : result.hidPath;
    // The address comes from the scan on macOS, from `bt_pair` on Windows (#84).
    const boardAddress = options.os === 'macos' ? address : result.address;
    paired = id ? { id, ...(boardAddress ? { address: boardAddress } : {}) } : undefined;
    return {
      pinSource: result.pinSource,
      authAttempts: result.authAttempts,
      diagnostics: result.diagnostics,
    };
  }

  const bridge: PairingBridge = {
    pair(pairingOptions) {
      const { signal } = pairingOptions;
      paired = undefined;
      if (signal.aborted) return Promise.reject(abortError());
      return new Promise<PairingOutcome>((resolve, reject) => {
        const onAbort = () => {
          reject(abortError());
          // #85. Builds without the command reject it; the native sequence then runs to its end.
          api.invoke('bt_pair_cancel').catch(() => undefined);
        };
        signal.addEventListener('abort', onAbort, { once: true });
        run(pairingOptions).then(
          (outcome) => {
            signal.removeEventListener('abort', onAbort);
            resolve(outcome);
          },
          (error: unknown) => {
            signal.removeEventListener('abort', onAbort);
            // Native errors are plain objects (`NativeError`), passed on unchanged.
            // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
            reject(signal.aborted ? abortError() : error);
          },
        );
      });
    },
  };

  return {
    bridge,
    pairedBoard: () => paired,
    openTransport() {
      if (!paired) throw new Error('bt-hid: no paired board to open');
      return createBtHidTransport(
        {
          id: paired.id,
          macosBluetoothDirect,
          os: options.os,
          ...(paired.address ? { boardAddress: paired.address } : {}),
        },
        api,
      );
    },
  };
}
