import { describe, expect, it } from 'vitest';
import { PACKAGE_NAME } from './index.ts';

describe('@balancelab/ui', () => {
  it('loads', () => {
    expect(PACKAGE_NAME).toBe('@balancelab/ui');
  });
});
