---
description: Claim the next agent-ready issue (optionally in one area) and create its work branch
argument-hint: "[area, e.g. protocol | simulator | ui | desktop | firmware]"
---

Claim the next issue to work on. Area filter: `$ARGUMENTS` (empty = your thread's areas from `docs/agents/thread-prompts.md`).

```bash
R=repos/AntoinePEREDERII/BalanceLab
```

1. **Unblock first.** List open issues with `status:blocked` in the area:
   ```bash
   gh api "$R/issues?state=open&labels=status:blocked,area:<area>&per_page=100" \
     --jq '.[] | select(.pull_request | not) | "\(.number)\t\(.title)"'
   ```
   For each one:
   - Read the `**Blocked by:**` line of its body.
   - Fetch each listed issue: `gh api "$R/issues/<n>" --jq .state`.
   - If **all** are `closed` and nothing else blocks it (no `needs-human`), replace `status:blocked` with `status:ready`, and comment "Unblocked: #a, #b are closed."

2. **List candidates.** Take open issues labelled `agent-ready` + `status:ready` (+ `area:<area>`):
   - not assigned;
   - not labelled `needs-human`;
   - with no open PR that references them (`gh api "$R/pulls?state=open&per_page=100" --jq '.[].body'` mentions `#<n>`).

3. **Pick one.** Order by:
   1. priority: `prio:P0` before P1, P2, P3;
   2. milestone due date, earliest first;
   3. size: `size:S` before M before L when the priority is equal;
   4. issue number, lowest first.

   Skip `size:L` issues that `/groom` should split first, unless your thread prompt says otherwise.

4. **Claim it**:
   ```bash
   gh api -X DELETE "$R/issues/<n>/labels/status%3Aready"
   gh api -X POST "$R/issues/<n>/labels" -f 'labels[]=status:in-progress'
   ```
   Then comment as in `.claude/rules/communication.md`: thread, branch, a 3–6 step plan.

   If another thread claimed it in the meantime (the label is already `status:in-progress`), go back to step 2.

5. **Branch** from the latest `dev`:
   ```bash
   git fetch origin dev
   git switch -c <type>/<n>-<slug> origin/dev
   ```
   `<type>` is taken from the `type:` label: `feat`, `fix` (for `type:bug`), `docs`, `test`, `refactor`, `chore`, `spike` or `research`.

6. **Prepare:**
   - Read the issue, its comments, every spec section it cites, and the PRT facts it uses.
   - Restate the acceptance criteria as a checklist in your plan.
   - Start test-first.

If no issue qualifies, report it in chat in French. List the blocked issues and what blocks them, and suggest running `/groom`. Do not invent work outside the issues.
