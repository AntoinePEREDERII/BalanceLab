# Git workflow and merge policy

## Branches

| Branch | Purpose | Who writes |
|---|---|---|
| `main` | Released versions only | The owner merges the release PR from `dev`. Nobody pushes to it. |
| `dev` | Integration; the default branch; every PR targets it | Only squash merges of reviewed PRs. Nobody pushes to it. |
| `<type>/<issue>-<slug>` | One work branch per issue | The thread or contributor working on the issue |
| `archive/prototype-2025` | The 2025 Java prototype, kept for history | Nobody. Never delete it. |

- **Work branch names:**
  - `<type>` is one of `feat`, `fix`, `docs`, `test`, `refactor`, `chore`, `spike`, `research`.
  - The slug is short kebab-case, for example `feat/42-calibration-codec` or `spike/17-macos-l2cap`.
- **Start every branch from the latest `origin/dev`:** `git fetch origin dev && git switch -c feat/42-calibration-codec origin/dev`.

## Commits

- **Conventional Commits:**
  - Format: `type(scope): summary` in the imperative, at most 72 characters.
  - The scope is the area: `protocol`, `simulator`, `device`, `signal`, `clinical`, `storage`, `games`, `controller`, `ui`, `desktop`, `firmware`, `hardware`, `ci`, `release` or `docs`.
  - Example: `feat(device): retry the calibration read three times`.
- Small commits that each build and pass tests. Reference the issue in the body (`Refs #42`).
- The attribution trailers your session prescribes are fine. Never write model identifiers in commits, code, docs or PR texts.
- **Never commit:**
  - secrets or tokens;
  - personal or health data;
  - generated build output;
  - binaries over 5 MB.

  Golden traces go gzipped in `fixtures/golden/` (≤ 5 MB each).

## Pull requests

- **One issue, one PR:** small and focused. Split large work into several PRs that each leave `dev` green.
- **Target `dev`.** Title: Conventional Commit format. Body: `.github/PULL_REQUEST_TEMPLATE.md`, with `Closes #N`.
- **Keeping the branch current:**
  - **Before the first push** only, you may rebase on `origin/dev`.
  - **After the first push** never rewrite history: bring `dev` in with `git merge origin/dev`. Squash merge keeps `dev` linear anyway.
- **Never force-push** (`--force`, `--force-with-lease`), never rewrite published history, and never delete another thread's branch.

## Merge policy — option A (spec §16.5)

A thread may squash-merge **its own** PR into `dev` only when **all** of these hold:

1. Every check on the PR head is `success`, including `review-gate`. A skipped check counts only if it is skipped by design (for example a path filter).
2. The PR carries the label `review:approved`. The Reviewer thread (T10) adds it after `/review-pr`. New commits remove it automatically.
3. The branch is up to date with `dev`, or GitHub reports it mergeable without conflicts.
4. The PR is not a draft and has no unresolved review thread.

The merge itself:

```bash
gh api -X PUT repos/AntoinePEREDERII/BalanceLab/pulls/57/merge \
  -f merge_method=squash -f commit_title='feat(protocol): parse the calibration block (#57)'
```

After the merge:
- delete the work branch: `git push origin --delete feat/42-calibration-codec`;
- check that the issue closed;
- update any issue that the merge unblocks (see `/groom`).

**Bootstrap exception:** the owner reviews and merges T1's first PRs, because neither the Reviewer thread nor the rulesets exist yet.

## Never

- Push to `main` or `dev`, or merge anything into `main`.
- Force-push, rewrite history, or delete tags or protected branches.
- Change repository settings, rulesets, branch protection, secrets, variables, webhooks, deploy keys or Actions permissions.
- Approve or merge a PR you did not author. The Reviewer adds `review:approved` but never merges.
- Disable, skip or weaken a check to get a PR merged.
