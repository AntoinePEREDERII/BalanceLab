import { describe, expect, it } from 'vitest';
import { buildDiagnostics, redactPaths } from './diagnostics.ts';

describe('diagnostics', () => {
  it('redacts home directories on every platform', () => {
    expect(redactPaths('at /Users/jane.doe/app/x.js:1')).toBe('at /Users/<user>/app/x.js:1');
    expect(redactPaths('at /home/jane/app/x.js')).toBe('at /home/<user>/app/x.js');
    expect(redactPaths('at C:\\Users\\Jane Doe\\AppData\\x.js')).toBe(
      'at C:\\Users\\<user>\\AppData\\x.js',
    );
    expect(redactPaths('file:///C:/Users/jane/x.js')).toBe('file:///C:/Users/<user>/x.js');
  });

  it('lists the app context and the error, and nothing about the person', () => {
    const error = new TypeError('boom');
    error.stack = 'TypeError: boom\n    at /home/jane/balancelab/main.js:10:5';
    const text = buildDiagnostics({
      error,
      versionLabel: '0.0.0 (web)',
      language: 'fr',
      theme: 'dark',
      screen: 'measure',
      userAgent: 'TestAgent/1.0',
      time: new Date('2026-12-19T10:00:00Z'),
    });
    expect(text).toBe(
      [
        'BalanceLab diagnostics',
        'Time: 2026-12-19T10:00:00.000Z',
        'Version: 0.0.0 (web)',
        'Screen: measure',
        'Language: fr',
        'Theme: dark',
        'User agent: TestAgent/1.0',
        'Error: TypeError: boom',
        'Stack:',
        'TypeError: boom',
        '    at /home/<user>/balancelab/main.js:10:5',
      ].join('\n'),
    );
  });

  it('copes with values that are not errors', () => {
    const text = buildDiagnostics({
      error: 'plain string',
      versionLabel: '',
      language: 'en',
      theme: 'light',
      screen: 'home',
      userAgent: '',
      time: new Date(0),
    });
    expect(text).toContain('Error: plain string');
    expect(text).not.toContain('Stack:');
  });
});
