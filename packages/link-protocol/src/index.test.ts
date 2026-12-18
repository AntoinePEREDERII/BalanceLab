import { describe, expect, it } from 'vitest';
import { PACKAGE_NAME } from './index.ts';

describe('@balancelab/link-protocol', () => {
  it('loads', () => {
    expect(PACKAGE_NAME).toBe('@balancelab/link-protocol');
  });
});
