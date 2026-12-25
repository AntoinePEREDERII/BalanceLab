# Measurement methods

How BalanceLab computes each value it shows. BalanceLab is not a medical device. It is a support tool for assessment and rehabilitation and does not provide any diagnosis.

## Stable weighing (MES-02)

Code: `packages/signal/src/weighing.ts`. Source of the rules: design spec §10.2.

### Net weight

For each sensor *i*: `net_i = (kg_i − tare_i) × c`. The net weight is the sum of the four.

- `kg_i` is the calibrated sensor value (PRT-06). Negative values are kept.
- `tare_i` is the mean of sensor *i* over a stable 1 s window on an empty board. The tare is refused when the gross weight is over 5 kg, when the net weight is over 5 kg, or when the board is not stable.
- `c` is the optional per-board correction: known mass / net weight the board gave for it. It is 1 by default. A factor outside 0.8–1.2 is refused, because it points at a fault rather than a small error.

The centre of pressure is not tared.

### Stability lock

Samples arrive irregularly (PRT-15). The window is one second of time, not a number of samples, and no value is interpolated. Each sample has the same weight.

- **Mean:** `m = Σ w_k / n`, in kg.
- **Standard deviation:** `s = √( Σ (w_k − m)² / (n − 1) )`, in kg (sample standard deviation).

| Rule | Value | Origin |
|---|---|---|
| Someone is on the board | net weight > 5 kg | spec §10.2 |
| Window | 1 s; it restarts when someone steps on or off | spec §10.2 |
| Lock on `m` | `s` < 0.1 kg | spec §10.2 |
| Enough data to lock | at least 20 samples | our choice |
| Unlock: movement | `s` > 0.2 kg | our choice, twice the lock threshold so that the display does not flicker |
| Unlock: slow drift | \|`m` − locked value\| > 0.3 kg | our choice |
| Unlock and restart: missing data | interval between two frames > 200 ms | our choice |

Every value is an option of `WeighingMonitor`. They were tested on hand-computed sequences and on simulator scenarios (70, 25 and 140 kg) only. Whether 0.1 kg suits a real person standing still on a real board is to be checked on the hardware day (steps MEA-5 and MEA-8 of the [test plan](../hardware/test-plan-j21.md)).

### Quality flag

A locked weight carries one flag, the first that applies to any frame of its window:

1. `overload`: above the rated load (PRT-18).
2. `clipped`: an extreme negative sensor value, or a centre of pressure held on the edge of the board.
3. `low-battery`: PRT-20 and PRT-26.
4. `noisy`: an interval over 50 ms between two frames (spec §10.1).
5. `complete`.

### Hand-computed example

101 samples, 10 ms apart, alternate between 70.05 kg (51 times) and 69.95 kg (50 times).

- `m` = 70 + 0.05 / 101 = 70.0005 kg
- `s` = √((101 × 0.05² − 0.05² / 101) / 100) = 0.0502 kg, below 0.1 kg: the weight locks on `m`.

### Limits

- The board's own accuracy is ±9 N, about ±0.9 kg (PRT-16). A small standard deviation says that the reading is steady, not that it is exact.
- 1 lb is exactly 0.45359237 kg.
