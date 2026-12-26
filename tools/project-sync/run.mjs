// Mirrors labels and pull request state into the Projects board (spec §15.6, issue #29).
//   node tools/project-sync/run.mjs <number>   one issue or pull request, and the issues it closes
//   node tools/project-sync/run.mjs            every open issue and pull request
// Needs PROJECT_TOKEN, PROJECT_NUMBER and GITHUB_REPOSITORY. Owner steps: docs/setup/project-board.md.
import { listOpen, readProject, syncItem } from './sync.mjs';

const {
  PROJECT_TOKEN: token,
  PROJECT_NUMBER: projectNumber,
  GITHUB_REPOSITORY: repository = '',
  GITHUB_GRAPHQL_URL: url = 'https://api.github.com/graphql',
} = process.env;

async function graphql(query, variables) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(30_000),
  });
  if (response.status === 401) {
    throw new Error(
      'GitHub refused PROJECT_TOKEN. It may have expired: docs/setup/project-board.md',
    );
  }
  if (!response.ok) throw new Error(`GraphQL: HTTP ${String(response.status)}`);
  const { data, errors } = await response.json();
  if (errors) throw new Error(`GraphQL: ${errors.map((error) => error.message).join('; ')}`);
  return data;
}

async function main() {
  const missing = [
    !token && 'the secret PROJECT_TOKEN',
    !projectNumber && 'the variable PROJECT_NUMBER',
  ].filter(Boolean);
  if (missing.length > 0) {
    console.log(
      `::notice title=Board not synchronised::Missing: ${missing.join(' and ')}. The owner steps are in docs/setup/project-board.md.`,
    );
    return;
  }
  const [owner, repo] = repository.split('/');
  const project = await readProject(graphql, owner, Number(projectNumber));
  const argument = process.argv[2];
  const queue = argument ? [Number(argument)] : await listOpen(graphql, owner, repo);
  // A Set also visits what is added while it is read, once each.
  const numbers = new Set(queue);
  for (const number of numbers) {
    const { changes, linked } = await syncItem(graphql, project, owner, repo, number);
    console.log(`#${String(number)}: ${changes.join(', ') || 'up to date'}`);
    for (const issue of linked) numbers.add(issue);
  }
}

try {
  await main();
} catch (error) {
  console.log(`::error::${error.message}`);
  process.exitCode = 1;
}
