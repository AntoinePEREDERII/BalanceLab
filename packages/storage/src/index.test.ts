import { describe, expect, it } from 'vitest';
import { PACKAGE_NAME } from './index.ts';

describe('@balancelab/storage', () => {
  it('loads', () => {
    expect(PACKAGE_NAME).toBe('@balancelab/storage');
  });
});
