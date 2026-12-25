import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chooseLicenses } from './spdx.mjs';

const CASES = [
  ['MIT', ['MIT']],
  ['Apache-2.0 OR MIT', ['MIT']],
  ['MIT/Apache-2.0', ['MIT']],
  ['Apache-2.0 / MIT', ['MIT']],
  ['Unlicense OR MIT', ['MIT']],
  ['(MIT OR Apache-2.0) AND Unicode-3.0', ['MIT', 'Unicode-3.0']],
  ['0BSD', ['0BSD']],
  ['0BSD OR MIT OR Apache-2.0', ['MIT']],
  ['BSD-3-Clause AND MIT', ['BSD-3-Clause', 'MIT']],
  ['GPL-3.0-only OR BSD-3-Clause', ['BSD-3-Clause']],
  ['MIT OR Apache-2.0 AND GPL-3.0-only', ['MIT']],
  // Refused
  ['GPL-2.0-only', null],
  ['MIT AND GPL-3.0-or-later', null],
  ['(MIT OR Apache-2.0) AND LGPL-2.1-or-later', null],
  ['Apache-2.0 WITH LLVM-exception', null],
  ['Unlicensed', null],
];
for (const [expression, expected] of CASES) {
  test(`${expression} -> ${expected?.join(', ') ?? 'refused'}`, () => {
    assert.deepEqual(chooseLicenses(expression), expected);
  });
}

test('a malformed expression is an error, never an acceptance', () => {
  for (const expression of ['', 'MIT OR', '(MIT', 'MIT Apache-2.0', 'AND MIT']) {
    assert.throws(() => chooseLicenses(expression), expression);
  }
});
