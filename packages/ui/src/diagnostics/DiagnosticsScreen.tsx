/**
 * Diagnostics (#44): the raw values the hardware day (J+21, step MEA-9) needs
 * to settle PRT-08, PRT-09, PRT-19 and PRT-20. Hidden behind a developer
 * setting. Values are shown as received, with no interpretation and no
 * personal data.
 */
import { INPUT_BUTTONS_EXT19, INPUT_BUTTONS_EXT8, type DataMode } from '@balancelab/protocol';
import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { hrefFor } from '../app/router.ts';
import { Button, buttonVariants } from '../components/Button.tsx';
import { Card, CardTitle } from '../components/Card.tsx';
import { SegmentedControl } from '../components/SegmentedControl.tsx';
import { useConnection } from '../connection/connectionContext.ts';
import type { BoardDiagnostics, BoardSession, StatusReading } from '@balancelab/device';
import { hexByte, linkHelloOf, outputMethodOf, toHex } from './boardDiagnostics.ts';

const MODES: readonly DataMode[] = [INPUT_BUTTONS_EXT19, INPUT_BUTTONS_EXT8];

interface LiveBytes {
  batteryRaw: number | null;
  temperatureRaw: number | null;
  frames: number;
}

const NO_BYTES: LiveBytes = { batteryRaw: null, temperatureRaw: null, frames: 0 };

export function DiagnosticsScreen() {
  const { t } = useTranslation();
  const phase = useConnection((s) => s.phase);
  const session = useConnection((s) => s.session);
  const transport = useConnection((s) => s.transport);
  const info = useConnection((s) => s.info);
  const replay = useConnection((s) => s.replay);
  const dataMode = useConnection((s) => s.dataMode);
  const setDataMode = useConnection((s) => s.setDataMode);
  const source = session;
  const { bytes, status, diagnostics } = useDiagnostics(source);
  const [request, setRequest] = useState<'idle' | 'waiting' | 'failed'>('idle');
  const streaming = phase === 'streaming';
  const hello = linkHelloOf(transport);
  const outputMethod = outputMethodOf(transport);

  const requestStatus = () => {
    if (source === null) return;
    setRequest('waiting');
    source.requestStatus().then(
      () => {
        setRequest('idle');
      },
      () => {
        setRequest('failed');
      },
    );
  };

  return (
    <div className="grid max-w-3xl grid-cols-1 gap-6">
      <p className="text-fg-muted">{t('diagnostics.intro')}</p>

      <Card aria-labelledby="diag-mode-title">
        <CardTitle id="diag-mode-title">{t('diagnostics.modeTitle')}</CardTitle>
        <div className="grid gap-3">
          <SegmentedControl
            legend={t('diagnostics.mode')}
            value={hexByte(dataMode)}
            options={MODES.map((mode) => ({
              value: hexByte(mode),
              label: t(`diagnostics.modes.${hexByte(mode)}`),
            }))}
            onChange={(value) => {
              const mode = MODES.find((m) => hexByte(m) === value);
              if (mode !== undefined && replay === null) void setDataMode(mode);
            }}
          />
          <p className="text-sm text-fg-muted">
            {replay === null ? t('diagnostics.modeHint') : t('diagnostics.modeReplay')}
          </p>
        </div>
      </Card>

      {session === null ? (
        <Card aria-labelledby="diag-none-title" className="grid gap-3">
          <h2 id="diag-none-title" className="text-lg font-semibold text-fg">
            {t('diagnostics.noBoardTitle')}
          </h2>
          <p className="text-fg-muted">{t('diagnostics.noBoardBody')}</p>
          <a
            href={hrefFor('connect')}
            className={buttonVariants({ className: 'justify-self-start' })}
          >
            {t('measure.openConnection')}
          </a>
        </Card>
      ) : (
        <>
          <Card aria-labelledby="diag-live-title">
            <CardTitle id="diag-live-title">{t('diagnostics.liveTitle')}</CardTitle>
            <Rows>
              <Row label={t('diagnostics.phase')} testId="diag-phase">
                {t(`diagnostics.phases.${phase}`)}
              </Row>
              <Row label={t('diagnostics.lastReportId')} testId="diag-report-id">
                {orNone(t, diagnostics?.lastDataReportId, hexByte)}
              </Row>
              <Row label={t('diagnostics.frames')} testId="diag-frames">
                {String(bytes.frames)}
              </Row>
              <Row label={t('diagnostics.batteryByte')} testId="diag-battery-byte">
                {bytes.frames === 0 ? t('diagnostics.none') : orMode(t, bytes.batteryRaw)}
              </Row>
              <Row label={t('diagnostics.temperatureByte')} testId="diag-temperature-byte">
                {bytes.frames === 0 ? t('diagnostics.none') : orMode(t, bytes.temperatureRaw)}
              </Row>
              <Row label={t('diagnostics.statusBattery')} testId="diag-status-battery">
                {status === null
                  ? t('diagnostics.none')
                  : t('diagnostics.statusValue', {
                      battery: hexByte(status.battery),
                      low: status.batteryLow ? t('diagnostics.yes') : t('diagnostics.no'),
                    })}
              </Row>
            </Rows>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Button
                variant="secondary"
                onClick={requestStatus}
                disabled={!streaming || source === null || request === 'waiting'}
              >
                {t('diagnostics.requestStatus')}
              </Button>
              {request === 'failed' ? (
                <p role="alert" className="text-sm text-warning">
                  {t('diagnostics.requestFailed')}
                </p>
              ) : null}
            </div>
          </Card>

          <Card aria-labelledby="diag-board-title">
            <CardTitle id="diag-board-title">{t('diagnostics.boardTitle')}</CardTitle>
            <Rows>
              <Row label={t('diagnostics.extensionId')} testId="diag-extension-id">
                <Code>{orNone(t, toHex(diagnostics?.extensionId))}</Code>
              </Row>
              <Row label={t('diagnostics.calibration')} testId="diag-calibration">
                <Code>{orNone(t, toHex(diagnostics?.calibrationBlock))}</Code>
              </Row>
              <Row label={t('diagnostics.reference')} testId="diag-reference">
                <Code>{orNone(t, toHex(diagnostics?.referenceBlock))}</Code>
              </Row>
              <Row label={t('diagnostics.calibrationSource')} testId="diag-calibration-source">
                {diagnostics?.calibrationSource === null || diagnostics === null
                  ? t('diagnostics.none')
                  : t(`diagnostics.sources.${diagnostics.calibrationSource}`)}
              </Row>
            </Rows>
          </Card>

          <Card aria-labelledby="diag-connection-title">
            <CardTitle id="diag-connection-title">{t('diagnostics.connectionTitle')}</CardTitle>
            <Rows>
              <Row label={t('connection.adapter')} testId="diag-adapter">
                {info?.adapter ?? t('diagnostics.none')}
              </Row>
              {hello === null ? null : (
                <>
                  <Row label={t('diagnostics.linkProtocol')} testId="diag-link-protocol">
                    {String(hello.protocolVersion)}
                  </Row>
                  <Row label={t('diagnostics.linkFirmware')} testId="diag-link-firmware">
                    {`${String(hello.firmwareVersion.major)}.${String(hello.firmwareVersion.minor)}.${String(hello.firmwareVersion.patch)}`}
                  </Row>
                  <Row label={t('diagnostics.linkAddress')} testId="diag-link-address">
                    <Code>{hello.linkAddress}</Code>
                  </Row>
                  <Row label={t('diagnostics.linkCapabilities')} testId="diag-link-capabilities">
                    <Code>{`0x${hello.capabilities.toString(16).toUpperCase().padStart(8, '0')}`}</Code>
                  </Row>
                </>
              )}
              {outputMethod === null ? null : (
                <Row label={t('diagnostics.outputMethod')} testId="diag-output-method">
                  {outputMethod}
                </Row>
              )}
            </Rows>
          </Card>
        </>
      )}
    </div>
  );
}

/** Latest bytes from the frames, the last status reading and the session's kept bytes. */
function useDiagnostics(source: BoardSession | null) {
  const [bytes, setBytes] = useState<LiveBytes>(NO_BYTES);
  const [status, setStatus] = useState<StatusReading | null>(null);
  const [diagnostics, setDiagnostics] = useState<BoardDiagnostics | null>(null);
  useEffect(() => {
    setBytes(NO_BYTES);
    setStatus(null);
    setDiagnostics(source?.diagnostics ?? null);
    if (source === null) return;
    let current = NO_BYTES;
    let lastReport: number | null = null;
    const offFrame = source.onFrame((f) => {
      const next: LiveBytes = {
        batteryRaw: f.batteryRaw ?? null,
        temperatureRaw: f.temperatureRaw ?? null,
        frames: current.frames + 1,
      };
      // The count moves every frame, the bytes rarely: render when a byte changes,
      // and otherwise every 25th report (about four times a second at 100 Hz).
      const changed =
        next.batteryRaw !== current.batteryRaw || next.temperatureRaw !== current.temperatureRaw;
      if (changed || next.frames === 1 || next.frames % 25 === 0) setBytes(next);
      current = next;
      const d = source.diagnostics;
      if (d.lastDataReportId !== lastReport) {
        lastReport = d.lastDataReportId;
        setDiagnostics(d);
      }
    });
    const offEvent = source.onEvent((e) => {
      if (e.type === 'battery') {
        setStatus({ battery: e.statusBattery, batteryLow: e.lowBattery });
        setDiagnostics(source.diagnostics);
      }
    });
    return () => {
      offFrame();
      offEvent();
    };
  }, [source]);
  return { bytes, status, diagnostics };
}

function Rows({ children }: { children: ReactNode }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-fg sm:grid-cols-[max-content_minmax(0,1fr)]">
      {children}
    </dl>
  );
}

function Row({ label, testId, children }: { label: string; testId: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-fg-muted">{label}</dt>
      <dd data-testid={testId} className="min-w-0 break-words">
        {children}
      </dd>
    </>
  );
}

function Code({ children }: { children: ReactNode }) {
  return <code className="font-mono text-sm break-all">{children}</code>;
}

type T = ReturnType<typeof useTranslation>['t'];

function orNone<V>(t: T, value: V | null | undefined, format?: (v: V) => string): string {
  if (value === null || value === undefined) return t('diagnostics.none');
  return format === undefined ? String(value) : format(value);
}

/** PRT-09: 0x32 carries 8 extension bytes, so no battery or temperature byte. */
function orMode(t: T, value: number | null): string {
  return value === null ? t('diagnostics.notInMode') : hexByte(value);
}
