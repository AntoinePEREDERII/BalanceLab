import { execFileSync } from 'node:child_process';

import { describe, expect, it } from 'vitest';

// A file:// URL, which import() accepts on every OS (a Windows path would not be).
const entry = new URL('./index.ts', import.meta.url).href;

describe('loading under Node type stripping (#77)', () => {
  it('Node runs the package entry point directly, with no build step', () => {
    // A tool such as the virtual Link over a pseudo-terminal (#14) imports the codec with
    // plain `node`. Type stripping refuses non-erasable syntax (parameter properties,
    // enums, namespaces) when the module loads.
    const out = execFileSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `const m = await import(${JSON.stringify(entry)});` +
          `const f = m.encodeMessage({ type: 'HELLO', protocolVersion: 1 });` +
          `const r = m.decodeFrame(f.subarray(0, -1));` +
          `console.log(r.ok ? r.message.type : r.error.kind);`,
      ],
      { encoding: 'utf8' },
    );
    expect(out.trim()).toBe('HELLO');
  });
});
