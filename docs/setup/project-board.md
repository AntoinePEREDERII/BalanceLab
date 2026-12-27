# The Projects board

The board shows the state of the issues and pull requests. **Labels are the source of truth** (spec §15.6): change a label, not a card. The `project-sync` workflow (`.github/workflows/project-sync.yml`) updates the card within a minute or two, and overwrites a card that was moved by hand at the latest during the next night.

## What the cards show

The first line that applies wins.

| Issue | Status |
|---|---|
| closed | Done |
| `status:blocked` | Backlog |
| an open pull request, not a draft, closes it | In review |
| `status:in-progress` | In progress |
| `status:ready` | Ready |
| anything else, `status:triage` included | Backlog |

| Pull request | Status |
|---|---|
| merged or closed | Done |
| draft | In progress |
| open | In review |

**Priority** and **Size** come from the `prio:` and `size:` labels, and are empty without one. An issue closed before it was on the board is not added.

The cards of pull requests from forks are updated once a day only, because GitHub gives those pull requests no secret.

## Owner steps

Until these steps are done, the workflow skips with a notice and nothing fails.

1. Create the board: `docs/setup/github-checklist.md`, Part B, step 3. The field names and options must be the same as there.
2. Create the token and store it: same file, Part B, step 4. The token needs the scope `project` only. It becomes the secret `PROJECT_TOKEN`, and the board number becomes the variable `PROJECT_NUMBER`.
3. Fill the board: repository → **Actions** → **project-sync** → **Run workflow**, on `dev`.

**When the token expires** (90 days), the workflow fails with "GitHub refused PROJECT_TOKEN". Create a new token and replace the value of the secret.
