---
description: Run the checks, open the pull request into dev, watch CI, and merge when option A allows it
argument-hint: "[issue number, default: from the branch name]"
---

Ship the current work branch. Issue: `$ARGUMENTS`, or the number in the branch name.

```bash
R=repos/AntoinePEREDERII/BalanceLab
```

1. **Local checks.**
   - Run every command of `CLAUDE.md` → Commands that touches what you changed: lint, typecheck, tests, coverage, Rust checks, E2E for UI changes.
   - All of them must pass locally. Paste failures into your notes, fix them, and run again.
2. **Definition of Done.** Walk the checklist in `CLAUDE.md`:
   - docs updated: PRT citations, ADR for contract changes, user docs for UI;
   - screenshots for UI changes;
   - a recording or scenario for device changes.
3. **Sync with `dev`:**
   - Not pushed yet: `git fetch origin dev && git rebase origin/dev`.
   - Already pushed: `git fetch origin dev && git merge origin/dev`.

   Re-run the checks if anything changed.
4. **Push:** `git push -u origin <branch>`. Never force-push.
5. **Open the PR into `dev`.**
   - Write the body from `.github/PULL_REQUEST_TEMPLATE.md`: summary, `Closes #<n>`, the checked Definition of Done, screenshots, and notes for the reviewer.
   - Create the PR and label it:
     ```bash
     gh api -X POST "$R/pulls" -f base=dev -f head=<branch> \
       -f title='<type>(<area>): <summary>' -F body=@pr-body.md --jq .number
     gh api -X POST "$R/issues/<pr>/labels" -f 'labels[]=type:<type>' -f 'labels[]=area:<area>'
     ```
   - Comment on the issue: "PR #<pr> opened."
6. **Watch CI:**
   ```bash
   SHA=$(gh api "$R/pulls/<pr>" --jq .head.sha)
   gh api "$R/commits/$SHA/check-runs?per_page=100" --jq '.check_runs[] | "\(.name): \(.status) \(.conclusion)"'
   ```
   - Fix every failure with new commits on the same branch. `review-gate` stays red until the Reviewer approves; that is expected.
   - While waiting, take a small unrelated task, or end your turn. Do not poll in a tight loop.
7. **Answer the review.** Reply to every finding: fix it, or explain why not. New commits remove `review:approved`, and the Reviewer looks again.
8. **Merge only under option A** (`.claude/rules/git-workflow.md`):
   - all checks green, `review-gate` included;
   - `review:approved` present;
   - mergeable;
   - no unresolved thread.

   ```bash
   gh api -X PUT "$R/pulls/<pr>/merge" -f merge_method=squash -f commit_title='<PR title> (#<pr>)'
   git push origin --delete <branch>
   ```
9. **After the merge:**
   - Check that the issue is closed.
   - Run step 1 of `/next-issue` to unblock the issues that waited on it.
   - Report in chat, in French: what changed, the PR link, and what comes next.
