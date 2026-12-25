// Third-party notices of the desktop app and the web demo (spec §15.1, issue #27).
//   node tools/licenses/notices.mjs           checks every license against the policy
//   node tools/licenses/notices.mjs --write   also writes THIRD_PARTY_NOTICES.md
// Reads package metadata only: run `pnpm install` first; cargo downloads what it needs.
// Exits with 1 when a shipped dependency has a license outside the policy.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chooseLicenses } from './spdx.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
/** The targets of .github/workflows/installers.yml. */
const RUST_TARGETS = [
  'x86_64-pc-windows-msvc',
  'aarch64-pc-windows-msvc',
  'aarch64-apple-darwin',
  'x86_64-apple-darwin',
  'x86_64-unknown-linux-gnu',
];
const LICENSE_FILE = /^(licen[sc]e|copying|copyright|notice|unlicense)/i;
/** File-name hints of licenses offered next to the chosen one, such as LICENSE-APACHE. */
const NAME_HINTS = {
  MIT: /mit/i,
  'Apache-2.0': /apache/i,
  'BSD-3-Clause': /bsd/i,
  Zlib: /zlib/i,
  'Unicode-3.0': /unicode/i,
  Unlicense: /unlicense/i,
  'BSL-1.0': /boost|bsl/i,
  'CC0-1.0': /cc0/i,
  'GPL-3.0': /gpl/i,
};

function run(command, args) {
  return execFileSync(command, args, {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
    // pnpm is a .cmd file on Windows, which only a shell can start. Arguments are constants.
    shell: process.platform === 'win32',
  });
}

/** Crates linked into the app: normal dependencies only, no build script or procedural macro. */
function rustPackages() {
  const found = new Map();
  for (const target of RUST_TARGETS) {
    const metadata = JSON.parse(
      run('cargo', [
        'metadata',
        '--locked',
        '--format-version=1',
        '--manifest-path=apps/desktop/src-tauri/Cargo.toml',
        `--filter-platform=${target}`,
      ]),
    );
    const packages = new Map(metadata.packages.map((pkg) => [pkg.id, pkg]));
    const nodes = new Map(metadata.resolve.nodes.map((node) => [node.id, node]));
    const queue = [metadata.resolve.root];
    const seen = new Set();
    while (queue.length > 0) {
      const id = queue.pop();
      if (seen.has(id)) continue;
      seen.add(id);
      const pkg = packages.get(id);
      if (pkg.targets.some((t) => t.kind.includes('proc-macro'))) continue;
      for (const dep of nodes.get(id).deps) {
        if (dep.dep_kinds.some((kind) => kind.kind === null)) queue.push(dep.pkg);
      }
      if (pkg.source !== null) {
        found.set(id, {
          name: pkg.name,
          version: pkg.version,
          license: pkg.license ?? '',
          folder: dirname(pkg.manifest_path),
          url: pkg.repository ?? `https://crates.io/crates/${pkg.name}`,
        });
      }
    }
  }
  return [...found.values()];
}

function npmPackages() {
  const byLicense = JSON.parse(
    run('pnpm', [
      '--filter=@balancelab/desktop...',
      '--filter=@balancelab/web...',
      'licenses',
      'list',
      '--prod',
      '--json',
    ]),
  );
  return Object.values(byLicense)
    .flat()
    .flatMap((pkg) =>
      pkg.versions.map((version, i) => ({
        name: pkg.name,
        version,
        license: pkg.license,
        folder: pkg.paths[i],
        url: `https://www.npmjs.com/package/${pkg.name}`,
      })),
    );
}

/** Code that a package carries inside itself, which package metadata does not show. */
function bundledPackages(rust) {
  const hidapi = rust.find((pkg) => pkg.name === 'hidapi');
  if (hidapi === undefined) return [];
  const folder = join(hidapi.folder, 'etc', 'hidapi');
  return [
    {
      name: 'hidapi (C library)',
      version: readFileSync(join(folder, 'VERSION'), 'utf8').trim(),
      // Offered under GPL-3.0, BSD-3-Clause or its original license; we use BSD-3-Clause.
      license: 'BSD-3-Clause',
      folder,
      files: ['LICENSE-bsd.txt'],
      url: 'https://github.com/libusb/hidapi',
    },
  ];
}

function licenseTexts(pkg, chosen) {
  const names = pkg.files ?? readdirSync(pkg.folder).filter((name) => LICENSE_FILE.test(name));
  return names
    .filter((name) => {
      const hinted = Object.keys(NAME_HINTS).filter((id) => NAME_HINTS[id].test(basename(name)));
      return hinted.length === 0 || hinted.some((id) => chosen.includes(id));
    })
    .sort()
    .flatMap((name) => {
      try {
        const text = readFileSync(join(pkg.folder, name), 'utf8');
        return [
          text
            .replaceAll('\r\n', '\n')
            .replace(/[ \t]+$/gm, '')
            .trim(),
        ];
      } catch (error) {
        if (error.code === 'EISDIR') return [];
        throw error;
      }
    })
    .filter((text) => text !== '');
}

const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const label = (pkg) => `${pkg.name} ${pkg.version}`;

const rust = rustPackages();
const npm = npmPackages();
if (rust.length === 0 || npm.length === 0) throw new Error('No dependency found: broken metadata?');

const refused = [];
const texts = new Map();
const withoutText = [];
const sections = [
  ['JavaScript packages (desktop app and web demo)', npm],
  ['Rust crates (desktop app)', rust],
  ['Libraries compiled in by a crate (desktop app)', bundledPackages(rust)],
].map(([title, packages]) => {
  packages.sort((a, b) => compare(label(a), label(b)));
  const rows = packages.map((pkg) => {
    const chosen = pkg.license === '' ? null : chooseLicenses(pkg.license);
    if (chosen === null) {
      refused.push(`${label(pkg)}: ${pkg.license || 'no license field'}`);
      return '';
    }
    const found = licenseTexts(pkg, chosen);
    if (found.length === 0) withoutText.push(`${label(pkg)} (${chosen.join(', ')}): ${pkg.url}`);
    for (const text of found) texts.set(text, [...(texts.get(text) ?? []), label(pkg)]);
    return `| [${pkg.name}](${pkg.url}) | ${pkg.version} | ${chosen.join(', ')} |`;
  });
  return `## ${title}\n\n| Package | Version | License used |\n|---|---|---|\n${rows.join('\n')}\n`;
});

if (refused.length > 0) {
  console.error('Licenses outside the policy (.claude/rules/clean-room.md):');
  for (const line of refused.sort(compare)) console.error(`  ${line}`);
  console.error('Remove the dependency, or ask the owner with an ADR (needs-human).');
  process.exit(1);
}
console.log(
  `${npm.length} npm packages and ${rust.length} crates: every license is in the policy.`,
);

if (process.argv.includes('--write')) {
  const fence = '`````';
  const blocks = [...texts]
    .map(([text, users]) => [[...new Set(users)].sort(compare), text])
    .sort(([a], [b]) => compare(a[0], b[0]))
    .map(([users, text]) => `### ${users.join(', ')}\n\n${fence}text\n${text}\n${fence}\n`);
  const header = readFileSync(new URL('header.md', import.meta.url), 'utf8').replaceAll(
    '\r\n',
    '\n',
  );
  const missing =
    withoutText.length === 0
      ? ''
      : `## Packages published without a license file\n\nThese packages declare their license in their metadata only.\n\n${withoutText.map((line) => `- ${line}`).join('\n')}\n\n`;
  writeFileSync(
    join(ROOT, 'THIRD_PARTY_NOTICES.md'),
    `${header}\n${sections.join('\n')}\n${missing}## License texts\n\n${blocks.join('\n')}`,
  );
  console.log(`THIRD_PARTY_NOTICES.md written (${withoutText.length} packages without a text).`);
}
