// Monthly platform watch (spec §14.4, issue #28).
//   node tools/platform-watch/run.mjs            prints what it would change
//   node tools/platform-watch/run.mjs --write    creates and updates the issues
// Needs GH_TOKEN and GITHUB_REPOSITORY. Without them, it prints every deadline as a new issue.
import { readFileSync } from 'node:fs';
import { findDeadlines, planChanges } from './deadlines.mjs';

const LABELS = ['platform-watch', 'type:chore', 'area:release', 'status:triage'];
const write = process.argv.includes('--write');
const {
  GH_TOKEN: token,
  GITHUB_REPOSITORY: repository,
  GITHUB_API_URL: api = 'https://api.github.com',
} = process.env;
if (write && !(token && repository))
  throw new Error('--write needs GH_TOKEN and GITHUB_REPOSITORY');

async function request(url, options = {}) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`${options.method ?? 'GET'} ${url}: HTTP ${response.status}`);
  return response.json();
}

function github(path, method = 'GET', body = undefined) {
  return request(`${api}/repos/${repository}/${path}`, {
    method,
    headers: { accept: 'application/vnd.github+json', authorization: `Bearer ${token}` },
    ...(body && { body: JSON.stringify(body) }),
  });
}

async function readIssues() {
  const issues = [];
  for (let page = 1; ; page += 1) {
    const batch = await github(
      `issues?labels=platform-watch&state=all&per_page=100&page=${String(page)}`,
    );
    issues.push(...batch);
    if (batch.length < 100) return issues;
  }
}

// Everything is read before the first write, so a failed read changes nothing.
const watch = JSON.parse(readFileSync(new URL('watch.json', import.meta.url), 'utf8'));
const products = {};
for (const product of new Set(watch.map((entry) => entry.product))) {
  const data = await request(`https://endoflife.date/api/v1/products/${product}/`);
  products[product] = data.result.releases;
}
const today = new Date().toISOString().slice(0, 10);
const deadlines = findDeadlines(watch, products, today);
const changes = planChanges(deadlines, token && repository ? await readIssues() : []);

console.log(`${String(deadlines.length)} end(s) of life within 6 months of ${today}:`);
for (const { title, date } of deadlines) console.log(`- ${date}  ${title}`);
console.log(`${String(changes.length)} change(s)${write ? '' : ' (dry run)'}:`);
for (const { action, number, title, body, comment } of changes) {
  console.log(`- ${action}${number ? ` #${String(number)}` : ''}: ${title}`);
  if (!write) continue;
  if (action === 'create') {
    await github('issues', 'POST', { title, body, labels: LABELS });
  } else {
    await github(`issues/${String(number)}`, 'PATCH', { title, body });
    await github(`issues/${String(number)}/comments`, 'POST', { body: comment });
  }
}
