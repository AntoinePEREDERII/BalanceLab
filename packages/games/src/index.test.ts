import { describe, expect, it } from 'vitest';
import { PACKAGE_NAME } from './index.ts';

describe('@balancelab/games', () => {
  it('loads', () => {
    expect(PACKAGE_NAME).toBe('@balancelab/games');
  });
});
