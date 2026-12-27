import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { boardValues } from './mapping.mjs';
import { listOpen, readProject, syncItem } from './sync.mjs';

const issue = (labels, more = {}) => ({
  type: 'Issue',
  state: 'OPEN',
  labels,
  pullRequests: [],
  ...more,
});
const pull = (more) => ({
  type: 'PullRequest',
  state: 'OPEN',
  isDraft: false,
  labels: [],
  ...more,
});
const open = { state: 'OPEN', isDraft: false };
const draft = { state: 'OPEN', isDraft: true };

const STATUSES = [
  ['an issue without a status label', issue([]), 'Backlog'],
  ['status:triage', issue(['status:triage']), 'Backlog'],
  ['status:blocked', issue(['status:blocked']), 'Backlog'],
  [
    'status:blocked with an open pull request',
    issue(['status:blocked'], { pullRequests: [open] }),
    'Backlog',
  ],
  ['status:ready', issue(['status:ready']), 'Ready'],
  ['status:in-progress', issue(['status:in-progress']), 'In progress'],
  [
    'status:in-progress with a draft',
    issue(['status:in-progress'], { pullRequests: [draft] }),
    'In progress',
  ],
  [
    'status:in-progress with an open pull request',
    issue(['status:in-progress'], { pullRequests: [draft, open] }),
    'In review',
  ],
  [
    'a pull request closed without a merge',
    issue(['status:ready'], { pullRequests: [{ state: 'CLOSED', isDraft: false }] }),
    'Ready',
  ],
  [
    'a closed issue, whatever its labels',
    issue(['status:in-progress'], { state: 'CLOSED' }),
    'Done',
  ],
  ['an open pull request', pull(), 'In review'],
  ['a draft pull request', pull({ isDraft: true }), 'In progress'],
  ['a merged pull request', pull({ state: 'MERGED' }), 'Done'],
  ['a closed pull request', pull({ state: 'CLOSED' }), 'Done'],
];
for (const [name, item, expected] of STATUSES) {
  test(`${name} -> ${expected}`, () => {
    assert.equal(boardValues(item).Status, expected);
  });
}

test('priority and size come from the labels, the highest priority first', () => {
  const { Priority, Size } = boardValues(issue(['size:M', 'prio:P2', 'prio:P1']));
  assert.deepEqual([Priority, Size], ['P1', 'M']);
  const none = boardValues(issue([]));
  assert.deepEqual([none.Priority, none.Size], [null, null]);
});

test('every status, priority and size label of the repository is on the board', () => {
  const guide = readFileSync(
    new URL('../../docs/setup/github-checklist.md', import.meta.url),
    'utf8',
  );
  const labels = JSON.parse(
    readFileSync(new URL('../github/labels.json', import.meta.url), 'utf8'),
  );
  for (const { name } of labels.filter((label) => /^(prio|size):/.test(label.name))) {
    assert.match(guide, new RegExp(`\\b${name.split(':')[1]}\\b`));
  }
  assert.match(guide, /options: Backlog, Ready, In progress, In review, Done\./);
});

const select = (name, options) => ({
  id: `F-${name}`,
  name,
  options: options.map((option) => ({ id: `O-${option}`, name: option })),
});
const STATUS = select('Status', ['Backlog', 'Ready', 'In progress', 'In review', 'Done']);
const FIELDS = [
  {},
  STATUS,
  select('Priority', ['P0', 'P1', 'P2', 'P3']),
  select('Size', ['S', 'M', 'L']),
];

/** A board with one item of the repository; records the mutations. */
function fake(content, fields = FIELDS) {
  const mutations = [];
  const graphql = (query, variables) => {
    const mutation = /^mutation[^{]*\{\s*(\w+)/.exec(query)?.[1];
    if (mutation) {
      mutations.push([mutation, variables]);
      return Promise.resolve({ addProjectV2ItemById: { item: { id: 'NEW' } } });
    }
    if (query.includes('repositoryOwner')) {
      return Promise.resolve({
        repositoryOwner: { projectV2: { id: 'BOARD', fields: { nodes: fields } } },
      });
    }
    return Promise.resolve({ repository: { issueOrPullRequest: content } });
  };
  return { graphql, mutations };
}
const content = (labels, cards, more = {}) => ({
  type: 'Issue',
  id: 'I1',
  issueState: 'OPEN',
  labels: { nodes: labels.map((name) => ({ name })) },
  projectItems: { nodes: cards },
  ...more,
});
const card = (values) => ({ id: 'CARD', project: { id: 'BOARD' }, ...values });
async function sync({ graphql }) {
  return syncItem(graphql, await readProject(graphql, 'o', 1), 'o', 'r', 7);
}

test('only the fields that differ are written', async () => {
  const board = fake(
    content(
      ['status:ready', 'prio:P1'],
      [
        { id: 'OTHER', project: { id: 'OTHER-BOARD' } },
        card({ Status: { name: 'Backlog' }, Priority: { name: 'P1' }, Size: { name: 'L' } }),
      ],
    ),
  );
  const { changes } = await sync(board);
  assert.deepEqual(changes, ['Status = Ready', 'Size = empty']);
  const ids = { project: 'BOARD', item: 'CARD' };
  assert.deepEqual(board.mutations, [
    ['updateProjectV2ItemFieldValue', { ...ids, field: 'F-Status', option: 'O-Ready' }],
    ['clearProjectV2ItemFieldValue', { ...ids, field: 'F-Size' }],
  ]);
});

test('a missing card is added, unless the work is already done', async () => {
  const board = fake(content(['status:ready'], []));
  await sync(board);
  assert.deepEqual(
    board.mutations.map(([name]) => name),
    ['addProjectV2ItemById', 'updateProjectV2ItemFieldValue'],
  );
  assert.equal(board.mutations[1][1].item, 'NEW');
  const done = fake(content([], [], { issueState: 'CLOSED' }));
  await sync(done);
  assert.deepEqual(done.mutations, []);
});

test('a pull request returns the issues of this repository that it closes', async () => {
  const issues = {
    nodes: [
      { number: 3, repository: { nameWithOwner: 'O/r' } },
      { number: 4, repository: { nameWithOwner: 'other/r' } },
    ],
  };
  const merged = content([], [], {
    type: 'PullRequest',
    issueState: undefined,
    pullState: 'MERGED',
    isDraft: false,
    issues,
  });
  assert.deepEqual((await sync(fake(merged))).linked, [3]);
});

test('a board without Priority or Size works, one without Status does not', async () => {
  const item = content(['status:ready', 'prio:P1'], [card({})]);
  assert.deepEqual((await sync(fake(item, [STATUS]))).changes, ['Status = Ready']);
  await assert.rejects(sync(fake(item, [])), /no "Status" field/);
  await assert.rejects(sync(fake(item, [select('Status', ['Todo'])])), /no option "Ready"/);
});

test('listOpen reads every page of issues and pull requests', async () => {
  const pages = { issues: [[1, 2], [3]], pullRequests: [[4]] };
  const graphql = (query, { after }) => {
    const list = pages[/page: (\w+)/.exec(query)[1]];
    const index = Number(after ?? 0);
    return Promise.resolve({
      repository: {
        page: {
          nodes: list[index].map((number) => ({ number })),
          pageInfo: { hasNextPage: index + 1 < list.length, endCursor: String(index + 1) },
        },
      },
    });
  };
  assert.deepEqual(await listOpen(graphql, 'o', 'r'), [1, 2, 3, 4]);
});

test('without the secret, the script says so and succeeds', () => {
  const output = execFileSync(
    process.execPath,
    [fileURLToPath(new URL('run.mjs', import.meta.url)), '7'],
    {
      env: { PATH: process.env.PATH, PROJECT_TOKEN: '', PROJECT_NUMBER: '' },
      encoding: 'utf8',
    },
  );
  assert.match(
    output,
    /^::notice .*PROJECT_TOKEN and the variable PROJECT_NUMBER.*project-board\.md/,
  );
});
