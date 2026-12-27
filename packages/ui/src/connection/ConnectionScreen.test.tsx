import type { TransportInfo } from '@balancelab/transport';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createStore } from 'zustand/vanilla';
import { OpenExternalContext } from '../app/externalLinks.ts';
import { createI18n, type Language } from '../i18n/index.ts';
import type { ConnectionState, ConnectionStore } from './connection.ts';
import { ConnectionContext } from './connectionContext.ts';
import { ConnectionScreen } from './ConnectionScreen.tsx';
import type { ConnectionPath, PathId } from './paths.ts';
import { CONNECTION_PROBLEMS } from './problems.ts';
import { createRecordingStore } from '../recording/recording.ts';
import { RecordingContext } from '../recording/recordingContext.ts';

afterEach(cleanup);

const unusable = () => {
  throw new Error('not used in screen tests');
};
const PATHS: ConnectionPath[] = [
  { id: 'simulator', availability: { available: true }, createTransport: unusable },
  {
    id: 'link',
    availability: { available: false, reason: 'browser-unsupported' },
    createTransport: unusable,
  },
  { id: 'replay', availability: { available: true }, needsFile: true, createTransport: unusable },
  {
    id: 'bluetooth',
    availability: { available: false, reason: 'desktop-only' },
    createTransport: unusable,
  },
];

/** A store the test sets by hand: the screen only reads it and calls its actions. */
function fakeStore(initial: Partial<ConnectionState> = {}) {
  const connect = vi.fn<(id: PathId, file?: Blob) => Promise<void>>(() => Promise.resolve());
  const disconnect = vi.fn(() => Promise.resolve());
  const store: ConnectionStore = createStore<ConnectionState>()(() => ({
    pathId: null,
    phase: 'idle',
    problem: null,
    info: null,
    lowBattery: null,
    interrupted: false,
    session: null,
    recorder: null,
    replay: null,
    transport: null,
    dataMode: 0x34,
    setDataMode: () => Promise.resolve(),
    connect,
    disconnect,
    restart: () => Promise.resolve(),
    ...initial,
  }));
  return { store, connect, disconnect };
}

function renderScreen(
  store: ConnectionStore,
  language: Language = 'en',
  paths: ConnectionPath[] = PATHS,
  openExternal: ((url: string) => void) | null = null,
) {
  const recording = createRecordingStore({
    connection: store,
    saveFile: () => Promise.resolve('saved'),
    appVersion: 'test',
  });
  render(
    <I18nextProvider i18n={createI18n(language)}>
      <OpenExternalContext value={openExternal}>
        <ConnectionContext value={{ store, paths }}>
          <RecordingContext value={recording}>
            <ConnectionScreen />
          </RecordingContext>
        </ConnectionContext>
      </OpenExternalContext>
    </I18nextProvider>,
  );
  return recording;
}

const pathCard = (name: string) => screen.getByRole('region', { name });

describe('<ConnectionScreen/>', () => {
  it('lists the paths in spec §7.1 order, the Link first and recommended', () => {
    const { store } = fakeStore();
    renderScreen(store);
    const names = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(names).toEqual(['BalanceLab Link', 'Bluetooth direct', 'Simulator', 'Replay']);
    expect(pathCard('BalanceLab Link').textContent).toContain('Recommended');
  });

  it('says why a path is unavailable and offers no connect button for it', () => {
    const { store } = fakeStore();
    renderScreen(store);
    const link = pathCard('BalanceLab Link');
    expect(link.textContent).toContain('This browser cannot use it.');
    expect(link.querySelector('button')).toBeNull();
    expect(pathCard('Bluetooth direct').textContent).toContain('Available in the desktop app.');
  });

  it('connects through the chosen path', () => {
    const { store, connect } = fakeStore();
    renderScreen(store);
    fireEvent.click(screen.getByRole('button', { name: 'Connect: Simulator' }));
    expect(connect).toHaveBeenCalledWith('simulator', undefined);
  });

  it('replay asks for a file first, then passes it', () => {
    const { store, connect } = fakeStore();
    renderScreen(store);
    const button = screen.getByRole<HTMLButtonElement>('button', { name: 'Connect: Replay' });
    expect(button.disabled).toBe(true);
    const file = new File(['{}'], 'session.blrec');
    fireEvent.change(screen.getByLabelText('Recording (.blrec)'), { target: { files: [file] } });
    expect(button.disabled).toBe(false);
    fireEvent.click(button);
    expect(connect).toHaveBeenCalledWith('replay', file);
  });

  it('shows the board status: path, adapter, firmware and battery, and simulated data', () => {
    const info: TransportInfo = { adapter: 'Simulator', boardAddress: '02:00:00:00:00:01' };
    const { store, disconnect } = fakeStore({
      pathId: 'simulator',
      phase: 'streaming',
      info,
      lowBattery: false,
    });
    renderScreen(store);
    const status = screen.getByRole('region', { name: 'Board status' });
    expect(status.textContent).toContain('Connected');
    expect(status.textContent).toContain('Simulator');
    expect(status.textContent).toContain('OK');
    expect(status.textContent).toContain('Simulated data: no real board is connected.');
    // No transport internals beyond what helps (#21): no board address.
    expect(status.textContent).not.toContain('02:00:00:00:00:01');
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
    expect(disconnect).toHaveBeenCalledOnce();
  });

  it('shows the Link firmware version, a low battery and an interrupted session', () => {
    const { store } = fakeStore({
      pathId: 'link',
      phase: 'reconnecting',
      info: { adapter: 'BalanceLab Link', firmwareVersion: '0.1.0' },
      lowBattery: true,
      interrupted: true,
    });
    renderScreen(store);
    const status = screen.getByRole('region', { name: 'Board status' });
    expect(screen.getByRole('status').textContent).toBe('Connection lost. Reconnecting…');
    expect(status.textContent).toContain('0.1.0');
    expect(status.textContent).toContain('Low. Replace the batteries soon.');
    expect(status.textContent).toContain('marked interrupted');
    expect(status.textContent).not.toContain('Simulated data');
  });

  it.each(CONNECTION_PROBLEMS)(
    'problem %s has a title, a body and an action in EN and FR',
    (problem) => {
      for (const language of ['en', 'fr'] as const) {
        const { store } = fakeStore({ pathId: 'link', phase: 'failed', problem });
        renderScreen(store, language);
        const alert = screen.getByRole('alert');
        const title = alert.querySelector('h2')?.textContent ?? '';
        expect(title).not.toBe('');
        expect(title).not.toMatch(/^connection\./);
        expect(alert.querySelector('p')?.textContent).not.toMatch(/^connection\./);
        expect(alert.querySelectorAll('a, button').length).toBeGreaterThan(0);
        cleanup();
      }
    },
  );

  it('board not answering: SYNC instructions, retry on the same path, and the Link', () => {
    const paths: ConnectionPath[] = [
      { id: 'link', availability: { available: true }, createTransport: unusable },
      { id: 'bluetooth', availability: { available: true }, createTransport: unusable },
    ];
    const { store, connect } = fakeStore({
      pathId: 'bluetooth',
      phase: 'failed',
      problem: 'board-not-answering',
    });
    renderScreen(store, 'en', paths);
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('SYNC');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(connect).toHaveBeenLastCalledWith('bluetooth', undefined);
    fireEvent.click(screen.getByRole('button', { name: 'Use the BalanceLab Link' }));
    expect(connect).toHaveBeenLastCalledWith('link', undefined);
  });

  it('an outdated Link firmware links to the web flasher in the app language (#96)', () => {
    const { store } = fakeStore({
      pathId: 'link',
      phase: 'failed',
      problem: 'link-firmware-outdated',
    });
    renderScreen(store, 'fr');
    const link = screen.getByRole('link', { name: 'Mettre à jour le firmware du Link' });
    expect(link.getAttribute('href')).toBe(
      'https://antoineperederii.github.io/BalanceLab/flasher.html?lang=fr',
    );
    expect(link.getAttribute('target')).toBe('_blank');
    cleanup();
    renderScreen(store, 'en');
    expect(
      screen.getByRole('link', { name: 'Update the Link firmware' }).getAttribute('href'),
    ).toBe('https://antoineperederii.github.io/BalanceLab/flasher.html?lang=en');
  });

  it('opens the web flasher through the shell when it can open links itself (desktop)', () => {
    const { store } = fakeStore({
      pathId: 'link',
      phase: 'failed',
      problem: 'link-firmware-outdated',
    });
    const openExternal = vi.fn<(url: string) => void>();
    renderScreen(store, 'en', PATHS, openExternal);
    const link = screen.getByRole('link', { name: 'Update the Link firmware' });
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    link.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    expect(openExternal).toHaveBeenCalledWith(
      'https://antoineperederii.github.io/BalanceLab/flasher.html?lang=en',
    );
  });

  it('a Link newer than the app asks to update BalanceLab, not the firmware (#96)', () => {
    const { store } = fakeStore({ pathId: 'link', phase: 'failed', problem: 'link-app-outdated' });
    renderScreen(store);
    const alert = screen.getByRole('alert');
    expect(alert.querySelector('h2')?.textContent).toBe('BalanceLab needs an update');
    expect(screen.queryByRole('link', { name: 'Update the Link firmware' })).toBeNull();
    expect(
      screen.getByRole('link', { name: 'Download the latest BalanceLab' }).getAttribute('href'),
    ).toBe('https://github.com/AntoinePEREDERII/BalanceLab/releases');
  });

  it('lets the person choose the Link serial port, the Link bridge first (#117)', async () => {
    const { store, connect } = fakeStore();
    const listChoices = vi.fn(() =>
      Promise.resolve([
        { id: '/dev/ttyS0', label: 'ttyS0' },
        { id: '/dev/ttyUSB0', label: 'USB Serial (CH340)', recommended: true },
      ]),
    );
    const link: ConnectionPath = {
      id: 'link',
      availability: { available: true },
      listChoices,
      createTransport: unusable,
    };
    renderScreen(store, 'en', [link, ...PATHS.filter((p) => p.id !== 'link')]);
    const select = await screen.findByRole<HTMLSelectElement>('combobox', { name: 'Serial port' });
    expect(select.value).toBe('/dev/ttyUSB0');
    expect([...select.options].map((o) => o.textContent)).toEqual([
      'USB Serial (CH340) · likely the Link',
      'ttyS0',
    ]);
    fireEvent.change(select, { target: { value: '/dev/ttyS0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Connect: BalanceLab Link' }));
    expect(connect).toHaveBeenLastCalledWith('link', undefined, '/dev/ttyS0');
    fireEvent.click(screen.getByRole('button', { name: 'Refresh the ports' }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(listChoices).toHaveBeenCalledTimes(2);
  });

  it('says when no serial port is there, and still lets the person try (#117)', async () => {
    const { store, connect } = fakeStore();
    const link: ConnectionPath = {
      id: 'link',
      availability: { available: true },
      listChoices: () => Promise.resolve([]),
      createTransport: unusable,
    };
    renderScreen(store, 'fr', [link, ...PATHS.filter((p) => p.id !== 'link')]);
    expect(await screen.findByText('Aucun port série trouvé. Branchez le Link.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Connecter: BalanceLab Link' }));
    expect(connect).toHaveBeenLastCalledWith('link', undefined);
  });

  it('says when the port list cannot be read, with the reason (#125 review)', async () => {
    const { store } = fakeStore();
    const link: ConnectionPath = {
      id: 'link',
      availability: { available: true },
      listChoices: () => Promise.reject(new Error('udev: permission denied')),
      createTransport: unusable,
    };
    renderScreen(store, 'en', [link, ...PATHS.filter((p) => p.id !== 'link')]);
    expect(await screen.findByText('BalanceLab could not read the serial ports.')).toBeTruthy();
    expect(screen.getByText('udev: permission denied')).toBeTruthy();
    expect(screen.queryByText('No serial port found. Plug the Link in.')).toBeNull();
  });

  it('follows the store live', () => {
    const { store } = fakeStore();
    renderScreen(store);
    expect(screen.getByRole('status').textContent).toBe('Not connected');
    act(() => {
      store.setState({ pathId: 'simulator', phase: 'connecting' });
    });
    expect(screen.getByRole('status').textContent).toBe('Connecting…');
    const button = screen.getByRole<HTMLButtonElement>('button', { name: 'Connect: Simulator' });
    expect(button.disabled).toBe(true);
  });
});

describe('<ConnectionScreen/> recording the connection (#126)', () => {
  const option = () =>
    screen.getByRole('switch', { name: 'Record from the start of the connection' });

  it('is off, with no recording card, until it is turned on', () => {
    const recording = renderScreen(fakeStore().store);
    expect((option() as HTMLInputElement).checked).toBe(false);
    expect(screen.queryByRole('region', { name: 'Recording' })).toBeNull();
    fireEvent.click(option());
    expect(recording.getState().fromStart).toBe(true);
    expect((option() as HTMLInputElement).checked).toBe(true);
  });

  it('offers to save what is left, and says that the next connection is not recorded', () => {
    const recording = renderScreen(fakeStore().store);
    fireEvent.click(option());
    act(() => {
      recording.setState({ status: 'unsaved' });
    });
    expect(screen.getByText(/^The next connection will not be recorded/)).toBeDefined();
    expect(screen.getByRole('button', { name: 'Save the recording' })).toBeDefined();
    act(() => {
      recording.setState({ status: 'saved' });
    });
    expect(screen.queryByText(/^The next connection will not be recorded/)).toBeNull();
  });
});
