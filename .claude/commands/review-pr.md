---
description: Review a pull request into dev against the Definition of Done and the rules, then approve with the review:approved label or request changes
argument-hint: "[PR number, default: every open PR into dev without review:approved]"
---

Review pull requests into `dev`. Target: `$ARGUMENTS`, or every open PR into `dev` that is not a draft and lacks `review:approved`, oldest first.

You are the Reviewer (`.claude/agents/reviewer.md`). You never push to the PR branch and never merge. You only comment and label.

```bash
R=repos/AntoinePEREDERII/BalanceLab
gh api "$R/pulls?state=open&base=dev&per_page=100" \
  --jq '.[] | select(.draft | not) | select([.labels[].name] | index("review:approved") | not) | "\(.number)\t\(.title)"'
```

For each PR:

1. **Context.**
   - Read the PR, the linked issue (`Closes #n`) with its acceptance criteria, and the spec sections they cite.
   - Read the diff: `gh api "$R/pulls/<pr>/files?per_page=100" --jq '.[].filename'`, then the files.
2. **Run it.**
   - `git fetch origin pull/<pr>/head:review-<pr> && git switch review-<pr>`.
   - Run the checks of `CLAUDE.md` → Commands that the diff touches.
   - Check CI on the head SHA. Every check except `review-gate` must be green before you approve.
3. **Checklist.** Each item passes, or becomes a finding:
   - [ ] Acceptance criteria of the issue met; scope limited to the issue.
   - [ ] Tests first or alongside, meaningful, deterministic (seeded); coverage kept ≥ 90 % on core packages; no skipped or weakened test.
   - [ ] Architecture invariants (`CLAUDE.md`):
     - same raw reports on every transport;
     - logic in TypeScript;
     - contracts changed only with an ADR.
   - [ ] Protocol facts cited by PRT ID. No value without a dossier entry. Facts marked `verify` stay configurable.
   - [ ] Clean-room: nothing copied from GPL or unknown-license code; new dependencies have permissive licenses (`.claude/rules/clean-room.md`).
   - [ ] Medical and trademark wording; quality flags on every result; no personal data in fixtures or logs (`.claude/rules/medical-and-trademark.md`).
   - [ ] Docs updated; screenshots for UI; recording or scenario for device changes.
   - [ ] Conventional Commit title; small, focused diff; no secrets, no model identifiers, no generated files.
   - [ ] Security basics: no new network access, no `eval`/shell injection, the local API bound to 127.0.0.1 only.
4. **Post one review** with event `COMMENT`, numbered findings, blocking ones first:
   ```bash
   gh api -X POST "$R/pulls/<pr>/reviews" -f event=COMMENT -F body=@review.md
   ```
   For line comments, send a JSON body instead:
   ```bash
   gh api -X POST "$R/pulls/<pr>/reviews" --input review.json
   # review.json: {"event":"COMMENT","body":"...","comments":[{"path":"packages/x.ts","line":12,"body":"..."}]}
   ```
5. **Decide.**
   - No blocking finding:
     ```bash
     gh api -X POST "$R/issues/<pr>/labels" -f 'labels[]=review:approved'
     ```
     The `review-gate` check turns green. The author thread merges.
   - Blocking findings: do not label. The review lists exactly what must change.
6. **Re-review** after new commits. The gate removes `review:approved` on every push. Check only that the findings were addressed and that nothing new broke, then label again.
7. Report in chat, in French: the PRs reviewed, the approvals, and the main findings.
