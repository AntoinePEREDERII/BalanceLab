import { describe, expect, it } from 'vitest';
import { PACKAGE_NAME } from './index.ts';

describe('@balancelab/simulator', () => {
  it('loads', () => {
    expect(PACKAGE_NAME).toBe('@balancelab/simulator');
  });
});
