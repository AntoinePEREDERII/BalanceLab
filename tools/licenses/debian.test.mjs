import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  libraryLicense,
  mainLicense,
  originProblem,
  parseMadison,
  parseOwners,
} from './debian.mjs';

const dep5 = (license) => `Format: https://example.org/copyright-format/1.0/
Upstream-Name: demo

Files: debian/*
License: GPL-3+

Files: *
Copyright: someone
License: ${license}
 Some text.
`;

test('dpkg-query output gives the packages of each file name', () => {
  const owners = parseOwners(
    [
      'libtiff6:amd64: /usr/lib/x86_64-linux-gnu/libtiff.so.6',
      'libone:amd64, libtwo:amd64: /usr/lib/libshared.so',
      'libthree: /opt/libshared.so',
      'diversion by dash from: /bin/sh',
      'local diversion from: /usr/lib/libxslt.so.1.1.39',
      'local diversion to: /usr/lib/xslt-ubuntu/libxslt.so.1.1.39',
    ].join('\n'),
  );
  assert.deepEqual(
    [...owners.get('libtiff.so.6')],
    [['libtiff6', '/usr/lib/x86_64-linux-gnu/libtiff.so.6']],
  );
  assert.deepEqual([...owners.get('libshared.so').keys()], ['libone', 'libtwo', 'libthree']);
  assert.equal(owners.size, 2);
});

test('packages must come from the free parts of the Ubuntu archive', () => {
  const rows = parseMadison(`
    libtiff6 | 4.5.1-4ubuntu2.7 | http://azure.archive.ubuntu.com/ubuntu noble-updates/main amd64 Packages
      libone | 1.0 | mirror+file:/etc/apt/apt-mirrors.txt jammy/universe amd64 Packages
      libone | 2.0~ppa1 | https://ppa.launchpadcontent.net/someone/ppa/ubuntu jammy/main amd64 Packages
      libtwo | 1.0 | http://archive.ubuntu.com/ubuntu jammy/multiverse amd64 Packages
    libthree | 1.0 | https://archive.ubuntu.com.example.org/ubuntu jammy/main amd64 Packages
  `);
  assert.equal(originProblem('4.5.1-4ubuntu2.7', rows.get('libtiff6')), null);
  // Replaced in the archive since the machine was installed.
  assert.equal(originProblem('4.5.1-4ubuntu2.6', rows.get('libtiff6')), null);
  assert.equal(originProblem('1.0', rows.get('libone')), null);
  assert.match(originProblem('2.0~ppa1', rows.get('libone')), /ppa\.launchpadcontent\.net/);
  assert.match(originProblem('1.0', rows.get('libtwo')), /multiverse/);
  assert.match(originProblem('1.0', rows.get('libthree')), /not from Ubuntu/);
  assert.match(originProblem('1.0', undefined), /not in the Ubuntu archive/);
});

test('the main license is the one of "Files: *"', () => {
  assert.equal(mainLicense(dep5('LGPL-2.1+')), 'LGPL-2.1+');
  assert.equal(mainLicense('This package was made by someone.\nLicense: MIT\n'), null);
});

test('a GPL-only package is refused until somebody has read it', () => {
  assert.deepEqual(libraryLicense('libdemo', dep5('LGPL-2.1+')), { license: 'LGPL-2.1+' });
  assert.deepEqual(libraryLicense('libdemo', dep5('GPL-2+ or MIT')), { license: 'GPL-2+ or MIT' });
  assert.match(libraryLicense('libdemo', dep5('GPL-2+')).problem, /GPL-2\+/);
  assert.match(libraryLicense('libdemo', dep5('AGPL-3')).problem, /AGPL-3/);
  assert.deepEqual(libraryLicense('libmount1', dep5('GPL-2+')), { license: 'LGPL-2.1+' });
  assert.deepEqual(libraryLicense('libdemo', 'Free text.'), { license: 'see the text' });
  assert.match(
    libraryLicense('libdemo', 'Under the GNU General\n Public License 2.').problem,
    /GPL/,
  );
  assert.match(libraryLicense('libdemo', 'See common-licenses/GPL-2.').problem, /GPL/);
  assert.deepEqual(libraryLicense('libdemo', 'The GNU Lesser General Public License (LGPL).'), {
    license: 'see the text',
  });
  assert.match(libraryLicense('libmount1', '').problem, /no copyright file/);
});
