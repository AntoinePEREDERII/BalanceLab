// Pure logic of the platform watch (spec §14.4, issue #28): no network, no clock.

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const MARKER = /<!-- platform-watch: (\S+) (\d{4}-\d{2}-\d{2}) -->/;

/** The same day `months` later, or the last day of that month when it is shorter. */
export function addMonths(isoDate, months) {
  const [year, month, day] = isoDate.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, month + months, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 + months, Math.min(day, lastDay)))
    .toISOString()
    .slice(0, 10);
}

/**
 * Lists the ends of life up to `months` months after `today`, soonest first.
 * `products` maps each endoflife.date product to its list of releases.
 *
 * A release listed by name is reported even after its end, because the project still relies on
 * it. A `pattern` covers versions that come and go, so its past ends are ignored.
 */
export function findDeadlines(watch, products, today, months = 6) {
  const limit = addMonths(today, months);
  const deadlines = [];
  for (const entry of watch) {
    const releases = products[entry.product];
    if (!Array.isArray(releases)) throw new Error(`no data for ${entry.product}`);
    const pattern = entry.pattern && new RegExp(entry.pattern);
    const selected = pattern
      ? releases.filter((release) => pattern.test(release.name))
      : entry.releases.map((name) => {
          const release = releases.find((candidate) => candidate.name === name);
          if (!release) throw new Error(`endoflife.date no longer lists ${entry.product} ${name}`);
          return release;
        });
    if (selected.length === 0)
      throw new Error(`${entry.product}: nothing matches ${entry.pattern}`);

    for (const { name, label, isEol, eolFrom } of selected) {
      if (typeof isEol !== 'boolean' || (eolFrom !== null && !ISO_DATE.test(eolFrom))) {
        throw new Error(`unexpected data for ${entry.product} ${name}`);
      }
      // Over, but without a published date: report it as ending today.
      const date = eolFrom ?? (isEol ? today : null);
      if (date === null || date > limit || (pattern && date < today)) continue;
      deadlines.push({
        key: `${entry.product}/${name}`,
        title: `${entry.name} ${label}`,
        date,
        affects: entry.affects,
        source: `https://endoflife.date/${entry.product}`,
      });
    }
  }
  return deadlines.sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key));
}

function issueTitle({ title, date }) {
  return `Platform watch: ${title} ends on ${date}`;
}

function issueBody({ key, title, date, affects, source }) {
  return `<!-- platform-watch: ${key} ${date} -->
**${title}** reaches its end of life on **${date}** (source: ${source}).

**What it affects:** ${affects}

## To do before this date
- [ ] Decide what replaces it, or that nothing changes.
- [ ] Update \`docs/support-policy.md\`, and \`docs/install.md\` with \`docs/install.fr.md\` if users are concerned.
- [ ] Update the workflows and tool versions that rely on it.
- [ ] Update \`tools/platform-watch/watch.json\`.

Opened by the monthly platform watch (\`.github/workflows/platform-watch.yml\`). It updates this issue if the date changes, and does not open it again once it is closed.
`;
}

/**
 * Compares the deadlines with the existing `platform-watch` issues, open and closed.
 * An issue is recognised by the marker in its body, so people may rename and edit it.
 */
export function planChanges(deadlines, issues) {
  const known = new Map();
  for (const issue of issues) {
    const [, key, date] = MARKER.exec(issue.body ?? '') ?? [];
    if (!key) continue;
    // An open issue wins over a closed one about the same release.
    if (!known.has(key) || issue.state === 'open') known.set(key, { ...issue, date });
  }
  const changes = [];
  for (const deadline of deadlines) {
    const issue = known.get(deadline.key);
    if (!issue) {
      changes.push({ action: 'create', title: issueTitle(deadline), body: issueBody(deadline) });
    } else if (issue.state === 'open' && issue.date !== deadline.date) {
      changes.push({
        action: 'update',
        number: issue.number,
        title: issue.title.replaceAll(issue.date, deadline.date),
        // Only the date changes: ticked boxes and notes stay.
        body: issue.body.replaceAll(issue.date, deadline.date),
        comment: `The end of life moved from ${issue.date} to **${deadline.date}** (source: ${deadline.source}).`,
      });
    }
  }
  return changes;
}
