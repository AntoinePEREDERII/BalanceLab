// What the board should show for an issue or a pull request (spec §15.6, issue #29).
// The table for people is in docs/setup/project-board.md: change both together.

/** The value after `prefix` of the first label that has it, in alphabetical order, or null. */
function labelValue(labels, prefix) {
  const label = labels.filter((name) => name.startsWith(prefix)).sort()[0];
  return label ? label.slice(prefix.length) : null;
}

function issueStatus({ state, labels, pullRequests }) {
  if (state !== 'OPEN') return 'Done';
  if (labels.includes('status:blocked')) return 'Backlog';
  if (pullRequests.some((pull) => pull.state === 'OPEN' && !pull.isDraft)) return 'In review';
  if (labels.includes('status:in-progress')) return 'In progress';
  if (labels.includes('status:ready')) return 'Ready';
  return 'Backlog';
}

function pullRequestStatus({ state, isDraft }) {
  if (state !== 'OPEN') return 'Done';
  return isDraft ? 'In progress' : 'In review';
}

/** The value of each board field; null means that the field is empty. */
export function boardValues(item) {
  return {
    Status: item.type === 'Issue' ? issueStatus(item) : pullRequestStatus(item),
    Priority: labelValue(item.labels, 'prio:'),
    Size: labelValue(item.labels, 'size:'),
  };
}
