// Reads what dpkg and apt say about the libraries of the AppImage (issue #98). Pure functions.

/** Hosts of Ubuntu's archive; GitHub's runners reach it through a mirror list. */
const UBUNTU_ARCHIVE =
  /^(?:https?:\/\/(?:[\w.-]+\.)?ubuntu\.com\/|mirror\+file:\/etc\/apt\/apt-mirrors\.txt)/;
/** The parts of the archive where Ubuntu accepts only software that anyone may redistribute. */
const FREE_COMPONENTS = new Set(['main', 'universe']);

/**
 * Packages whose copyright file gives the GPL for the package as a whole, or mentions it without
 * naming a main license. Each file was read by hand, in the Ubuntu 22.04 version that ships: the value is the license of the library
 * itself. Where the GPL covers other files only, such as tools or build scripts, it is left out.
 */
export const REVIEWED = {
  libatomic1: 'GPL-3+ with the GCC Runtime Library Exception',
  'libavahi-client3': 'LGPL-2+',
  'libavahi-common3': 'LGPL-2+',
  libblkid1: 'LGPL-2.1+',
  libcolord2: 'LGPL-2.1+',
  libdw1: 'LGPL-3+ or GPL-2+',
  libdw1t64: 'LGPL-3+ or GPL-2+',
  libelf1: 'LGPL-3+ or GPL-2+',
  libelf1t64: 'LGPL-3+ or GPL-2+',
  libffi8: 'MIT',
  libgcrypt20: 'LGPL-2.1+',
  'libglib2.0-0': 'LGPL-2+',
  'libglib2.0-dev': 'LGPL-2+',
  libgnutls30: 'LGPL-2.1+',
  libgnutls30t64: 'LGPL-2.1+',
  'libgssapi-krb5-2': 'MIT and other permissive licenses',
  'libgstreamer-gl1.0-0': 'LGPL-2+',
  'libgstreamer-plugins-base1.0-0': 'LGPL-2+',
  'libgstreamer1.0-0': 'LGPL-2+',
  'libidn2-0': 'LGPL-3+ or GPL-2+',
  // The one library that is GPL only: docs/adr/0006-third-party-licenses.md, case 4.
  libjbig0: 'GPL-2+',
  libk5crypto3: 'MIT and other permissive licenses',
  libkeyutils1: 'LGPL-2+',
  'libkrb5-3': 'MIT and other permissive licenses',
  libkrb5support0: 'MIT and other permissive licenses',
  libmount1: 'LGPL-2.1+',
  libproxy1v5: 'LGPL-2.1+',
  librtmp1: 'LGPL-2.1+',
  libselinux1: 'public domain',
  'libtasn1-6': 'LGPL-2.1+',
};

/** `dpkg-query -S` output -> Map from file name to the packages that install such a file. */
export function parseOwners(output) {
  const owners = new Map();
  for (const line of output.split('\n')) {
    const match = /^(?!diversion by )(.+?): (\/.*)$/.exec(line);
    if (!match) continue;
    const file = match[2].split('/').pop();
    const packages = owners.get(file) ?? new Set();
    for (const name of match[1].split(', ')) packages.add(name.replace(/:.*$/, ''));
    owners.set(file, packages);
  }
  return owners;
}

/** `apt-cache madison` output -> Map from package to its [{ version, url, component }]. */
export function parseMadison(output) {
  const rows = new Map();
  for (const line of output.split('\n')) {
    const [name, version, origin] = line.split('|').map((part) => part.trim());
    const match = /^(\S+) \S+\/(\S+) \S+ Packages$/.exec(origin ?? '');
    if (!match) continue;
    rows.set(name, [...(rows.get(name) ?? []), { version, url: match[1], component: match[2] }]);
  }
  return rows;
}

/** Why a package may not be redistributed with the app, or null. */
export function originProblem(version, rows = []) {
  const ubuntu = rows.filter(({ url }) => UBUNTU_ARCHIVE.test(url));
  const exact = rows.filter((row) => row.version === version);
  // The archive drops a version once it has a newer one, so the exact one may be missing.
  if (exact.length > 0 && !exact.some((row) => ubuntu.includes(row))) {
    return `installed from ${exact[0].url}, not from Ubuntu`;
  }
  if (ubuntu.length === 0) return 'not in the Ubuntu archive';
  const component = ubuntu.find((row) => !FREE_COMPONENTS.has(row.component))?.component;
  return component ? `from Ubuntu's "${component}", which allows restricted licenses` : null;
}

/** The license of `Files: *` in a machine-readable copyright file, or null. */
export function mainLicense(copyright) {
  if (!/^Format:/im.test(copyright)) return null;
  for (const paragraph of copyright.split(/\n[ \t]*\n/)) {
    if (!/^Files:\s*\*\s*$/im.test(paragraph)) continue;
    return /^License:[ \t]*(\S.*)$/im.exec(paragraph)?.[1].trim() ?? null;
  }
  return null;
}

/** The GPL, but not the LGPL, by name or in full. */
const MENTIONS_GPL = /(?<![A-Za-z])GPL|(?<!Lesser\s+|Library\s+)General\s+Public\s+License/i;

/** `{ license }` to print for a package, or `{ problem }`. */
export function libraryLicense(name, copyright) {
  if (!copyright.trim()) return { problem: 'no copyright file' };
  const reviewed = Object.hasOwn(REVIEWED, name) ? REVIEWED[name] : null;
  if (reviewed) return { license: reviewed };
  const main = mainLicense(copyright);
  if (main && /^A?GPL/i.test(main) && !/\bor\b/i.test(main)) {
    return { problem: `${main} for the whole package: read its copyright file, then REVIEWED` };
  }
  if (!main && MENTIONS_GPL.test(copyright)) {
    return { problem: 'mentions the GPL: read its copyright file, then REVIEWED' };
  }
  return { license: main ?? 'see the text' };
}
