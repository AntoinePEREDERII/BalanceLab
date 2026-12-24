# Simulator scenarios

Ready-made sessions for the simulator (spec §9, level 2). Each scenario is a board profile plus a body model, defined in `packages/simulator/src/scenarios.ts`. Everything a scenario produces is **simulated data**, never a measurement. The body numbers are simulator choices, picked to look plausible. They are not clinical reference values or norms.

```ts
import { startScenario } from '@balancelab/simulator';
const { transport } = startScenario('romberg', { scheduler, seed: 42 });
// give `transport` to a BoardSession, or to the UI as the sim transport
```

- **Reproducible:** the same name and seed give byte-identical reports. The board uses `seed`, the body `seed + 1`. A failing test prints its seed; run the scenario again with that seed to reproduce it.
- **Shared board settings:** every scenario uses the PRT-15 literature timing (`PRT15_LITERATURE_TIMING`) and a sensor noise of 3 raw counts (about 0.03 kg per sensor, well inside PRT-16).
- A test (`scenarios.test.ts`) checks that this page names every scenario with its title.

## Scenarios

| Name | Title | Length | Body | Board |
|---|---|---|---|---|
| `simple-weighing` | Simple weighing: 70 kg, eyes open | 20 s | 70 kg, feet 200 mm apart; steps on at 1 s over 0.8 s | level 2 defaults |
| `child-25kg` | A 25 kg child, narrow stance | 20 s | 25 kg, feet 140 mm apart; steps on at 1 s over 0.5 s | level 2 defaults |
| `heavy-140kg` | A 140 kg person, near the rated load (PRT-18) | 20 s | 140 kg, feet 240 mm apart; steps on at 1 s over 1.2 s | level 2 defaults |
| `romberg` | Romberg: 30 s eyes open, then 30 s eyes closed | 62 s | 70 kg, feet 100 mm apart; eyes closed from 32 s | level 2 defaults |
| `post-op-70-30` | Weight bearing 70 % right, 30 % left | 30 s | 75 kg, 70 % on the right foot: mean COP x = +40 mm | level 2 defaults |
| `low-battery` | Low battery: byte 10 below the empty bar, status flag on (PRT-20, PRT-26) | 30 s | 70 kg | byte 10 = `0x69`, `VV` = `0x30`, drain 0.5 per minute, flag below `0x6A` |
| `disconnect-mid-test` | Radio dropout of 3 s in the middle of a 30 s test | 30 s | 70 kg | no data reports from 15 s to 18 s; the board stays powered |
| `sit-to-stand` | Sit-to-stand: seated with the feet on the board, then standing | 10 s | 70 kg; seated (25 % of the weight on the board), rises at 2 s over 2 s | level 2 defaults |
| `jump` | Countermovement jump with 400 ms of flight | 8 s | 70 kg; jumps at 3 s | level 2 defaults |

## Body model

`BodySimulator` (`packages/simulator/src/body.ts`) sets the four sensor loads every 2 ms.

- **Placement:** the feet sit at x = ±spacing/2. The share of weight on the right foot sets the mean COP: x = (2·share − 1) · spacing/2. `feetYMm` moves both feet forward or back.
- **Sway:** a 2-D Ornstein–Uhlenbeck process, one per axis, updated exactly at each step and started from its stationary distribution. Per condition:

  | Condition | σ x (mm) | σ y (mm) | τ (s) |
  |---|---|---|---|
  | `eyes-open` | 2.5 | 3.5 | 1.5 |
  | `eyes-closed` | 3.8 | 5.2 | 1.5 |
  | `foam` | 5 | 7 | 1.2 |
  | `single-leg` | 6 | 7 | 0.6, mean COP under the right foot |

- **Loads:** the total and the COP are turned into the four loads by the bilinear inverse of the spec §6.4 formula. A COP past the sensors is held on the edge.
- **Events:**

  | Event | Effect |
  |---|---|
  | `step-on`, `step-off` | the load ramps (smoothstep) between 0 and the mass |
  | `lean` | the COP moves to a target offset, holds it, then comes back |
  | `shift` | the right-foot share ramps to a new value |
  | `sit-to-stand` | seated 25 %, then a rise to a 115 % peak at 60 % of the duration, then standing; the COP moves up to 30 mm forward |
  | `jump` | countermovement down to 60 % (300 ms), push to 180 %, take-off, zero load for the flight, landing peak at 300 %, back to 100 % 600 ms later |
  | `condition` | the sway follows another condition from that time |

## Board models

The level 2 board fields (PRT-15 timing, loss and bursts, dropouts, drift, battery drain) are described in [`docs/protocol/verify-on-hardware.md`](../protocol/verify-on-hardware.md#simulator-assumptions-to-compare-with-the-real-board), with what J+21 checks against the real board.
