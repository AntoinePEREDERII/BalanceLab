/**
 * "Copy diagnostics" text (spec §11). It must never contain personal data
 * (.claude/rules/medical-and-trademark.md): no pseudonym, no measurement,
 * no file content. Home-directory names in stack paths are redacted, and
 * the UI shows the whole text before anything is copied.
 *
 * The error message is copied as it is, so error messages anywhere in
 * BalanceLab must never include patient data (pseudonym, birth year,
 * measurements, file names chosen by the user).
 */
export interface DiagnosticsInput {
  error: unknown;
  versionLabel: string;
  language: string;
  theme: string;
  screen: string;
  userAgent: string;
  time: Date;
}

const HOME_PATTERNS: [RegExp, string][] = [
  [/(\/Users\/)[^/\s]+/g, '$1<user>'],
  [/(\/home\/)[^/\s]+/g, '$1<user>'],
  [/([A-Za-z]:\\Users\\)[^\\]+/g, '$1<user>'],
  [/([A-Za-z]:\/Users\/)[^/]+/g, '$1<user>'],
];

export function redactPaths(text: string): string {
  return HOME_PATTERNS.reduce(
    (acc, [pattern, replacement]) => acc.replace(pattern, replacement),
    text,
  );
}

function describeError(error: unknown): { summary: string; stack: string | undefined } {
  if (error instanceof Error) {
    return { summary: `${error.name}: ${error.message}`, stack: error.stack };
  }
  return { summary: String(error), stack: undefined };
}

export function buildDiagnostics(input: DiagnosticsInput): string {
  const { summary, stack } = describeError(input.error);
  const lines = [
    'BalanceLab diagnostics',
    `Time: ${input.time.toISOString()}`,
    `Version: ${input.versionLabel}`,
    `Screen: ${input.screen}`,
    `Language: ${input.language}`,
    `Theme: ${input.theme}`,
    `User agent: ${input.userAgent}`,
    `Error: ${summary}`,
  ];
  if (stack !== undefined && stack !== '') lines.push('Stack:', stack);
  return redactPaths(lines.join('\n'));
}
