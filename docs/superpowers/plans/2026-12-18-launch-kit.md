# Launch Kit Implementation Plan (Plan 1)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make `AntoinePEREDERII/BalanceLab` and the Claude Code Project ready for autonomous development threads, without writing any application code.

**Architecture:**
- Scripts apply what GitHub's REST API lets a cloud session write: labels, milestones, refs and issues.
- Everything a thread must know lives in the repository: `CLAUDE.md`, `.claude/`, `docs/`. The owner reviews it in one pull request into `dev`.
- The session proxy refuses settings writes. Those settings go to the owner as click-by-click steps in `docs/setup/github-checklist.md`.

**Tech Stack:**
- Markdown and GitHub issue forms (YAML).
- One GitHub Actions workflow.
- Python 3 (standard library) driving `gh api` (REST only).
- The Claude cloud-environment tools.

## Global Constraints

- **Spec:** `docs/superpowers/specs/2026-12-16-balancelab-design.md` (approved 2026-12-18). The spec wins on any conflict.
- **Repository:** `AntoinePEREDERII/BalanceLab`. The owner renamed it from WiiHealth before 2026-12-18; old URLs redirect. Owner handle: `@AntoinePEREDERII`.
- **Scope:** no application code (spec §24). Only tooling scripts and one workflow (`review-gate`).
- **Languages:** the repository is in English. Chat with the owner is in French. The app UI and the README are in French and English.
- **Medical disclaimer, verbatim:** "BalanceLab is not a medical device. It is a support tool for assessment and rehabilitation and does not provide any diagnosis."
- **Trademark notice, verbatim:** "BalanceLab is not affiliated with, endorsed or sponsored by Nintendo. Wii and Wii Balance Board are trademarks of Nintendo."
- **Licenses:**
  - code: MIT, "Copyright (c) 2025-2026 Antoine Perederii and BalanceLab contributors";
  - hardware: CERN-OHL-P-2.0;
  - docs and clinical protocols: CC BY 4.0.
- **Branches:** `main` holds releases. `dev` is the integration branch and the default branch. Work branches are `<type>/<issue>-<slug>`. Conventional Commits, squash merge.
- **Autonomy, option A (spec §16.5):** a thread merges its own PR into `dev` only when CI is green and the PR has `review:approved`. Threads never push to `main` or `dev`, never merge into `main`, never force-push, and never change settings.
- **GitHub from cloud sessions:**
  - REST through `gh api` only. GraphQL and the `gh pr` / `gh issue` porcelain are refused.
  - The proxy refuses the settings, Actions, Pages, security, secrets, environments and collaborators endpoints (probed 2026-12-18, see below).
- **Size limit:** the Project instructions stay at or under 16,000 characters.
- **Cloud environment "BalanceLab":**
  - network *Limited*, with *Allow package managers* on;
  - the 20 hosts of spec §16.3;
  - no variables, and an empty setup script.
- **Hardware day (J+21):** 2027-01-06.
- **Never in the repository:** the owner's e-mail address, model identifiers, or secrets.
- **Outward actions:** the owner's "Tu fais tout de ton côté" (2026-12-18) covers labels, milestones, refs, issues and kit commits on the work branch. Opening the kit PR is asked for explicitly.

### Capabilities probed on 2026-12-18

| Operation from this session | Result |
|---|---|
| Read repo, branches, labels, milestones, rulesets, topics | allowed |
| `PATCH /repos/{o}/{r}` (description, features, merge options, default branch) | refused: "Repository settings writes are not permitted through this proxy" |
| `actions/permissions*`, `actions/secrets`, `actions/variables` | refused |
| `pages`, `vulnerability-alerts`, `automated-security-fixes`, `environments`, `collaborators` | refused |
| `code-scanning/default-setup` | "Code scanning is not enabled" (private repository) |
| `licenses/*`, `codes_of_conduct/*` | refused (not repository-scoped). License texts come from npm `spdx-license-list@6.12.0`; the Contributor Covenant 2.0 text comes from npm `conduct@4.0.0`, upgraded to 2.1. |
| Labels, milestones, issues, refs | to verify in Tasks 1, 2 and 9 |

**Consequence — owner checklist order change:**
- The repository goes public **before** the first thread runs CI.
- While private on GitHub Free, it has:
  - no rulesets;
  - no Pages;
  - no secret scanning;
  - no CodeQL;
  - no private vulnerability reporting;
  - no `windows-11-arm` runners;
  - Actions minutes capped by the plan.
- This change is recorded in the spec as D14.

## File structure

| Path | Responsibility |
|---|---|
| `tools/github/labels.json` | Label taxonomy (spec §15.4, plus `type:epic` and `status:triage`) |
| `tools/github/milestones.json` | Milestones and due dates (spec §15.5) |
| `tools/github/sync.py` | Idempotent label and milestone sync through `gh api` |
| `CLAUDE.md` | Repository map, commands, workflow, GitHub REST cheat sheet, Definition of Done, pitfalls |
| `.claude/rules/*.md` | `git-workflow`, `clean-room`, `medical-and-trademark`, `testing`, `communication` |
| `.claude/commands/*.md` | `/next-issue`, `/ship`, `/review-pr`, `/hw-report`, `/groom`, `/release-check` |
| `.claude/agents/*.md` | Eight role briefs, usable as subagents or as a thread's role |
| `docs/setup/claude-project-instructions.md` | Text pasted into the Project settings (≤ 16,000 chars between markers) |
| `docs/setup/claude-environment.md` | Environment name, network, hosts, setup-script draft |
| `docs/setup/github-checklist.md` | Owner's click-by-click checklist, in the new order |
| `docs/agents/thread-prompts.md` | Starter prompts T1–T10, generic, hardware day |
| `.github/ISSUE_TEMPLATE/*.yml` | Forms: bug, feature, hardware report, clinical protocol, agent task, plus `config.yml` |
| `.github/PULL_REQUEST_TEMPLATE.md`, `.github/CODEOWNERS` | PR checklist (Definition of Done), default reviewer |
| `.github/workflows/review-gate.yml` | Required check: the PR into `dev` has `review:approved` |
| `README.md`, `README.fr.md` | Public front page (EN/FR) with both disclaimers |
| `LICENSE`, `LICENSES/CC-BY-4.0.txt`, `LICENSES/CERN-OHL-P-2.0.txt` | Licenses |
| `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, `SUPPORT.md` | Community health files |
| Spec (modify) | Status approved, rename done, D14, §15.4 extra labels, §17 order |

Scratch files, not committed:
- `$S/check_kit.py`: the content contracts below, used as the kit's test;
- `$S/backlog.md`: seed issues;
- `$S/create_issues.py`;
- `$S` is `/tmp/claude-0/s/654743320404/scratchpad/kit`.

---

### Task 1: Labels and milestones

**Files:**
- Create: `tools/github/labels.json`, `tools/github/milestones.json`, `tools/github/sync.py`

**Interfaces:**
- Produces: `python3 tools/github/sync.py {labels|milestones} --repo OWNER/REPO [--dry-run]`.
  - It prints one line per change and ends with `N change(s) applied` or `N change(s) planned (dry run)`.
  - Label names used by every later task are the `name` fields below.

- [ ] **Step 1: Write the label taxonomy**

<!-- file: tools/github/labels.json -->
```json
[
  {"name": "type:feat", "color": "a2eeef", "description": "New feature or capability", "renameFrom": ["enhancement"]},
  {"name": "type:bug", "color": "d73a4a", "description": "Something is not working", "renameFrom": ["bug"]},
  {"name": "type:docs", "color": "0075ca", "description": "Documentation only", "renameFrom": ["documentation"]},
  {"name": "type:research", "color": "5319e7", "description": "Investigation that produces knowledge: protocol facts, literature, measurements"},
  {"name": "type:spike", "color": "d4c5f9", "description": "Time-boxed technical experiment with a documented outcome (ADR)"},
  {"name": "type:chore", "color": "ededed", "description": "Tooling, maintenance or housekeeping"},
  {"name": "type:test", "color": "bfd4f2", "description": "Tests only"},
  {"name": "type:refactor", "color": "fef2c0", "description": "Code change without behaviour change"},
  {"name": "type:epic", "color": "3e4b9e", "description": "Large body of work, split into issues with /groom"},
  {"name": "area:protocol", "color": "c5def5", "description": "Board protocol codec (packages/protocol) and protocol dossier (docs/protocol)"},
  {"name": "area:simulator", "color": "c5def5", "description": "Virtual board, virtual Link, body model and replay (packages/simulator)"},
  {"name": "area:device", "color": "c5def5", "description": "BoardSession driver and transports (packages/device, packages/transport)"},
  {"name": "area:signal", "color": "c5def5", "description": "Signal processing and weighing (packages/signal)"},
  {"name": "area:clinical", "color": "c5def5", "description": "Clinical test protocols and metrics (packages/clinical, docs/clinical)"},
  {"name": "area:storage", "color": "c5def5", "description": "Data model, persistence and exports (packages/storage)"},
  {"name": "area:games", "color": "c5def5", "description": "Mini-games (packages/games)"},
  {"name": "area:controller", "color": "c5def5", "description": "The board as an input device: controller mode and local API"},
  {"name": "area:ui", "color": "c5def5", "description": "React UI and design system (packages/ui, apps/web)"},
  {"name": "area:desktop", "color": "c5def5", "description": "Tauri shell and Rust native crates (apps/desktop, crates/)"},
  {"name": "area:firmware", "color": "c5def5", "description": "ESP32 Link firmware and Link serial protocol (firmware/, packages/link-protocol)"},
  {"name": "area:hardware", "color": "c5def5", "description": "Case, PCB and real-hardware test plans (hardware/, docs/hardware)"},
  {"name": "area:ci", "color": "c5def5", "description": "GitHub Actions workflows and repository automation"},
  {"name": "area:release", "color": "c5def5", "description": "Installers, signing, GitHub Releases and Pages"},
  {"name": "area:docs", "color": "c5def5", "description": "User and developer documentation"},
  {"name": "prio:P0", "color": "b60205", "description": "Required for the hardware test (M0-M1)"},
  {"name": "prio:P1", "color": "d93f0b", "description": "v0.2 Health/Physio or v0.3 Games & Controller"},
  {"name": "prio:P2", "color": "fbca04", "description": "Next (v0.4+)"},
  {"name": "prio:P3", "color": "c2e0c6", "description": "Lab or long term"},
  {"name": "size:S", "color": "d4f1f9", "description": "Small: one focused PR, about half a day of agent work"},
  {"name": "size:M", "color": "9fd5e8", "description": "Medium: one PR, about one to two days of agent work"},
  {"name": "size:L", "color": "4aa3c7", "description": "Large: several PRs; split it with /groom when possible"},
  {"name": "status:triage", "color": "e4e669", "description": "New: not yet groomed"},
  {"name": "status:ready", "color": "0e8a16", "description": "Groomed and unblocked: can be claimed"},
  {"name": "status:in-progress", "color": "1d76db", "description": "Claimed: a thread or a contributor is working on it"},
  {"name": "status:blocked", "color": "e11d21", "description": "Waiting on another issue or on the owner"},
  {"name": "agent-ready", "color": "8a63d2", "description": "Fully specified: an autonomous Claude thread may take it"},
  {"name": "needs-human", "color": "e99695", "description": "Needs a decision or an action from the owner"},
  {"name": "needs-hardware", "color": "f9d0c4", "description": "Can only be validated with the real board or an ESP32"},
  {"name": "review:approved", "color": "2ea44f", "description": "Reviewer checklist passed; required by the review-gate check"},
  {"name": "platform-watch", "color": "6f42c1", "description": "Upcoming end of life of a platform or dependency"},
  {"name": "good first issue", "color": "7057ff", "description": "Good for newcomers"},
  {"name": "help wanted", "color": "008672", "description": "Extra attention is needed"}
]
```

- [ ] **Step 2: Write the milestones**

GitHub stores only the date: it returns `due_on` at 00:00:00Z whatever time is sent, so the script compares the first 10 characters.

<!-- file: tools/github/milestones.json -->
```json
[
  {"title": "M0 Foundations", "due_on": "2026-12-22T12:00:00Z", "description": "Monorepo, tooling, CI skeleton, package stubs with contracts, Tauri and web shells (thread T1). Spec §16.4, §19."},
  {"title": "M1 MVP for hardware test (v0.1.0-rc)", "due_on": "2027-01-05T12:00:00Z", "description": "Every P0 feature of spec §5: Link firmware and transport, Windows Bluetooth, macOS spike, board session, live measure, stable weighing, recorder, simulator, installers, J+21 test plan."},
  {"title": "M2 Hardware validation (v0.1.0)", "due_on": "2027-01-15T12:00:00Z", "description": "Hardware day 2027-01-06 (J+21): real-board test plan, golden traces, simulator fidelity report, v0.1.0 release."},
  {"title": "M3 Health/Physio (v0.2.0)", "due_on": "2027-02-28T12:00:00Z", "description": "P1 health features: profiles, Romberg test, weight distribution, PDF reports, weight tracking (spec §5)."},
  {"title": "M4 Games & Controller (v0.3.0)", "due_on": "2027-03-31T12:00:00Z", "description": "P1 games and controller features: Targets game, controller mode, Linux Bluetooth, 3D-printable case (spec §5)."},
  {"title": "M5 Advanced (v0.4+)", "due_on": "2027-06-30T12:00:00Z", "description": "P2 features of spec §5. Due date = end of Q2 2027."},
  {"title": "Lab", "description": "P3 experiments, unscheduled (spec §5)."}
]
```

- [ ] **Step 3: Write the sync script**

<!-- file: tools/github/sync.py -->
```python
#!/usr/bin/env python3
"""Sync GitHub labels or milestones from the JSON files next to this script.

Usage:
  python3 tools/github/sync.py labels     --repo OWNER/REPO [--dry-run]
  python3 tools/github/sync.py milestones --repo OWNER/REPO [--dry-run]

It talks to the GitHub REST API through an authenticated `gh` CLI (`gh api`)
and never uses GraphQL. It is idempotent and never deletes anything: labels or
milestones missing from the JSON files are reported and kept. A label with
"renameFrom" is renamed from the first old name found, so issues keep it.
Claude cloud sessions append a "Generated by Claude Code" footer to texts they
write; comparisons ignore it.
"""

from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from pathlib import Path
from urllib.parse import quote

HERE = Path(__file__).resolve().parent
FOOTER = re.compile(r"\s*---\s*_Generated by \[Claude Code\]\([^)]*\)_\s*$")


def clean(text: str | None) -> str:
    """Return the text without the footer that Claude cloud sessions append."""
    return FOOTER.sub("", text or "")


def gh(method: str, path: str, payload: dict | None = None):
    """Call `gh api` and return the decoded JSON response, or None if empty."""
    cmd = ["gh", "api", "-X", method, path]
    if payload is not None:
        cmd += ["--input", "-"]
    proc = subprocess.run(
        cmd,
        input=None if payload is None else json.dumps(payload),
        capture_output=True,
        text=True,
        check=False,
    )
    if proc.returncode != 0:
        detail = (proc.stderr or proc.stdout).strip()
        raise SystemExit(f"error: gh api {method} {path}: {detail}")
    return json.loads(proc.stdout) if proc.stdout.strip() else None


def get_all(path: str) -> list:
    """GET every page of a list endpoint, 100 items per page."""
    sep = "&" if "?" in path else "?"
    items: list = []
    page = 1
    while True:
        batch = gh("GET", f"{path}{sep}per_page=100&page={page}")
        items.extend(batch)
        if len(batch) < 100:
            return items
        page += 1


def label_path(repo: str, name: str) -> str:
    return f"repos/{repo}/labels/{quote(name, safe='')}"


def sync_labels(repo: str, dry_run: bool) -> int:
    wanted = json.loads((HERE / "labels.json").read_text(encoding="utf-8"))
    existing = {label["name"]: label for label in get_all(f"repos/{repo}/labels")}
    changes = 0
    for spec in wanted:
        name = spec["name"]
        body = {"color": spec["color"].lower(), "description": spec["description"]}
        current = existing.get(name)
        if current is None:
            old = next((o for o in spec.get("renameFrom", []) if o in existing), None)
            if old is not None:
                print(f"rename  {old!r} -> {name!r}")
                if not dry_run:
                    gh("PATCH", label_path(repo, old), {"new_name": name, **body})
                del existing[old]
            else:
                print(f"create  {name!r}")
                if not dry_run:
                    gh("POST", f"repos/{repo}/labels", {"name": name, **body})
            changes += 1
            continue
        same_color = current["color"].lower() == body["color"]
        same_text = clean(current.get("description")) == body["description"]
        if not (same_color and same_text):
            print(f"update  {name!r}")
            if not dry_run:
                gh("PATCH", label_path(repo, name), body)
            changes += 1
    others = sorted(set(existing) - {spec["name"] for spec in wanted})
    if others:
        print("kept (not managed): " + ", ".join(others))
    return changes


def sync_milestones(repo: str, dry_run: bool) -> int:
    wanted = json.loads((HERE / "milestones.json").read_text(encoding="utf-8"))
    existing = {m["title"]: m for m in get_all(f"repos/{repo}/milestones?state=all")}
    changes = 0
    for spec in wanted:
        body = {"title": spec["title"], "description": spec["description"]}
        if spec.get("due_on"):
            body["due_on"] = spec["due_on"]
        current = existing.get(spec["title"])
        if current is None:
            print(f"create  {spec['title']!r}")
            if not dry_run:
                gh("POST", f"repos/{repo}/milestones", body)
            changes += 1
            continue
        same_due = (current.get("due_on") or "")[:10] == (spec.get("due_on") or "")[:10]
        same_text = clean(current.get("description")) == spec["description"]
        if not (same_due and same_text):
            print(f"update  {spec['title']!r}")
            if not dry_run:
                gh("PATCH", f"repos/{repo}/milestones/{current['number']}", body)
            changes += 1
    others = sorted(set(existing) - {spec["title"] for spec in wanted})
    if others:
        print("kept (not managed): " + ", ".join(others))
    return changes


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("what", choices=["labels", "milestones"])
    parser.add_argument("--repo", required=True, help="OWNER/REPO")
    parser.add_argument("--dry-run", action="store_true", help="print changes, apply nothing")
    args = parser.parse_args(argv)
    sync = sync_labels if args.what == "labels" else sync_milestones
    changes = sync(args.repo, args.dry_run)
    print(f"{changes} change(s) {'planned (dry run)' if args.dry_run else 'applied'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
```

- [ ] **Step 4: Dry run**

Run: `python3 tools/github/sync.py labels --repo AntoinePEREDERII/BalanceLab --dry-run`
Expected:
- 3 `rename` lines: `enhancement`, `bug`, `documentation`;
- 37 `create` lines;
- `kept (not managed): duplicate, invalid, question, wontfix`;
- `40 change(s) planned (dry run)`.

Run: `python3 tools/github/sync.py milestones --repo AntoinePEREDERII/BalanceLab --dry-run`
Expected: 7 `create` lines and `7 change(s) planned (dry run)`.

- [ ] **Step 5: Apply, then prove idempotency**

Run both commands without `--dry-run`. Expected: `40 change(s) applied` and `7 change(s) applied`.
Run both again with `--dry-run`. Expected: `0 change(s) planned (dry run)` both times.
Observed on the first run: Claude cloud sessions append a "Generated by Claude Code" footer to milestone descriptions. The script removes it before comparing (`clean()`).

- [ ] **Step 6: Verify and commit**

Run: `gh api 'repos/AntoinePEREDERII/BalanceLab/labels?per_page=100' --jq length`. Expected: `46`.
Run: `gh api 'repos/AntoinePEREDERII/BalanceLab/milestones?state=all' --jq '.[].title'`. Expected: the 7 titles.

```bash
git add tools/github
git commit -m "chore(ci): add label and milestone sync tooling"
```

### Task 2: Archive and `dev` refs

**Files:** none (Git refs on GitHub).

**Interfaces:**
- Produces:
  - branch `archive/prototype-2025`;
  - tag `prototype-2025`;
  - branch `dev`.
- Each points to the current `main` (`e8ee134`).

- [ ] **Step 1: Create the refs through REST**

```bash
R=repos/AntoinePEREDERII/BalanceLab
MAIN=$(gh api $R/git/ref/heads/main --jq .object.sha)
gh api -X POST $R/git/refs -f ref=refs/heads/archive/prototype-2025 -f sha="$MAIN"
gh api -X POST $R/git/refs -f ref=refs/tags/prototype-2025 -f sha="$MAIN"
gh api -X POST $R/git/refs -f ref=refs/heads/dev -f sha="$MAIN"
```

Expected: three JSON objects with the matching `ref`.

If the proxy refuses, try `git push origin "$MAIN:refs/heads/dev"` (and the same for the others) once. If that is refused too, the owner creates the refs in the GitHub UI: `docs/setup/github-checklist.md` already has the steps.

**Outcome (2026-12-18):**
- The REST call was refused for all three refs.
- `git push` created `archive/prototype-2025` and `dev` at `e8ee134`.
- The tag push was refused (HTTP 403, policy denial, not retried). The tag becomes optional:
  - the archive branch already preserves the prototype;
  - the owner can add the tag later from a computer;
  - a `protect-archive` ruleset protects the branch once the repository is public.

- [ ] **Step 2: Verify**

Run: `gh api $R/git/matching-refs/heads --jq '.[].ref'` and `gh api $R/git/matching-refs/tags --jq '.[].ref'`.
Expected: `refs/heads/archive/prototype-2025`, `refs/heads/dev` and `refs/tags/prototype-2025`, all at `$MAIN`.

### Task 3: The repository's brain — `CLAUDE.md` and rules

**Files:**
- Create: `CLAUDE.md`
- Create: `.claude/rules/git-workflow.md`, `.claude/rules/clean-room.md`, `.claude/rules/medical-and-trademark.md`, `.claude/rules/testing.md`, `.claude/rules/communication.md`
- Test: `$S/check_kit.py` (Step 1)

**Interfaces:**
- Produces:
  - the label names of Task 1;
  - the branch names of Task 2;
  - command names `/next-issue`, `/ship`, `/review-pr`, `/hw-report`, `/groom` and `/release-check` (Task 4);
  - the "Blocked by:" line format used by the backlog (Task 9): `**Blocked by:** #12, #13`.

- [ ] **Step 1: Write the kit test (content contracts)**

<!-- file: scratch:check_kit.py -->
```python
#!/usr/bin/env python3
"""Check the launch kit against the content contracts of Plan 1.

Usage: check_kit.py REPO_ROOT   (needs PyYAML)
Prints one line per broken contract; exit code 1 if any.
"""
import json
import re
import sys
from pathlib import Path

import yaml

ROOT = Path(sys.argv[1]).resolve()
MED = ("BalanceLab is not a medical device. It is a support tool for assessment "
       "and rehabilitation and does not provide any diagnosis.")
TM = ("BalanceLab is not affiliated with, endorsed or sponsored by Nintendo. "
      "Wii and Wii Balance Board are trademarks of Nintendo.")
HOSTS = ["wiibrew.org", "www.wiibrew.org", "elixir.bootlin.com", "git.kernel.org",
         "lore.kernel.org", "pmc.ncbi.nlm.nih.gov", "www.ncbi.nlm.nih.gov", "physionet.org",
         "zenodo.org", "docs.espressif.com", "dl.espressif.com", "components.espressif.com",
         "bluepad32.readthedocs.io", "v2.tauri.app", "docs.rs", "developer.apple.com",
         "learn.microsoft.com", "endoflife.date", "code.claude.com", "dolphin-emu.org"]
RULES = ["git-workflow", "clean-room", "medical-and-trademark", "testing", "communication"]
COMMANDS = ["next-issue", "ship", "review-pr", "hw-report", "groom", "release-check"]
AGENTS = ["protocol-researcher", "simulator-engineer", "ui-engineer", "rust-native-engineer",
          "firmware-engineer", "clinical-scientist", "qa-release", "reviewer"]
FORMS = ["bug", "feature", "hardware-report", "clinical-protocol", "agent-task"]
CONTRACTS = {
    "CLAUDE.md": ["docs/superpowers/specs/2026-12-16-balancelab-design.md", "gh api",
                  "GraphQL", "Definition of Done", "PRT-", "2027-01-06", "review:approved",
                  "**Blocked by:**", "archive/prototype-2025"],
    ".claude/rules/git-workflow.md": ["`dev`", "`main`", "squash", "force-push", "feat/",
                                      "Conventional Commits", "review:approved", "pulls/"],
    ".claude/rules/clean-room.md": ["GPL", "PRT-", "two independent sources", "Never copy"],
    ".claude/rules/medical-and-trademark.md": [MED, TM, "quality flag", "pseudonym"],
    ".claude/rules/testing.md": ["90 %", "fast-check", "seed", "--trace off",
                                 "Never skip", "fabricate"],
    ".claude/rules/communication.md": ["French", "English", "needs-human",
                                       "@AntoinePEREDERII", "status:in-progress"],
    "docs/setup/claude-project-instructions.md": ["<!-- paste-start -->", "<!-- paste-end -->"],
    "docs/setup/claude-environment.md": HOSTS + ["Allow package managers", "corepack enable"],
    "docs/setup/github-checklist.md": ["Default branch", "Change visibility", "Rulesets",
                                       "PROJECT_TOKEN", "Allow auto-merge", "Read and write",
                                       "Private vulnerability reporting"],
    "docs/agents/thread-prompts.md": ["T1 ", "T2 ", "T3 ", "T4 ", "T5 ", "T6 ", "T7 ",
                                      "T8 ", "T9 ", "T10 ", "/next-issue", "Remote Control"],
    "README.md": [MED, TM, "README.fr.md", "MIT", "CERN-OHL-P-2.0", "CC BY 4.0"],
    "README.fr.md": ["README.md", "Nintendo", "dispositif médical"],
    "CONTRIBUTING.md": ["Conventional Commits", "GPL", "CODE_OF_CONDUCT.md", "CLAUDE.md"],
    "CODE_OF_CONDUCT.md": ["Contributor Covenant", "version 2.1", "caste, color"],
    "SECURITY.md": ["Report a vulnerability", "Security"],
    "SUPPORT.md": ["Discussions"],
    "LICENSE": ["Copyright (c) 2025-2026 Antoine Perederii and BalanceLab contributors"],
    "LICENSES/CC-BY-4.0.txt": ["Attribution 4.0 International"],
    "LICENSES/CERN-OHL-P-2.0.txt": ["CERN Open Hardware Licence Version 2 - Permissive"],
    ".github/PULL_REQUEST_TEMPLATE.md": ["Closes #", "Definition of Done"],
    ".github/CODEOWNERS": ["@AntoinePEREDERII"],
    ".github/workflows/review-gate.yml": ["review:approved", "name: review-gate"],
}
INSTR_MUST = ["AntoinePEREDERII/BalanceLab", "review:approved", "`dev`", "`main`", "French",
              "docs/agents/thread-prompts.md", "needs-human", "gh api", "2027-01-06"]
FORBIDDEN = [r"@gmail\.com", r"claude-(opus|sonnet|haiku|fable)-\d", r"\bTBD\b",
             r"\blorem\b"]
LABEL_RE = re.compile(r"`((?:type|area|prio|size|status):[A-Za-z0-9-]+|agent-ready|"
                      r"needs-human|needs-hardware|review:approved|platform-watch)`")

errors: list[str] = []
labels = {l["name"] for l in json.loads((ROOT / "tools/github/labels.json").read_text())}


def text(rel: str) -> str:
    path = ROOT / rel
    if not path.is_file():
        errors.append(f"missing file: {rel}")
        return ""
    return path.read_text(encoding="utf-8")


def front_matter(rel: str) -> dict:
    body = text(rel)
    match = re.match(r"^---\n(.*?)\n---\n", body, re.S)
    if not match:
        errors.append(f"{rel}: no front matter")
        return {}
    return yaml.safe_load(match.group(1)) or {}


for rel, needles in CONTRACTS.items():
    body = text(rel)
    for needle in needles:
        if body and needle not in body:
            errors.append(f"{rel}: missing {needle[:70]!r}")
for name in RULES:
    text(f".claude/rules/{name}.md")
for name in COMMANDS:
    if not front_matter(f".claude/commands/{name}.md").get("description"):
        errors.append(f"command {name}: no description")
for name in AGENTS:
    fm = front_matter(f".claude/agents/{name}.md")
    if fm.get("name") != name or not fm.get("description"):
        errors.append(f"agent {name}: front matter needs name={name} and a description")

instr = text("docs/setup/claude-project-instructions.md")
pasted = instr.split("<!-- paste-start -->")[-1].split("<!-- paste-end -->")[0].strip()
if len(pasted) > 16000:
    errors.append(f"project instructions: {len(pasted)} chars > 16000")
for needle in INSTR_MUST:
    if needle not in pasted:
        errors.append(f"project instructions: missing {needle!r}")

allowed_types = {"markdown", "input", "textarea", "dropdown", "checkboxes"}
for name in FORMS:
    rel = f".github/ISSUE_TEMPLATE/{name}.yml"
    try:
        form = yaml.safe_load(text(rel)) or {}
    except yaml.YAMLError as exc:
        errors.append(f"{rel}: invalid YAML: {exc}")
        continue
    for key in ("name", "description", "body"):
        if key not in form:
            errors.append(f"{rel}: missing key {key}")
    for label in form.get("labels", []):
        if label not in labels:
            errors.append(f"{rel}: unknown label {label}")
    for item in form.get("body", []):
        if item.get("type") not in allowed_types:
            errors.append(f"{rel}: bad body type {item.get('type')}")
        if item.get("type") != "markdown" and not (item.get("id") and item.get("attributes", {}).get("label")):
            errors.append(f"{rel}: field without id or label")
config = yaml.safe_load(text(".github/ISSUE_TEMPLATE/config.yml") or "{}") or {}
if "blank_issues_enabled" not in config or not config.get("contact_links"):
    errors.append("config.yml: needs blank_issues_enabled and contact_links")

kit = [p for p in ROOT.rglob("*") if p.is_file() and ".git" not in p.parts
       and "superpowers" not in p.parts and p.suffix in {".md", ".yml", ".json", ".py", ""}]
for path in kit:
    body = path.read_text(encoding="utf-8", errors="ignore")
    rel = path.relative_to(ROOT)
    for pattern in FORBIDDEN:
        if re.search(pattern, body, re.I):
            errors.append(f"{rel}: forbidden pattern {pattern}")
    for label in LABEL_RE.findall(body):
        if label not in labels:
            errors.append(f"{rel}: unknown label `{label}`")

print("\n".join(errors) if errors else "kit OK")
sys.exit(1 if errors else 0)
```

- [ ] **Step 2: Run the test to see it fail**

```bash
S=/tmp/claude-0/s/654743320404/scratchpad/kit
python3 -m venv $S/venv && $S/venv/bin/pip install -q pyyaml actionlint-py
$S/venv/bin/python $S/check_kit.py .
```
Expected: exit 1 and many `missing file:` lines.

- [ ] **Step 3: Write `CLAUDE.md`** with these sections, in this order:
  1. *What BalanceLab is*: 3 lines and a link to the spec.
  2. *State of the repository*:
     - Bootstrap: the 2025 prototype (`pom.xml`, `src/`) is archived on `archive/prototype-2025` and removed by T1.
     - Sections marked "(T1)" are completed by the Foundations thread.
  3. *Repository map*: the tree of spec §6.2.
  4. *Commands (T1)*: the planned pnpm and cargo commands, marked as planned.
  5. *Architecture invariants*:
     - every transport carries the same raw reports;
     - the TypeScript layer holds the logic, Rust stays thin;
     - contracts change only through an ADR;
     - coordinates as in spec §6.4.
  6. *Workflow*: `/next-issue` → branch → TDD → `/ship` → Reviewer → self-merge into `dev`.
  7. *GitHub from a cloud session*: a REST cheat sheet with exact `gh api` calls to:
     - list issues by label;
     - claim an issue;
     - comment;
     - create a PR;
     - read check runs;
     - add and remove labels;
     - squash-merge;
     - use the `ccr/auto_merge` and review-thread endpoints;
     - the line: GraphQL and porcelain are refused.
  8. *Issue conventions*:
     - `**Blocked by:** #N` lines;
     - `agent-ready` + `status:ready` means claimable.
  9. *Definition of Done* (spec §16.6, verbatim checklist).
  10. *Hardware reality*:
      - no board before 2027-01-06;
      - ESP32 originals only;
      - PRT facts are the only source of truth.
  11. *Pitfalls*:
      - big-endian values;
      - sensor order TR, BR, TL, BL;
      - calibration interpolation;
      - irregular timing;
      - `.claude/settings.json` is not applied in cloud threads;
      - no model identifiers in commits;
      - no personal data in logs or fixtures.
  12. *Glossary*: WBB, Link, J+21, PRT, COP, `.blrec`, golden trace, ADR.

- [ ] **Step 4: Write the five rules**:
  - `git-workflow`:
    - the branches;
    - branch naming `<type>/<issue>-<slug>`;
    - Conventional Commits with scopes = areas;
    - squash merge;
    - rebase on `origin/dev` only before the first push; after that, merge `dev` into the branch, never force-push;
    - the option-A merge conditions with the exact REST merge call;
    - the never-list;
    - no secrets, personal data or big binaries (golden traces go gzipped under `fixtures/golden/`, ≤ 5 MB each).
  - `clean-room`:
    - spec §8.1 rules 1–4;
    - the source table with licenses;
    - how to cite in code (`// PRT-05`) and in the dossier;
    - what is free to use (facts) versus never copied (code, comments, tables of GPL projects);
    - each new fact gets two independent sources or is marked `single-source`.
  - `medical-and-trademark`:
    - both texts verbatim, and where they must appear;
    - banned wording (diagnosis, fall risk, medical-grade, clinically validated) and allowed wording;
    - a quality flag on every result;
    - GDPR: local only, pseudonyms, no telemetry, diagnostics without personal data;
    - no Nintendo assets, descriptive use only.
  - `testing`:
    - TDD;
    - the tool per layer (spec §12);
    - 90 % line coverage on protocol, device, signal, clinical and link-protocol;
    - fast-check properties;
    - one simulator conformance test per PRT fact;
    - determinism by seed and virtual clock;
    - Playwright with `--trace off`;
    - Never skip, quarantine or weaken a test to get green;
    - never fabricate data, results or sources;
    - flaky tests get an issue.
  - `communication`:
    - English on GitHub, French with the owner in chat;
    - the claim protocol (`status:in-progress` + comment);
    - progress comments;
    - the `needs-human` format: numbered questions, options, a recommendation, one @AntoinePEREDERII mention;
    - batching during the holidays;
    - `status:blocked` with a reason;
    - the comment footer required by the cloud system prompt.

- [ ] **Step 5: Run the test.** Expected: no line mentions `CLAUDE.md` or `.claude/rules`.

- [ ] **Step 6: Commit** — `git add CLAUDE.md .claude/rules && git commit -m "docs(claude): add CLAUDE.md and thread rules"`.

### Task 4: Slash commands and agent briefs

**Files:**
- Create: `.claude/commands/{next-issue,ship,review-pr,hw-report,groom,release-check}.md`
- Create: `.claude/agents/{protocol-researcher,simulator-engineer,ui-engineer,rust-native-engineer,firmware-engineer,clinical-scientist,qa-release,reviewer}.md`

**Interfaces:**
- Consumes: the labels (Task 1), the "Blocked by" format and the cheat sheet (Task 3).
- Produces:
  - command front matter `description` and `argument-hint`;
  - agent front matter `name` (= file name) and `description`, with no `model` key.

- [ ] **Step 1: Write the commands.** Each is a numbered procedure with exact `gh api` calls:
  - `/next-issue [area]`:
    - first unblock `status:blocked` issues whose blockers are all closed;
    - pick `agent-ready` + `status:ready` in the area, by priority, then milestone due date, then size;
    - claim it;
    - branch from `origin/dev`;
    - read the issue and the spec sections, then plan.
  - `/ship`:
    - local checks from `CLAUDE.md`;
    - docs and Definition of Done;
    - sync with `dev`;
    - push;
    - open the PR into `dev` with the template and `Closes #N`;
    - watch the checks and fix failures;
    - merge only under option A, then report.
  - `/review-pr [number]`:
    - check out the PR;
    - run the checks;
    - walk the Definition of Done and the rules;
    - post a `COMMENT` review with findings;
    - add `review:approved` only when nothing blocks;
    - re-review after new commits.
  - `/hw-report <issue or text>`:
    - map each result to the test-plan step;
    - open `type:bug` / `type:research` issues;
    - update the PRT confidence levels;
    - turn recordings into golden traces.
  - `/groom`:
    - triage `status:triage`;
    - add acceptance criteria;
    - split `size:L` and epics;
    - set labels, milestone and blockers;
    - mark `agent-ready`;
    - post a summary for the owner.
  - `/release-check`:
    - the pre-release report for the `dev → main` PR: CI, changelog, installers, architecture guard, disclaimers, support policy, known issues;
    - never merges.
- [ ] **Step 2: Write the agents.** Each brief gives:
  - its mission;
  - the paths it owns;
  - its references (spec sections and PRT IDs);
  - its rules;
  - its "done" checklist.

  The reviewer brief says it never edits code in the PR it reviews.
- [ ] **Step 3: Run the test.** Expected: no line mentions `command` or `agent`.
- [ ] **Step 4: Commit** — `git add .claude/commands .claude/agents && git commit -m "docs(claude): add slash commands and agent briefs"`.

### Task 5: Setup guides and thread prompts

**Files:**
- Create: `docs/setup/claude-project-instructions.md`, `docs/setup/claude-environment.md`, `docs/setup/github-checklist.md`, `docs/agents/thread-prompts.md`

- [ ] **Step 1: Project instructions.** The pasted part sits between `<!-- paste-start -->` and `<!-- paste-end -->` and stays ≤ 16,000 characters. It contains:
  - the source-of-truth order: repo files, then the spec, then issues;
  - the **standing authorisation**:
    - it is the owner's explicit request that the general "never commit unless asked" preference needs;
    - it covers only `AntoinePEREDERII/BalanceLab`;
    - it lists exactly what is allowed and the never-list;
  - the coordinator role:
    - French with the owner;
    - launch order;
    - 3–5 threads, one per area;
    - monitoring and a daily summary;
    - no implementation work in the coordinator;
  - the thread role: start-up routine and stop conditions;
  - GitHub REST only;
  - the escalation format;
  - hardware reality;
  - the quality bar.
- [ ] **Step 2: Environment guide.** It covers:
  - the name;
  - *Limited* network with *Allow package managers*;
  - the 20 hosts, each with its purpose;
  - no variables;
  - an empty setup script at creation, plus the spec §16.3 draft;
  - ESP-IDF installed on demand;
  - how a thread proposes changes (approval card).
- [ ] **Step 3: GitHub checklist.** The owner's steps, in the new order:
  1. Settings → General: description, topics, features, PR options.
  2. Settings → Actions → General: *Read and write* plus *Allow GitHub Actions to create and approve pull requests*.
  3. Default branch → `dev`.
  4. Merge the kit PR.
  5. *Change visibility* → Public.
  6. Code security: *Private vulnerability reporting*, Dependabot, secret scanning with push protection.
  7. Pages → GitHub Actions.
  8. Claude environment and Project.
  9. Launch T1.
  10. After T1:
      - Rulesets `protect-main` / `protect-dev`;
      - CodeQL;
      - Projects board;
      - `PROJECT_TOKEN` and `PROJECT_NUMBER`;
      - notifications.

  Each step gives the exact menu path and the values. Refs fallback: create `dev` / `archive/prototype-2025` in the UI if Task 2 was refused.
- [ ] **Step 4: Thread prompts.** One prompt per thread:
  - T1 Foundations;
  - T2 Protocol & Simulator;
  - T3 Link;
  - T4 Windows BT;
  - T5 macOS BT;
  - T6 UI;
  - T7 Measure & Recorder;
  - T8 Distribution;
  - T9 Hardware test plan;
  - T10 Reviewer;
  - a generic prompt;
  - Hardware day (Remote Control).

  Each prompt gives:
  - its role brief (`.claude/agents/…`);
  - its areas;
  - its first issues;
  - its constraints;
  - its deliverables;
  - when to stop and report.
- [ ] **Step 5: Run the test.** Expected: no line mentions `docs/setup` or `thread-prompts`, and the project instructions length is ≤ 16000.
- [ ] **Step 6: Commit** — `git add docs/setup docs/agents && git commit -m "docs(setup): add Claude Project, environment and GitHub setup guides"`.

### Task 6: Community files and GitHub templates

**Files:**
- Create:
  - `README.md` (replace), `README.fr.md`;
  - `LICENSES/CC-BY-4.0.txt`, `LICENSES/CERN-OHL-P-2.0.txt`;
  - `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, `SUPPORT.md`;
  - `.github/ISSUE_TEMPLATE/{bug,feature,hardware-report,clinical-protocol,agent-task}.yml`, `.github/ISSUE_TEMPLATE/config.yml`;
  - `.github/PULL_REQUEST_TEMPLATE.md`, `.github/CODEOWNERS`.
- Modify: `LICENSE` (copyright line only).

- [ ] **Step 1: License texts.**
  - Extract `licenseText` for `CC-BY-4.0` and `CERN-OHL-P-2.0` from npm `spdx-license-list@6.12.0`, unmodified.
  - Change the `LICENSE` copyright line to the Global Constraints value.
- [ ] **Step 2: Code of Conduct.** Start from `conduct@4.0.0` `vendor/code-of-conduct.en.md` (Contributor Covenant 2.0) and apply the 2.1 changes:
  - add "caste, color," to the pledge list;
  - use the contact method "[INSERT CONTACT METHOD]", filled with GitHub's private reporting (Security tab → *Report a vulnerability*, title starting with "Code of Conduct") — never an e-mail address;
  - use the 2.1 attribution block (version 2.1 link, Mozilla enforcement ladder, FAQ and translations links).
- [ ] **Step 3: READMEs.**
  - Content:
    - tagline;
    - status (under construction, the first release targets M2);
    - both disclaimers;
    - modules;
    - connection options;
    - platforms;
    - roadmap table;
    - "How this project is built" (spec plus autonomous Claude Code threads, owner review);
    - contributing;
    - licenses (MIT / CERN-OHL-P-2.0 / CC BY 4.0, with links to `LICENSES/`);
    - acknowledgements;
    - a language switch.
  - `README.fr.md` is a faithful French translation; the disclaimers are also given in French.
- [ ] **Step 4: CONTRIBUTING, SECURITY, SUPPORT.**
  - CONTRIBUTING:
    - ways to help;
    - setup (points to `CLAUDE.md` commands);
    - workflow and Conventional Commits;
    - Definition of Done;
    - the clean-room rule (no GPL code);
    - medical and trademark rules;
    - licensing of contributions (inbound = outbound);
    - AI-assisted development.
  - SECURITY:
    - supported versions;
    - report through *Report a vulnerability*;
    - scope (app, Link firmware, local data);
    - response targets (best effort).
  - SUPPORT: Discussions (Q&A), issues through the forms, hardware reports.
- [ ] **Step 5: Issue forms.**
  - Form fields:
    - bug: version, OS, connection path, steps, expected/actual, logs;
    - feature: problem, proposal, module, alternatives;
    - hardware-report: test-plan step, OS, connection, board details, result, `.blrec`, logs;
    - clinical-protocol: test name, references, conditions, metrics, population, license of the reference data;
    - agent-task (maintainers): context, scope, acceptance criteria, blocked by, area, size.
  - Every form adds `status:triage` plus its type label.
  - `config.yml`: blank issues off; contact links to Discussions and the security policy.
- [ ] **Step 6: PR template and CODEOWNERS.**
  - PR template:
    - summary;
    - `Closes #`;
    - the Definition of Done checklist;
    - screenshots and recordings;
    - notes for the reviewer.
  - CODEOWNERS: `* @AntoinePEREDERII`.
- [ ] **Step 7: Run the test.** Expected: only lines about files of Tasks 7–8 remain.
- [ ] **Step 8: Commit** — `git add -A README.md README.fr.md LICENSE LICENSES CONTRIBUTING.md CODE_OF_CONDUCT.md SECURITY.md SUPPORT.md .github/ISSUE_TEMPLATE .github/PULL_REQUEST_TEMPLATE.md .github/CODEOWNERS && git commit -m "docs: add README, licenses, community files and GitHub templates"`.

### Task 7: `review-gate` workflow

**Files:** Create: `.github/workflows/review-gate.yml`

**Interfaces:**
- Produces a check named `review-gate`, which the owner makes required on `dev` (checklist step 10).

- [ ] **Step 1: Write the workflow**

<!-- file: .github/workflows/review-gate.yml -->
```yaml
# Required check on pull requests into dev (spec §16.5, option A).
# The Reviewer thread adds the label review:approved after its checklist.
# New commits after the review remove the label, so the gate fails until the
# Reviewer looks again. No third-party actions: only the preinstalled gh CLI.
name: review-gate

on:
  pull_request:
    branches: [dev]
    types: [opened, reopened, synchronize, ready_for_review, labeled, unlabeled]

permissions:
  contents: read
  issues: write
  pull-requests: write

concurrency:
  group: review-gate-${{ github.event.pull_request.number }}
  cancel-in-progress: true

jobs:
  review-gate:
    name: review-gate
    runs-on: ubuntu-latest
    timeout-minutes: 5
    steps:
      - name: Check the review:approved label
        env:
          GH_TOKEN: ${{ github.token }}
          REPO: ${{ github.repository }}
          PR: ${{ github.event.pull_request.number }}
          ACTION: ${{ github.event.action }}
          APPROVED: ${{ contains(github.event.pull_request.labels.*.name, 'review:approved') }}
        run: |
          if [ "$ACTION" = "synchronize" ] && [ "$APPROVED" = "true" ]; then
            gh api -X DELETE "repos/$REPO/issues/$PR/labels/review%3Aapproved" > /dev/null
            echo "::error::New commits arrived after the review, so review:approved was removed. The Reviewer must look again."
            exit 1
          fi
          if [ "$APPROVED" != "true" ]; then
            echo "::error::Missing label review:approved. The Reviewer thread adds it after its checklist (.claude/commands/review-pr.md)."
            exit 1
          fi
          echo "review:approved is present."
```

- [ ] **Step 2: Lint** — run `$S/venv/bin/actionlint .github/workflows/review-gate.yml`. Expected: no output, exit 0.
- [ ] **Step 3: Commit** — `git add .github/workflows/review-gate.yml && git commit -m "ci: add review-gate required check for pull requests into dev"`.

### Task 8: Spec update, full verification, push

**Files:** Modify `docs/superpowers/specs/2026-12-16-balancelab-design.md`:
- status → "Approved by the owner on 2026-12-18";
- §4: rename done on 2026-12-18;
- §15.4: add `type:epic` and `status:triage`;
- §17: new order (going public moves to part A);
- §22: add D14.

- [ ] **Step 1: Edit the spec** as listed.
- [ ] **Step 2: Run the full kit test.** `$S/venv/bin/python $S/check_kit.py .` Expected: `kit OK`, exit 0.
- [ ] **Step 3: Check for personal data and model identifiers in the whole diff.**
  - Run: `git diff origin/claude/inspiring-brahmagupta-j8y2y9 --stat` and `git grep -nIE "gmail|claude-(opus|sonnet|haiku|fable)-[0-9]"`.
  - Expected: no matches.
- [ ] **Step 4: Commit and push.**
  - `git add docs/superpowers && git commit -m "docs(spec): record approval, rename and the earlier switch to public"`
  - `git push -u origin claude/inspiring-brahmagupta-j8y2y9`

### Task 9: Backlog issues (M0–M2, epics M3–Lab)

**Files:** scratch only: `$S/backlog.md` and `$S/create_issues.py`.

**Interfaces:**
- Consumes the labels and milestones of Task 1.
- Bodies use the `**Blocked by:** {{id}}` placeholders, which are replaced with real issue numbers.

- [ ] **Step 1: Write the issue creator**

<!-- file: scratch:create_issues.py -->
```python
#!/usr/bin/env python3
"""Create seed issues from a markdown file, idempotently (match by title).

Usage: create_issues.py SEED.md --repo OWNER/REPO --labels tools/github/labels.json [--dry-run]

SEED.md holds blocks:
    === id: <slug>
    title: <title>
    labels: <label>, <label>
    milestone: <milestone title>
    ---
    <markdown body; {{slug}} becomes #<number> of an earlier block>
"""
import argparse
import json
import re
import subprocess
import sys
import time
from pathlib import Path


def gh(method, path, payload=None):
    cmd = ["gh", "api", "-X", method, path] + (["--input", "-"] if payload is not None else [])
    proc = subprocess.run(cmd, input=None if payload is None else json.dumps(payload),
                          capture_output=True, text=True, check=False)
    if proc.returncode != 0:
        raise SystemExit(f"error: gh api {method} {path}: {(proc.stderr or proc.stdout).strip()}")
    return json.loads(proc.stdout) if proc.stdout.strip() else None


def get_all(path):
    sep, items, page = ("&" if "?" in path else "?"), [], 1
    while True:
        batch = gh("GET", f"{path}{sep}per_page=100&page={page}")
        items += batch
        if len(batch) < 100:
            return items
        page += 1


def parse(text):
    issues = []
    for block in re.split(r"^=== id: ", text, flags=re.M)[1:]:
        head, sep, body = block.partition("\n---\n")
        if not sep:
            raise SystemExit(f"block without '---': {block[:60]!r}")
        lines = head.strip().splitlines()
        meta = {k.strip(): v.strip() for k, v in (line.split(":", 1) for line in lines[1:])}
        issues.append({"id": lines[0].strip(), "title": meta["title"],
                       "labels": [x.strip() for x in meta["labels"].split(",") if x.strip()],
                       "milestone": meta.get("milestone"), "body": body.strip() + "\n"})
    return issues


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("seed")
    ap.add_argument("--repo", required=True)
    ap.add_argument("--labels", required=True)
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    issues = parse(Path(a.seed).read_text(encoding="utf-8"))
    known = {l["name"] for l in json.loads(Path(a.labels).read_text())}
    milestones = {m["title"]: m["number"] for m in get_all(f"repos/{a.repo}/milestones?state=all")}
    ids = [i["id"] for i in issues]
    problems = [f"duplicate id {x}" for x in {x for x in ids if ids.count(x) > 1}]
    for i in issues:
        problems += [f"{i['id']}: unknown label {l}" for l in i["labels"] if l not in known]
        if i["milestone"] and i["milestone"] not in milestones:
            problems.append(f"{i['id']}: unknown milestone {i['milestone']}")
    if problems:
        raise SystemExit("\n".join(problems))
    existing = {i["title"]: i["number"] for i in get_all(f"repos/{a.repo}/issues?state=all")
                if "pull_request" not in i}
    numbers, created = {}, 0
    for i in issues:
        def sub(m):
            ref = m.group(1)
            if ref not in numbers:
                raise SystemExit(f"{i['id']}: reference {{{{{ref}}}}} is not an earlier issue")
            return f"#{numbers[ref]}"
        body = re.sub(r"\{\{([\w-]+)\}\}", sub, i["body"])
        if i["title"] in existing:
            numbers[i["id"]] = existing[i["title"]]
            print(f"exists  #{existing[i['title']]:<4} {i['title']}")
            continue
        if a.dry_run:
            numbers[i["id"]] = f"?{i['id']}"
            print(f"create  {i['title']}  [{', '.join(i['labels'])}] ({i['milestone']})")
            continue
        payload = {"title": i["title"], "body": body, "labels": i["labels"]}
        if i["milestone"]:
            payload["milestone"] = milestones[i["milestone"]]
        issue = gh("POST", f"repos/{a.repo}/issues", payload)
        numbers[i["id"]] = issue["number"]
        created += 1
        print(f"created #{issue['number']:<4} {i['title']}")
        time.sleep(1.5)
    print(f"{created} created, {len(issues) - created} skipped or planned")


if __name__ == "__main__":
    sys.exit(main())
```

- [ ] **Step 2: Write the seed backlog.**
  - Every body has:
    - Context, with spec sections and PRT IDs;
    - Scope;
    - Acceptance criteria as checkboxes;
    - `**Blocked by:**` when needed;
    - Suggested thread;
    - Notes.
  - `agent-ready` issues carry `status:ready` when they have no blocker, and `status:blocked` otherwise.
  - Owner issues carry `needs-human` and no `agent-ready`.

| id | Title (short) | Labels | Milestone | Blocked by |
|---|---|---|---|---|
| scaffold | Bootstrap the monorepo (pnpm + Cargo, tooling, package stubs, ADR-001) | chore, ci, P0, L | M0 | — |
| ci | CI skeleton on Linux, Windows, macOS + Dependabot | chore, ci, P0, M | M0 | scaffold |
| shells | Tauri 2 desktop shell + web shell + first-run disclaimers | feat, desktop, P0, M | M0 | scaffold |
| setup-script | Propose the cloud environment setup script | chore, ci, P0, S | M0 | scaffold |
| dossier | Protocol dossier v1 (PRT-01…PRT-20+) | research, protocol, P0, M | M1 | — |
| protocol-codec | `packages/protocol`: reports, memory map, calibration, COP | feat, protocol, P0, M | M1 | scaffold |
| sim-l1 | Simulator L1: byte-accurate VirtualBoard | feat, simulator, P0, L | M1 | protocol-codec |
| sim-l2 | Simulator L2: body, sensor and transport models, scenarios | feat, simulator, P0, L | M1 | sim-l1 |
| device-session | `packages/device`: BoardSession (BRD-01) + reconnection (BRD-02) | feat, device, P0, L | M1 | protocol-codec, sim-l1 |
| replay | `.blrec` v1 writer/reader + replay transport | feat, simulator, P0, M | M1 | scaffold |
| link-spike | Spike + ADR: Link firmware stack | spike, firmware, P0, M | M1 | — |
| link-protocol | `packages/link-protocol` + shared test vectors | feat, firmware, P0, M | M1 | scaffold |
| link-fw | ESP32 Link firmware v0 (CON-01) | feat, firmware, P0, L, needs-hardware | M1 | link-spike, link-protocol |
| virtual-link | Virtual Link in memory and over a pty | feat, simulator, P0, M | M1 | link-protocol, sim-l1 |
| link-transport | Link transports: Rust serial + Tauri commands + Web Serial | feat, desktop, P0, L | M1 | link-protocol, shells, virtual-link |
| pages | Deploy the web demo to GitHub Pages | feat, release, P0, S | M1 | shells |
| web-flasher | Web flasher page + firmware release artifacts | feat, firmware, P0, S | M1 | link-fw, pages |
| win-bt | Windows Bluetooth direct (CON-02) | feat, desktop, P0, L, needs-hardware | M1 | shells, protocol-codec |
| mac-bt | Spike: macOS Bluetooth direct (CON-03) | spike, desktop, P0, M, needs-hardware | M1 | shells |
| ui-shell | Design system, navigation, FR/EN i18n | feat, ui, P0, M | M1 | shells |
| connect-screen | Connection screen + troubleshooting | feat, ui, P0, M | M1 | ui-shell, device-session |
| measure-live | Measure screen: live sensors, weight, COP (MES-01) | feat, ui, P0, M | M1 | ui-shell, device-session |
| sim-panel | Simulator control panel | feat, ui, P0, M | M1 | ui-shell, sim-l2 |
| weighing | Stable weighing and tare (MES-02) | feat, signal, P0, M | M1 | device-session |
| recorder-ui | Recorder and replay in the UI (REC-01) | feat, ui, P0, M | M1 | replay, measure-live |
| release | Release pipeline + installers + macOS architecture guard (DST-01) | feat, release, P0, L | M1 | ci, shells |
| support-docs | Support policy, install guide, notices, CITATION.cff | docs, release, P0, M | M1 | scaffold |
| platform-watch | Monthly platform watch workflow | feat, ci, P1, M | M1 | ci |
| project-sync | project-sync workflow for the Projects board | feat, ci, P1, M | M1 | ci |
| test-plan | Hardware test plan for J+21 (DOC-01) | docs, hardware, P0, M | M1 | — |
| owner-esp32 | Owner: identify ESP boards, order an original ESP32 if needed | needs-human, hardware, P0, S | M1 | — |
| hw-day | J+21 hardware session on Windows and macOS | test, hardware, P0, M, needs-human, needs-hardware | M2 | test-plan, link-fw, link-transport, release |
| golden | Golden traces + replay tests | test, simulator, P0, M | M2 | hw-day |
| fidelity | Simulator fidelity report | research, simulator, P0, M | M2 | golden |
| prt-verify | Resolve verify-on-hardware PRT facts | research, protocol, P0, M | M2 | hw-day |
| v010 | Release v0.1.0 | chore, release, P0, S, needs-human | M2 | golden, prt-verify, release |
| epic-m3 | Epic: Health/Physio v0.2.0 | epic, clinical, P1 | M3 | — |
| epic-m4 | Epic: Games & Controller v0.3.0 | epic, games, P1 | M4 | — |
| epic-m5 | Epic: Advanced v0.4+ | epic, P2 | M5 | — |
| epic-lab | Epic: Lab experiments | epic, P3 | Lab | — |
| signpath | Apply to SignPath Foundation | needs-human, release, P1, S | M3 | v010 |
| trademark | Trademark clearance check for "BalanceLab" | needs-human, docs, P2, S | M5 | — |

- [ ] **Step 3: Dry run.**
  - Run: `python3 $S/create_issues.py $S/backlog.md --repo AntoinePEREDERII/BalanceLab --labels tools/github/labels.json --dry-run`
  - Expected: 42 `create` lines, no error, `0 created, 42 skipped or planned`.
- [ ] **Step 4: Create.** Same command without `--dry-run`. Expected: `42 created, 0 skipped or planned`.
- [ ] **Step 5: Verify idempotency and labels.**
  - Run the dry run again. Expected: 42 `exists` lines.
  - Run: `gh api 'repos/AntoinePEREDERII/BalanceLab/issues?labels=agent-ready,status:ready&per_page=100' --jq length`. Expected: the count of unblocked agent-ready seeds (scaffold, dossier, link-spike, test-plan = 4).

**Outcome (2026-12-18):**
- Issues #1 to #42 were created in table order. The second dry run printed 42 `exists` lines.
- `agent-ready` + `status:ready`: #1, #5, #11 and #30. `needs-human`: #31, #32, #36, #41 and #42.
- Changes from the first draft of this table, already applied above:
  - `pages` and `project-sync` lost `needs-human`. `/next-issue` skips issues that carry it, so agent work that needs an owner setting does not carry it; the thread escalates when it meets the missing setting.
  - `pages` moves before `web-flasher`, which references it.
  - `link-transport` also waits for `virtual-link`: its acceptance criteria test against the virtual Link over a pty.
  - `hw-day` also waits for `link-transport`, and gets `type:test`. `v010` also waits for `release`.
  - Owner issues without blockers (`owner-esp32`, `trademark`) carry `status:ready`, and `signpath` carries `status:blocked`.

### Task 10: Cloud environment "BalanceLab"

- [ ] **Step 1:** `get_environment` (no arguments), to read this session's environment.
- [ ] **Step 2:** Tell the owner in one sentence what will be created, then call `create_environment` with:
  - `name` "BalanceLab", `scope` "personal";
  - `allowed_hosts` = the 20 hosts;
  - `allow_package_managers` true, `allow_mcp_servers` true;
  - no variables, no setup script;
  - `repositories` ["AntoinePEREDERII/BalanceLab"];
  - `switch_session` "none": this setup session does not need those hosts.

  Expected: the owner approves the card, and the result names the new environment.

  **Outcome (2026-12-18):** the owner approved the card. The environment `BalanceLab` exists, saved for `AntoinePEREDERII/BalanceLab`.
- [ ] **Step 3:** `list_environments`. Expected: "BalanceLab" is listed.

### Task 11: Kit PR and owner hand-off

- [ ] **Step 1:** Ask the owner for the OK to open the PR `claude/inspiring-brahmagupta-j8y2y9 → dev`.
- [ ] **Step 2 (after the OK):** open it via `gh api -X POST repos/AntoinePEREDERII/BalanceLab/pulls`.
  - Body: summary, what to check, Definition of Done.
  - It does not close any issue.
  - It is labelled `type:docs` and `area:ci`.
- [ ] **Step 3:** Send the owner, in French:
  - the ordered checklist (`docs/setup/github-checklist.md`);
  - the Claude Project creation steps;
  - the T1 launch prompt.

  The owner merges the kit PR (bootstrap exception: the review-gate is not required yet).

## Self-review (done while writing)

- **Spec coverage:** every row of the §24 "Plan 1" is mapped to a task:
  - archive and `dev` → Task 2;
  - Project instructions, `CLAUDE.md`, rules, commands and agents → Tasks 3–5;
  - thread prompts, environment and owner guides → Task 5;
  - issue forms and PR template → Task 6;
  - labels and milestones → Task 1;
  - M0–M2 backlog → Task 9;
  - environment → Task 10.

  Spec §15.2 also lists `CHANGELOG.md` (generated, owned by T8 via release-please), `CITATION.cff` and `THIRD_PARTY_NOTICES.md` (both in the `support-docs` issue) and `dependabot.yml` (in the `ci` issue).
- **Deviations from the spec**, recorded in Task 8:
  - two extra labels (`type:epic`, `status:triage`);
  - going public moves before T1 (D14).
- **Placeholders:** none. "(T1)" marks sections that thread T1 completes by design.
