// Writes the values of mapping.mjs to the board. `graphql(query, variables)` is passed in.
import { boardValues } from './mapping.mjs';

const PROJECT = `query ($owner: String!, $number: Int!) {
  repositoryOwner(login: $owner) {
    ... on ProjectV2Owner {
      projectV2(number: $number) {
        id
        fields(first: 50) {
          nodes { ... on ProjectV2SingleSelectField { id name options { id name } } }
        }
      }
    }
  }
}`;

const VALUE = '{ ... on ProjectV2ItemFieldSingleSelectValue { name } }';
const COMMON = `id labels(first: 50) { nodes { name } }
  projectItems(first: 20) {
    nodes {
      id
      project { id }
      Status: fieldValueByName(name: "Status") ${VALUE}
      Priority: fieldValueByName(name: "Priority") ${VALUE}
      Size: fieldValueByName(name: "Size") ${VALUE}
    }
  }`;
const ITEM = `query ($owner: String!, $repo: String!, $number: Int!) {
  repository(owner: $owner, name: $repo) {
    issueOrPullRequest(number: $number) {
      type: __typename
      ... on Issue {
        ${COMMON}
        issueState: state
        pullRequests: closedByPullRequestsReferences(first: 20) { nodes { state isDraft } }
      }
      ... on PullRequest {
        ${COMMON}
        isDraft
        pullState: state
        issues: closingIssuesReferences(first: 20) { nodes { number repository { nameWithOwner } } }
      }
    }
  }
}`;

const OPEN = (connection) => `query ($owner: String!, $repo: String!, $after: String) {
  repository(owner: $owner, name: $repo) {
    page: ${connection}(states: OPEN, first: 100, after: $after) {
      nodes { number }
      pageInfo { hasNextPage endCursor }
    }
  }
}`;

const ADD = `mutation ($project: ID!, $content: ID!) {
  addProjectV2ItemById(input: { projectId: $project, contentId: $content }) { item { id } }
}`;
const SET = `mutation ($project: ID!, $item: ID!, $field: ID!, $option: String!) {
  updateProjectV2ItemFieldValue(input: {
    projectId: $project, itemId: $item, fieldId: $field, value: { singleSelectOptionId: $option }
  }) { projectV2Item { id } }
}`;
const CLEAR = `mutation ($project: ID!, $item: ID!, $field: ID!) {
  clearProjectV2ItemFieldValue(input: { projectId: $project, itemId: $item, fieldId: $field }) {
    projectV2Item { id }
  }
}`;

export async function readProject(graphql, owner, number) {
  const project = (await graphql(PROJECT, { owner, number })).repositoryOwner?.projectV2;
  if (!project)
    throw new Error(`no board number ${String(number)} for ${owner}: check PROJECT_NUMBER`);
  const fields = new Map(
    project.fields.nodes
      .filter((field) => field.name)
      .map(({ id, name, options }) => [
        name,
        { id, options: new Map(options.map((o) => [o.name, o.id])) },
      ]),
  );
  if (!fields.has('Status')) throw new Error('the board has no "Status" field');
  return { id: project.id, fields };
}

/** Every open issue and pull request. */
export async function listOpen(graphql, owner, repo) {
  const numbers = [];
  for (const connection of ['issues', 'pullRequests']) {
    let after = null;
    do {
      const { nodes, pageInfo } = (await graphql(OPEN(connection), { owner, repo, after }))
        .repository.page;
      numbers.push(...nodes.map((node) => node.number));
      after = pageInfo.hasNextPage ? pageInfo.endCursor : null;
    } while (after);
  }
  return numbers;
}

/**
 * Updates one card. Returns what changed, and the issues that a pull request closes: their
 * status depends on it.
 */
export async function syncItem(graphql, project, owner, repo, number) {
  const content = (await graphql(ITEM, { owner, repo, number })).repository.issueOrPullRequest;
  const values = boardValues({
    ...content,
    // Two enums in GitHub's schema, so one query cannot read both under one name.
    state: content.issueState ?? content.pullState,
    labels: content.labels.nodes.map((label) => label.name),
    pullRequests: content.pullRequests?.nodes ?? [],
  });
  const linked = (content.issues?.nodes ?? [])
    .filter(
      (issue) => issue.repository.nameWithOwner.toLowerCase() === `${owner}/${repo}`.toLowerCase(),
    )
    .map((issue) => issue.number);

  let card = content.projectItems.nodes.find((item) => item.project.id === project.id);
  if (!card) {
    // Work that was finished before the board existed stays out of it.
    if (values.Status === 'Done') return { changes: [], linked };
    const added = await graphql(ADD, { project: project.id, content: content.id });
    card = added.addProjectV2ItemById.item;
  }

  const changes = [];
  for (const [name, value] of Object.entries(values)) {
    const field = project.fields.get(name);
    // Priority and Size are optional on the board.
    if (!field || (card[name]?.name ?? null) === value) continue;
    const ids = { project: project.id, item: card.id, field: field.id };
    if (value === null) {
      await graphql(CLEAR, ids);
    } else {
      const option = field.options.get(value);
      if (!option) throw new Error(`the board field "${name}" has no option "${value}"`);
      await graphql(SET, { ...ids, option });
    }
    changes.push(`${name} = ${value ?? 'empty'}`);
  }
  return { changes, linked };
}
