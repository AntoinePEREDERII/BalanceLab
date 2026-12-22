/**
 * Behavioural contract test suite for every Transport adapter (spec §6.3).
 * The type-level contract lives in contract.test.ts; this suite checks behaviour.
 *
 * Usage, in an adapter's test file:
 *   describeTransportContract('replay', () => ({ transport, produceReports }));
 */
import { describe, expect, it } from 'vitest';
import type { RawReport, Transport, TransportState } from '../contract.ts';
import { TRANSPORT_KINDS } from '../kinds.ts';

export interface TransportContractHarness {
  /** A fresh, unopened transport. */
  transport: Transport;
  /**
   * Makes an open transport deliver input reports and settle: advance a virtual
   * clock, feed a fake port, and so on. It must produce at least one report.
   */
  produceReports(): Promise<void>;
}

/** A valid output report: status request (PRT-24). */
const STATUS_REQUEST = Uint8Array.of(0x15, 0x00);

export function describeTransportContract(
  name: string,
  make: () => TransportContractHarness,
): void {
  describe(`Transport contract: ${name}`, () => {
    it('declares a known kind and an adapter name', () => {
      const { transport } = make();
      expect(TRANSPORT_KINDS).toContain(transport.kind);
      expect(transport.info.adapter.length).toBeGreaterThan(0);
    });

    it('refuses to send before open, with an Error', async () => {
      const { transport } = make();
      await expect(transport.send(STATUS_REQUEST)).rejects.toBeInstanceOf(Error);
    });

    it('goes connecting → connected on open', async () => {
      const { transport } = make();
      const states: TransportState[] = [];
      transport.onState((s) => states.push(s));
      await transport.open();
      expect(states.slice(0, 2)).toEqual(['connecting', 'connected']);
      await transport.close();
    });

    it('delivers well-formed reports with non-decreasing timestamps', async () => {
      const h = make();
      const reports: RawReport[] = [];
      h.transport.onReport((r) => reports.push(r));
      await h.transport.open();
      await h.produceReports();
      expect(reports.length).toBeGreaterThan(0);
      let last = -Infinity;
      for (const r of reports) {
        expect(r.bytes).toBeInstanceOf(Uint8Array);
        expect(r.bytes.length).toBeGreaterThan(0);
        expect(Number.isFinite(r.tUs)).toBe(true);
        expect(r.tUs).toBeGreaterThanOrEqual(last);
        expect(['link', 'native', 'js']).toContain(r.clock);
        last = r.tUs;
      }
      await h.transport.close();
    });

    it('accepts an output report once connected', async () => {
      const { transport } = make();
      await transport.open();
      await expect(transport.send(STATUS_REQUEST)).resolves.toBeUndefined();
      await transport.close();
    });

    it('stops delivering to listeners that unsubscribed', async () => {
      const h = make();
      let reports = 0;
      let states = 0;
      h.transport.onReport(() => reports++)();
      h.transport.onState(() => states++)();
      await h.transport.open();
      await h.produceReports();
      expect(reports).toBe(0);
      expect(states).toBe(0);
      await h.transport.close();
    });

    it('ends in disconnected on close, delivers nothing after, and closes idempotently', async () => {
      const h = make();
      const states: TransportState[] = [];
      let reports = 0;
      h.transport.onState((s) => states.push(s));
      await h.transport.open();
      await h.transport.close();
      h.transport.onReport(() => reports++);
      await h.produceReports().catch(() => undefined);
      await h.transport.close();
      expect(states.at(-1)).toBe('disconnected');
      expect(states.filter((s) => s === 'disconnected')).toHaveLength(1);
      expect(reports).toBe(0);
    });

    it('rejects open with an already-aborted signal', async () => {
      const { transport } = make();
      await expect(transport.open(AbortSignal.abort())).rejects.toBeInstanceOf(Error);
    });
  });
}
