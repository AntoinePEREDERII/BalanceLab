# Owner checklist — GitHub and Claude setup

The owner does these steps by hand: the Claude cloud session cannot change repository settings, and some of them must be the owner's decision anyway. The steps are in order. Each one gives the exact place and the values.

This order replaces spec §17 (decision D14). The repository goes **public before the first thread runs CI**. On GitHub Free, a private repository has:
- no rulesets;
- no Pages;
- no secret scanning;
- no CodeQL;
- no private vulnerability reporting;
- no `windows-11-arm` runners;
- capped Actions minutes.

**Already done by Claude on 2026-12-18:**
- the repository renamed to `BalanceLab` (done by the owner);
- the branches `archive/prototype-2025` and `dev` (from the old `main`);
- 42 labels and 7 milestones (`tools/github/`);
- 42 backlog issues, #1 to #42. Four are ready for the threads (#1, #5, #11, #30). The five labelled `needs-human` are yours, #31 first;
- the cloud environment `BalanceLab` (Part A, step 8: only check it).

---

## Part A — before the first thread (today)

### 1. About box (repository home page)

On the repository's **Code** tab, click the gear icon next to **About**:
- **Description:** `Open-source balance & weight assessment for physiotherapy, compatible with the Wii Balance Board (not affiliated with Nintendo).`
- **Website:** `https://antoineperederii.github.io/BalanceLab/` (the web demo).
- **Topics:** `balance-board`, `posturography`, `physiotherapy`, `rehabilitation`, `tauri`, `esp32`, `open-hardware`, `wii-balance-board`.
- Click **Save changes**.

### 2. Settings → General

- **Default branch:**
  1. Click the switch icon (⇄) next to `main`.
  2. Choose `dev` and click **Update**.
  3. Confirm with *I understand, update the default branch*.

  New PRs then target `dev`, and threads clone `dev`.
- **Features:**
  - Wikis: off.
  - Issues: on.
  - Discussions: on. Then, in the **Discussions** tab, keep the categories Announcements, Q&A, Ideas and Show and tell. General and Polls are optional.
  - Projects: on.
- **Pull Requests:**
  - Allow merge commits: off.
  - Allow squash merging: on, with the default message **Pull request title**.
  - Allow rebase merging: off.
  - Always suggest updating pull request branches: on.
  - **Allow auto-merge:** on.
  - Automatically delete head branches: on.

### 3. Settings → Actions → General

- **Actions permissions:** keep *Allow all actions and reusable workflows*. Threads pin every action by commit SHA.
- **Workflow permissions:**
  - choose **Read and write permissions**;
  - tick **Allow GitHub Actions to create and approve pull requests** (release-please needs it);
  - click **Save**.

### 4. Review and merge the launch-kit pull request

Claude opens it from `claude/inspiring-brahmagupta-j8y2y9` into `dev` once you agree.
1. Read **Files changed**. The essentials are `CLAUDE.md`, `.claude/rules/`, `docs/setup/claude-project-instructions.md` and `README.md`.
2. The **review-gate** check is red: no `review:approved` label yet. As the reviewer of this bootstrap PR:
   - add the label: right column → *Labels* → `review:approved`;
   - the check turns green. This also proves the gate works.
3. Click **Squash and merge**, then **Confirm**.

### 5. Make the repository public

Settings → General → **Danger Zone** → **Change visibility** → *Change to public*, then confirm.

The history contains no secrets (checked 2026-12-16). The README states that the project is under construction.

### 6. Settings → Advanced Security (older UI: *Code security and analysis*)

Turn on:
- **Private vulnerability reporting**;
- Dependency graph (on by default for public repositories);
- **Dependabot alerts** and **Dependabot security updates** (grouped security updates too);
- **Secret Protection / Secret scanning** and **Push protection**.

CodeQL comes in Part B, once there is code to scan.

### 7. Settings → Pages

**Build and deployment** → **Source:** **GitHub Actions**. The `pages` workflow (`.github/workflows/pages.yml`) deploys the web demo to <https://antoineperederii.github.io/BalanceLab/>: from `dev` until the first release is published, then from `main` only.

This choice creates the `github-pages` environment, which accepts deployments from the default branch (`dev`) only. Before the first release, also allow `main`:
1. Settings → **Environments** → **github-pages**.
2. **Deployment branches and tags** → **Add deployment branch or tag rule**.
3. Name pattern `main`, then **Add rule**. Keep the `dev` rule.

### 8. Claude cloud environment

Created on 2026-12-18, when you approved Claude's card. Check it in claude.ai/code → environment menu → **BalanceLab**:
- network *Limited*;
- *Allow package managers* ticked;
- 20 allowed domains;
- repository `AntoinePEREDERII/BalanceLab`.

If it is ever missing, create it with the values of `docs/setup/claude-environment.md`.

### 9. Claude Project

claude.ai/code → **Projects** → **New project**:
1. **Name:** `BalanceLab`.
2. **Repository:** `AntoinePEREDERII/BalanceLab` only.
3. **Project settings → Memory → Project instructions:** paste the text between the markers of `docs/setup/claude-project-instructions.md`.
4. **Project settings → Environment:** `BalanceLab`.
5. **Check the Claude GitHub App:** GitHub → your *Settings* → *Applications* → *Installed GitHub Apps* → **Claude** → *Configure*. **BalanceLab** must be in the repository access list. A renamed repository keeps its access.

### 10. Start T1

Only once the kit PR is merged (step 4): threads start from `dev`, and they read their prompt there.

In the Project's main conversation (the coordinator), paste the text inside the "Coordinator kickoff" box of `docs/agents/thread-prompts.md`, and nothing else. The coordinator starts T1 with a one-line message; T1 reads its own prompt from that file.

### Optional — archive tag

The cloud session cannot push tags. The archive branch is enough. To add the tag anyway, run from a computer with a clone:

```bash
git fetch origin && git tag prototype-2025 origin/archive/prototype-2025 && git push origin prototype-2025
```

---

## Part B — once T1's scaffold is merged (days 1–2)

### 1. Settings → Rules → Rulesets

Create each ruleset with **New ruleset** → **New branch ruleset**, enforcement **Active**, and no bypass.

| Ruleset | Target | Rules |
|---|---|---|
| `protect-main` | `main` | Restrict deletions · Require linear history · Require a pull request before merging (0 approvals) · Require status checks to pass (the names in `docs/setup/required-checks.md`, written by T1) · Block force pushes |
| `protect-dev` | `dev` | Restrict deletions · Require a pull request before merging (0 approvals) · Require status checks to pass (the same checks **plus `review-gate`**) · Block force pushes |
| `protect-archive` | `archive/*` | Restrict deletions · Restrict updates · Block force pushes |

Threads act with your GitHub identity. "Only the owner merges into `main`" is enforced by the agent rules, not by GitHub.

### 2. CodeQL

Settings → Advanced Security → **Code scanning** → CodeQL analysis → **Set up** → **Default** → **Enable CodeQL**.

### 3. Projects board

1. Your profile → **Projects** → **New project** → **Board**. Name: `BalanceLab`.
2. **Status** field options: Backlog, Ready, In progress, In review, Done.
3. Add fields:
   - **Priority**: single select P0, P1, P2, P3;
   - **Size**: S, M, L;
   - **Area**: optional.
4. Views:
   - Board;
   - Roadmap (by milestone);
   - "Needs you", with the filter `label:needs-human,needs-hardware`.
5. **⋯ → Workflows:**
   - *Auto-add to project* (repository BalanceLab, filter `is:issue,pr is:open`);
   - *Item closed* → Done;
   - *Pull request merged* → Done.
6. Link it to the repository: repository → **Projects** tab → **Link a project**.

### 4. Board-sync token

The `project-sync` workflow mirrors labels into the board (`docs/setup/project-board.md`). It needs a token, because GitHub Projects require GraphQL.

1. GitHub → *Settings* → *Developer settings* → *Personal access tokens* → **Tokens (classic)** → *Generate new token (classic)*:
   - **Note:** `BalanceLab project-sync`;
   - **Expiration:** 90 days (set a reminder);
   - **Scope:** `project` only.
2. Repository → *Settings* → *Secrets and variables* → *Actions*:
   - **Secrets** → *New repository secret*: `PROJECT_TOKEN` = the token;
   - **Variables** → *New repository variable*: `PROJECT_NUMBER` = the board number from its URL (`github.com/users/AntoinePEREDERII/projects/<number>`).
3. Fill the board: *Actions* → **project-sync** → **Run workflow**, on `dev`.

### 5. Notifications

- Repository → **Watch** → **Custom** → Issues, Pull requests, Releases, Discussions, Security alerts.
- Install **GitHub Mobile** to receive the `needs-human` mentions.

---

## Part C — after v0.1.0

`docs/setup/releasing.md` explains what each signing secret does.

1. Turn on two-factor authentication on GitHub if needed (SignPath requirement).
2. Apply to **SignPath Foundation** for free Windows code signing. Publish `docs/code-signing-policy.md` and add the secrets their documentation asks for.
3. **v0.2:** join the Apple Developer Program, then add the secrets:
   - `APPLE_CERTIFICATE` and `APPLE_CERTIFICATE_PASSWORD`;
   - `APPLE_SIGNING_IDENTITY`;
   - `APPLE_ID` and `APPLE_PASSWORD` (app-specific password);
   - `APPLE_TEAM_ID`.
4. **P2:** generate the Tauri updater key and add `TAURI_SIGNING_PRIVATE_KEY` and its password.
