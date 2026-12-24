/**
 * Live controls of a running board and body (#105), for the simulator control
 * panel (#23). Each control takes effect from the next step or report, and
 * none of them restarts a random stream.
 */
import { decodeBoardData, decodeInput } from '@balancelab/protocol';
import { VirtualScheduler } from '@balancelab/transport/testing';
import { describe, expect, it } from 'vitest';
import { BodySimulator, SWAY_CONDITIONS, type BodyConfig } from './body.ts';
import type { BoardProfile } from './profile.ts';
import { startScenario } from './scenarios.ts';
import { VirtualBoard } from './virtual-board.ts';

/** A powered, initialised board streaming mode 0x34 continuously (PRT-23, PRT-32). */
function streaming(profile: Partial<BoardProfile> = {}, seed = 1) {
  const scheduler = new VirtualScheduler();
  const board = new VirtualBoard({ scheduler, profile, seed });
  const data: Uint8Array[] = [];
  const status: Uint8Array[] = [];
  board.onReport((bytes) => {
    if (bytes[0] === 0x34) data.push(bytes);
    if (bytes[0] === 0x20) status.push(bytes);
  });
  board.powerOn();
  const tx = (b: number[]) => {
    const r = new Uint8Array(b[0] === 0x16 ? 22 : b.length);
    r.set(b);
    board.receive(r);
    scheduler.advance(10);
  };
  tx([0x16, 0x04, 0xa4, 0x00, 0xf0, 0x01, 0x55]);
  tx([0x16, 0x04, 0xa4, 0x00, 0xfb, 0x01, 0x00]);
  tx([0x12, 0x04, 0x34]);
  data.length = 0;
  return { scheduler, board, data, status, tx };
}

const boardData = (bytes: Uint8Array | undefined) => {
  const r = decodeInput(bytes ?? new Uint8Array());
  if (!r.ok || r.value.type !== 'data') throw new Error('not data');
  const d = decodeBoardData(r.value.extension);
  if (!d.ok) throw d.error;
  return d.value;
};

const statusOf = (bytes: Uint8Array | undefined) => {
  const r = decodeInput(bytes ?? new Uint8Array());
  if (!r.ok || r.value.type !== 'status') throw new Error('not status');
  return r.value;
};

describe('VirtualBoard live controls', () => {
  it('setNoise: reports are exact without noise and spread once noise is set', () => {
    const { scheduler, board, data } = streaming();
    board.setLoad([10, 10, 10, 10]);
    scheduler.advance(200);
    const quiet = data.splice(0).map((b) => boardData(b).raw[0]);
    expect(new Set(quiet).size).toBe(1);
    board.setNoise(20);
    expect(board.noiseRaw).toBe(20);
    scheduler.advance(200);
    const noisy = data.map((b) => boardData(b).raw[0]);
    expect(new Set(noisy).size).toBeGreaterThan(5);
    expect(() => {
      board.setNoise(-1);
    }).toThrow(RangeError);
  });

  it('setBattery: byte 10, the status VV and the low flag change from the next report', () => {
    const { scheduler, board, data, status, tx } = streaming({ batteryRaw: 0x83 });
    scheduler.advance(50);
    expect(boardData(data.at(-1)).batteryRaw).toBe(0x83);
    board.setBattery({ batteryRaw: 0x60, statusBattery: 0x40, batteryLow: true });
    scheduler.advance(50);
    expect(boardData(data.at(-1)).batteryRaw).toBe(0x60);
    tx([0x15, 0x00]);
    const s = statusOf(status.at(-1));
    expect(s.battery).toBe(0x40);
    expect(s.batteryLow).toBe(true);
    expect(board.battery).toEqual({ batteryRaw: 0x60, statusBattery: 0x40, batteryLow: true });
    expect(() => {
      board.setBattery({ batteryRaw: 256 });
    }).toThrow(RangeError);
  });

  it('setBattery: fields left out keep their drained value, and the drain restarts from now', () => {
    const { scheduler, board } = streaming({
      batteryRaw: 0x80,
      statusBattery: 0xc0,
      batteryDrainRawPerMin: 1,
    });
    scheduler.advance(10 * 60_000);
    expect(board.battery.statusBattery).toBe(0xc0 - 10);
    board.setBattery({ batteryRaw: 0x90 });
    expect(board.battery).toMatchObject({ batteryRaw: 0x90, statusBattery: 0xc0 - 10 });
    scheduler.advance(5 * 60_000);
    expect(board.battery).toMatchObject({ batteryRaw: 0x90 - 5, statusBattery: 0xc0 - 15 });
  });

  it('the profile stays as built: live values are kept apart', () => {
    const { board } = streaming({ noiseRaw: 2 });
    board.setNoise(9);
    board.setBattery({ batteryRaw: 0x10 });
    expect(board.profile.noiseRaw).toBe(2);
    expect(board.profile.batteryRaw).toBe(0x83);
  });
});

/** A body on the scheduler; `act(sim)` runs once at `atMs`. */
function runBody(
  body: BodyConfig,
  ms: number,
  actions: [number, (sim: BodySimulator) => void][] = [],
  seed = 1,
) {
  const scheduler = new VirtualScheduler();
  const loads: number[][] = [];
  const sim = new BodySimulator({
    scheduler,
    setLoad: (kg) => loads.push([...kg]),
    body,
    seed,
  });
  sim.start();
  for (const [atMs, act] of actions) {
    scheduler.advance(atMs - scheduler.now());
    act(sim);
  }
  scheduler.advance(ms - scheduler.now());
  sim.stop();
  return { sim, loads };
}

const total = (l: readonly number[]) => l.reduce((a, b) => a + b, 0);
/** Spec §6.4 COP of a load quad (TR, BR, TL, BL), with L = 433 and W = 228 mm. */
const copX = ([tr = 0, br = 0, tl = 0, bl = 0]: readonly number[]) =>
  (216.5 * (tr + br - tl - bl)) / (tr + br + tl + bl);
const copY = ([tr = 0, br = 0, tl = 0, bl = 0]: readonly number[]) =>
  (114 * (tr + tl - br - bl)) / (tr + br + tl + bl);

describe('BodySimulator live controls', () => {
  it('update(massKg): the total follows from the next step', () => {
    const { sim } = runBody({ massKg: 70 }, 1000, [
      [
        500,
        (s) => {
          expect(total(s.loads)).toBeCloseTo(70, 6);
          s.update({ massKg: 90 });
        },
      ],
    ]);
    expect(total(sim.loads)).toBeCloseTo(90, 6);
    expect(sim.state.massKg).toBe(90);
  });

  it('update(rightShare): the mean COP moves under the right foot', () => {
    const { sim, loads } = runBody({ massKg: 70 }, 6000, [
      [
        1000,
        (s) => {
          s.update({ rightShare: 0.8 });
        },
      ],
    ]);
    // (2 · 0.8 − 1) · 200 / 2 = 60 mm; the last 4 s average out the sway (σx 2.5 mm, τ 1.5 s).
    const xs = loads.slice(1000).map(copX);
    const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
    expect(mean).toBeGreaterThan(57);
    expect(mean).toBeLessThan(63);
    expect(sim.state.rightShare).toBe(0.8);
  });

  it('setCopOffset: a held offset adds to the mean COP, and {0, 0} clears it', () => {
    const at = (offset: { x: number; y: number } | null) =>
      runBody(
        { massKg: 70 },
        1002,
        offset === null
          ? []
          : [
              [
                1000,
                (s) => {
                  s.setCopOffset(offset);
                },
              ],
            ],
      ).sim.copMm;
    const base = at(null);
    const moved = at({ x: 50, y: -30 });
    // Same seed, same sway: the offset shows exactly from the next step.
    expect(moved.x - base.x).toBeCloseTo(50, 6);
    expect(moved.y - base.y).toBeCloseTo(-30, 6);
    expect(at({ x: 0, y: 0 })).toEqual(base);
  });

  it('setSway: a stronger condition widens the sway without restarting the process', () => {
    const spread = (sway: Parameters<BodySimulator['setSway']>[0]) => {
      const { loads } = runBody(
        { massKg: 70 },
        30_000,
        [
          [
            0,
            (s) => {
              s.setSway(sway);
            },
          ],
        ],
        4,
      );
      const ys = loads.map(copY);
      const m = ys.reduce((a, b) => a + b, 0) / ys.length;
      return Math.sqrt(ys.reduce((a, y) => a + (y - m) ** 2, 0) / ys.length);
    };
    expect(spread('foam')).toBeGreaterThan(spread(null) * 1.4);
    expect(spread({ stdMm: { x: 0, y: 0 }, tauS: 1 })).toBeLessThan(spread(null) / 2);
    const { sim } = runBody({ massKg: 70, condition: 'eyes-open' }, 10, [
      [
        5,
        (s) => {
          s.setSway('eyes-closed');
        },
      ],
    ]);
    expect(sim.state.sway).toEqual(SWAY_CONDITIONS['eyes-closed']);
  });

  it('setSway: an override wins over condition events until cleared', () => {
    const body: BodyConfig = {
      massKg: 70,
      events: [{ type: 'condition', startMs: 1000, condition: 'eyes-closed' }],
    };
    const { sim } = runBody(body, 2000, [
      [
        500,
        (s) => {
          s.setSway('foam');
        },
      ],
    ]);
    expect(sim.state.sway).toEqual(SWAY_CONDITIONS.foam);
    sim.setSway(null);
    expect(sim.state.sway).toEqual(SWAY_CONDITIONS['eyes-closed']);
    expect(() => {
      sim.setSway({ stdMm: { x: 1, y: 1 }, tauS: 0 });
    }).toThrow(RangeError);
  });

  it('single-leg override: the mean COP moves under the stance foot', () => {
    const { loads } = runBody({ massKg: 70 }, 6000, [
      [
        0,
        (s) => {
          s.setSway('single-leg');
        },
      ],
    ]);
    const xs = loads.slice(1000).map(copX);
    expect(xs.reduce((a, b) => a + b, 0) / xs.length).toBeGreaterThan(90);
  });

  it('stepOff then stepOn: the load ramps to zero and back from the current time', () => {
    const { sim, loads } = runBody({ massKg: 70 }, 4000, [
      [
        1000,
        (s) => {
          s.stepOff(500);
        },
      ],
      [
        2000,
        (s) => {
          expect(s.state.onBoard).toBe(false);
          s.stepOn();
        },
      ],
    ]);
    // A 2 ms step: index i is the step at i·2 ms.
    expect(total(loads[500] ?? [])).toBeCloseTo(70, 6);
    expect(total(loads[625] ?? [])).toBeGreaterThan(20); // halfway down
    expect(total(loads[625] ?? [])).toBeLessThan(50);
    expect(total(loads[760] ?? [])).toBe(0);
    expect(total(loads.at(-1) ?? [])).toBeCloseTo(70, 6);
    expect(sim.state.onBoard).toBe(true);
    expect(() => {
      sim.stepOn(0);
    }).toThrow(RangeError);
  });

  it('start() again: the step ramp resets, the other controls stay', () => {
    const { sim } = runBody({ massKg: 70 }, 2000, [
      [
        500,
        (s) => {
          s.update({ massKg: 50 });
          s.setSway('foam');
          s.stepOff(100);
        },
      ],
    ]);
    expect(total(sim.loads)).toBe(0);
    sim.start();
    expect(total(sim.loads)).toBeCloseTo(50, 6);
    expect(sim.state.sway).toEqual(SWAY_CONDITIONS.foam);
    sim.stop();
  });

  it('stepOff in a scripted scenario: the live ramp multiplies the scripted load', () => {
    // simple-weighing steps on at 1 s; a live step-off at 3 s takes the load away.
    const scheduler = new VirtualScheduler();
    const { body } = startScenario('simple-weighing', { scheduler, seed: 2 });
    scheduler.advance(3000);
    expect(total(body.loads)).toBeGreaterThan(60);
    body.stepOff(400);
    scheduler.advance(1000);
    expect(total(body.loads)).toBe(0);
    body.stepOn(400);
    scheduler.advance(1000);
    expect(total(body.loads)).toBeGreaterThan(60);
    body.stop();
  });

  it('update rejects impossible values', () => {
    const { sim } = runBody({ massKg: 70 }, 10);
    expect(() => {
      sim.update({ massKg: -1 });
    }).toThrow(RangeError);
    expect(() => {
      sim.update({ rightShare: 1.5 });
    }).toThrow(RangeError);
    expect(() => {
      sim.update({ footSpacingMm: Number.NaN });
    }).toThrow(RangeError);
    expect(() => {
      sim.update({ feetYMm: Number.NaN });
    }).toThrow(RangeError);
    expect(() => {
      sim.setCopOffset({ x: Number.NaN, y: 0 });
    }).toThrow(RangeError);
    expect(() => {
      sim.setCopOffset({ x: 0, y: Number.POSITIVE_INFINITY });
    }).toThrow(RangeError);
  });

  it('same seed and same calls at the same times: the same loads (no PRNG restart)', () => {
    const actions: [number, (sim: BodySimulator) => void][] = [
      [
        300,
        (s) => {
          s.update({ massKg: 80, rightShare: 0.6 });
        },
      ],
      [
        700,
        (s) => {
          s.setSway('foam');
        },
      ],
      [
        900,
        (s) => {
          s.setCopOffset({ x: 10, y: 5 });
        },
      ],
      [
        1200,
        (s) => {
          s.stepOff(200);
        },
      ],
      [
        1600,
        (s) => {
          s.stepOn(200);
        },
      ],
    ];
    const a = runBody({ massKg: 70 }, 2500, actions, 9).loads;
    const b = runBody({ massKg: 70 }, 2500, actions, 9).loads;
    expect(b).toEqual(a);
    // A control does not reset the stream: before it, the loads match a run without it.
    const plain = runBody({ massKg: 70 }, 2500, [], 9).loads;
    expect(a.slice(0, 150)).toEqual(plain.slice(0, 150));
    expect(a.slice(151)).not.toEqual(plain.slice(151));
  });
});

describe('scenario + live controls', () => {
  it('a running scenario exposes the board and the body to the panel', () => {
    const scheduler = new VirtualScheduler();
    const { transport, body } = startScenario('simple-weighing', { scheduler, seed: 1 });
    transport.board.setNoise(5);
    transport.board.setBattery({ batteryLow: true });
    body.update({ massKg: 60 });
    expect(transport.board.noiseRaw).toBe(5);
    expect(transport.board.battery.batteryLow).toBe(true);
    expect(body.state.massKg).toBe(60);
    body.stop();
  });
});
