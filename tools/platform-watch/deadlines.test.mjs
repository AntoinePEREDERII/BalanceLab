// Fixtures: endoflife.date answers recorded on 2026-12-25, reduced to the fields we read.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { addMonths, findDeadlines, planChanges } from './deadlines.mjs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const watch = JSON.parse(read('watch.json'));
const products = Object.fromEntries(
  readdirSync(new URL('fixtures/', import.meta.url)).map((file) => [
    file.replace('.json', ''),
    JSON.parse(read(`fixtures/${file}`)).result.releases,
  ]),
);
const summary = (today) => findDeadlines(watch, products, today).map((d) => [d.date, d.key]);
/** Applies changes the way GitHub would, so that a second run sees their result. */
function apply(changes, issues) {
  const next = issues.map((issue) => ({ ...issue }));
  for (const change of changes) {
    if (change.action === 'create') {
      next.push({ number: next.length + 1, state: 'open', title: change.title, body: change.body });
    } else {
      const issue = next.find((candidate) => candidate.number === change.number);
      Object.assign(issue, { title: change.title, body: change.body });
    }
  }
  return next;
}

test('addMonths keeps the day, or uses the last day of a shorter month', () => {
  assert.equal(addMonths('2026-12-25', 6), '2027-06-25');
  assert.equal(addMonths('2027-08-31', 6), '2028-02-29');
  assert.equal(addMonths('2027-12-31', 6), '2028-06-30');
});

test('lists the recorded ends of life within 6 months, soonest first', () => {
  assert.deepEqual(summary('2026-12-25'), [
    ['2027-04-17', 'github-actions-runner-images/ubuntu-22.04'],
    ['2027-06-01', 'ubuntu/22.04'],
  ]);
});

test('the window includes the day exactly 6 months ahead, not the next one', () => {
  const runner = 'github-actions-runner-images/ubuntu-22.04';
  const reported = (today) => summary(today).some(([, key]) => key === runner);
  assert.equal(reported('2026-10-16'), false);
  assert.equal(reported('2026-10-17'), true);
});

test('a listed release is still reported after its end, a pattern match is not', () => {
  const keys = summary('2027-10-13').map(([, key]) => key);
  assert.ok(keys.includes('ubuntu/22.04'));
  assert.ok(!keys.some((key) => key.startsWith('windows/11-25h2')));
  assert.ok(summary('2027-10-12').some(([, key]) => key === 'windows/11-25h2-w'));
});

test('a listed release that ended without a date is reported', () => {
  const ended = {
    ...products,
    macos: products.macos.map((r) => ({ ...r, isEol: r.name === '15' })),
  };
  const found = findDeadlines(watch, ended, '2026-12-25').filter((d) => d.key.startsWith('macos/'));
  assert.deepEqual(
    found.map((d) => [d.date, d.key]),
    [['2026-12-25', 'macos/15']],
  );
});

test('missing or malformed data is an error, never silence', () => {
  const run = (changed) => () => findDeadlines(watch, { ...products, ...changed }, '2026-12-25');
  assert.throws(run({ macos: undefined }), /no data for macos/);
  assert.throws(run({ macos: products.macos.slice(1) }), /no longer lists macos 27/);
  assert.throws(run({ windows: [] }), /nothing matches/);
  assert.throws(run({ nodejs: [{ name: '26', label: '26', isEol: false }] }), /unexpected data/);
});

test('running twice creates each issue once', () => {
  const deadlines = findDeadlines(watch, products, '2026-12-25');
  const first = planChanges(deadlines, []);
  assert.deepEqual(
    first.map((change) => change.action),
    ['create', 'create'],
  );
  assert.match(first[0].title, /^Platform watch: GitHub runner Ubuntu 22\.04 ends on 2027-04-17$/);
  assert.deepEqual(planChanges(deadlines, apply(first, [])), []);
});

test('a new date updates the open issue and keeps what people wrote', () => {
  const [deadline] = findDeadlines(watch, products, '2026-12-25');
  const [created] = apply(planChanges([deadline], []), []);
  const issue = { ...created, body: `${created.body.replace('- [ ]', '- [x]')}\nA note.` };
  const moved = { ...deadline, date: '2027-05-01' };
  const changes = planChanges([moved], [issue]);
  assert.equal(changes.length, 1);
  assert.equal(changes[0].number, issue.number);
  assert.match(changes[0].title, /2027-05-01$/);
  assert.match(changes[0].body, /- \[x\]/);
  assert.match(changes[0].body, /A note\.$/);
  assert.ok(!changes[0].body.includes('2027-04-17'));
  assert.match(changes[0].comment, /from 2027-04-17 to \*\*2027-05-01\*\*/);
  assert.deepEqual(planChanges([moved], apply(changes, [issue])), []);
});

test('a closed issue is not opened again, and unrelated issues are ignored', () => {
  const [deadline] = findDeadlines(watch, products, '2026-12-25');
  const [created] = apply(planChanges([deadline], []), []);
  assert.deepEqual(planChanges([deadline], [{ ...created, state: 'closed' }]), []);
  const unrelated = { number: 9, state: 'open', title: 'Other', body: null };
  assert.equal(planChanges([deadline], [unrelated]).length, 1);
});

test('watch.json follows the versions the repository uses', () => {
  const watched = (product) =>
    watch.filter((entry) => entry.product === product).flatMap((entry) => entry.releases);
  assert.deepEqual(watched('nodejs'), [read('../../.nvmrc').trim()]);
  const { packageManager } = JSON.parse(read('../../package.json'));
  assert.deepEqual(watched('pnpm'), [/^pnpm@(\d+)\./.exec(packageManager)[1]]);

  // `-latest` labels follow GitHub's newest image; every fixed label needs a watched image.
  const images = {
    'ubuntu-22.04': 'ubuntu-22.04',
    'windows-11-arm': 'windows-11-vs2026-arm64',
  };
  const workflows = new URL('../../.github/workflows/', import.meta.url);
  const labels = readdirSync(workflows).flatMap((file) =>
    [
      ...readFileSync(new URL(file, workflows), 'utf8').matchAll(
        /\b(?:ubuntu|windows|macos|xcode)-\d[\w.-]*/g,
      ),
    ].map(([label]) => label),
  );
  assert.ok(labels.length > 0);
  for (const label of new Set(labels)) {
    assert.ok(
      watched('github-actions-runner-images').includes(images[label]),
      `${label} is not watched`,
    );
  }

  const policy = read('../../docs/support-policy.md');
  assert.match(
    policy,
    new RegExp(
      `major versions: ${watched('macos')
        .join(', ')
        .replace(/, (\d+)$/, ' and $1')} `,
    ),
  );
  for (const version of watched('ubuntu')) assert.ok(policy.includes(`${version} LTS`));
});
