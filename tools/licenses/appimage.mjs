// Lists the system libraries inside an AppImage, with their exact versions and licenses (#98).
//   node tools/licenses/appimage.mjs <file.AppImage> <output folder>
// Writes <file.AppImage>-libraries.tar.gz. Run it on the machine that built the AppImage: the
// packages installed there are the ones the libraries were copied from.
// Exits with 1 when a file has no package, or a package may not be redistributed.
import { execFileSync, spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  realpathSync,
  closeSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, relative, resolve } from 'node:path';
import { libraryLicense, originProblem, parseMadison, parseOwners } from './debian.mjs';

/** Executables that do not come from Ubuntu. */
const NOT_UBUNTU = new Set(['usr/bin/balancelab', 'AppRun.wrapped']);
const [image, output] = process.argv.slice(2);
if (!image || !output) throw new Error('usage: appimage.mjs file.AppImage output-folder');

function isElf(path) {
  const magic = Buffer.alloc(4);
  const file = openSync(path, 'r');
  readSync(file, magic, 0, 4, 0);
  closeSync(file);
  return magic.toString('latin1') === '\x7fELF';
}

/** dpkg-query and apt-cache exit with 1 when one name of many is unknown: that is checked below. */
function query(command, args) {
  const result = spawnSync(command, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.error) throw result.error;
  return result.stdout;
}

const work = mkdtempSync(join(tmpdir(), 'appimage-'));
try {
  execFileSync(resolve(image), ['--appimage-extract'], { cwd: work, stdio: 'ignore' });
  const root = join(work, 'squashfs-root');
  const files = readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .filter(isElf)
    .map((path) => relative(root, path))
    .filter((path) => !NOT_UBUNTU.has(path))
    .sort();
  if (files.length === 0) throw new Error(`no library found in ${image}`);

  const findOwners = (names) =>
    parseOwners(query('dpkg-query', ['-S', ...new Set(names.map((name) => `*/${name}`))]));
  const owners = findOwners(files.map((path) => basename(path)));
  // A name such as libgio-2.0.so is a link of a -dev package. The AppImage holds a copy of the
  // file behind it, which belongs to another package.
  const targets = new Map();
  for (const [file, packages] of owners) {
    const [path] = packages.values();
    if (packages.size === 1 && existsSync(path)) targets.set(file, basename(realpathSync(path)));
  }
  const targetOwners = findOwners([...targets.values()]);
  const problems = [];
  const packages = new Map();
  for (const path of files) {
    const file = basename(path);
    const found = [
      ...(targetOwners.get(targets.get(file)) ?? owners.get(file) ?? new Map()).keys(),
    ];
    if (found.length !== 1) {
      problems.push(`${path}: ${found.length === 0 ? 'no package' : found.join(', ')}`);
      continue;
    }
    packages.set(found[0], [...(packages.get(found[0]) ?? []), path]);
  }

  const names = [...packages.keys()].sort();
  const madison = parseMadison(query('apt-cache', ['madison', ...names]));
  const name = `${basename(image)}-libraries`;
  const folder = join(work, name);
  mkdirSync(join(folder, 'copyright'), { recursive: true });
  const rows = [];
  for (const pkg of names) {
    // Every library of the AppImage is amd64, and so is the machine that built it.
    const [version, source, sourceVersion] = query('dpkg-query', [
      '-W',
      '-f',
      '${Version}\\t${source:Package}\\t${source:Version}',
      `${pkg}:amd64`,
    ]).split('\t');
    const file = `/usr/share/doc/${pkg}/copyright`;
    const copyright = existsSync(file) ? readFileSync(file, 'utf8') : '';
    const { license, problem } = libraryLicense(pkg, copyright);
    for (const reason of [problem, originProblem(version, madison.get(pkg))]) {
      if (reason) problems.push(`${pkg} ${version}: ${reason}`);
    }
    writeFileSync(join(folder, 'copyright', `${pkg}.txt`), copyright);
    const libraries = packages.get(pkg).map((path) => `\`${basename(path)}\``);
    const url = `https://launchpad.net/ubuntu/+source/${source}/${sourceVersion}`;
    rows.push(
      `| ${pkg} | ${version} | ${license} | [${source} ${sourceVersion}](${url}) | ${libraries.join(', ')} |`,
    );
  }
  if (problems.length > 0) {
    for (const problem of problems) console.log(`::error::${problem}`);
    process.exitCode = 1;
  } else {
    // The copyright files refer to these texts instead of repeating them.
    cpSync('/usr/share/common-licenses', join(folder, 'common-licenses'), {
      recursive: true,
      dereference: true,
    });
    const system = /^PRETTY_NAME="(.*)"$/m.exec(readFileSync('/etc/os-release', 'utf8'))[1];
    writeFileSync(
      join(folder, 'README.md'),
      `# System libraries in ${basename(image)}

The AppImage carries ${String(files.length)} shared libraries and helper programs from ${String(names.length)} packages of ${system}. Their code is unchanged: the packaging tool only strips their symbols and sets where they look for each other. BalanceLab itself is MIT-licensed; its own dependencies are in \`THIRD_PARTY_NOTICES.md\`.

- **License texts:** \`copyright/<package>.txt\` holds Ubuntu's copyright file of each package. The common licenses it refers to are in \`common-licenses/\`.
- **License column:** the license of the package as a whole, or of the library itself where the two differ. The copyright file has the details for each source file.
- **Source code:** the link opens the exact source package on Launchpad, Ubuntu's build service.
- **Replacing a library:** run \`./${basename(image)} --appimage-extract\`, replace the file in \`squashfs-root/usr/lib\`, then start \`squashfs-root/AppRun\`.

| Package | Version | License | Source package | Files |
|---|---|---|---|---|
${rows.join('\n')}
`,
    );
    mkdirSync(output, { recursive: true });
    execFileSync('tar', ['-czf', join(resolve(output), `${name}.tar.gz`), '-C', work, name]);
    console.log(
      `${String(files.length)} files from ${String(names.length)} packages: ${name}.tar.gz`,
    );
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
