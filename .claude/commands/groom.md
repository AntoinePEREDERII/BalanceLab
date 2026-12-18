---
description: Triage new issues, split large ones and epics, set labels, milestones and blockers, and mark issues agent-ready
argument-hint: "[issue number | epic number | 'all']"
---

Groom the backlog. Target: `$ARGUMENTS` (default `all`).

```bash
R=repos/AntoinePEREDERII/BalanceLab
```

1. **Triage** open issues labelled `status:triage` (filed through the forms):
   - **Duplicate:** comment with a link and close it (`state_reason=not_planned`, add `duplicate`).
   - **Valid:**
     - set `type:`, `area:`, `prio:` (from spec §5 priorities) and `size:`;
     - set the milestone that matches its priority;
     - replace `status:triage` with `status:ready` or `status:blocked`.
   - **Needs a decision:** add `needs-human` and comment in the escalation format of `.claude/rules/communication.md`.
2. **Specify.** An issue becomes `agent-ready` only when its body has:
   - Context, with spec sections and PRT IDs;
   - Scope (in and out);
   - checkable Acceptance criteria;
   - `**Blocked by:**` if needed;
   - a suggested thread or area.

   Rewrite the body if needed, and keep the original text under a "Reported" heading.
3. **Split.**
   - Turn `size:L` issues and `type:epic` issues into issues of size S or M where possible. Each must leave `dev` green on its own.
   - Link the children from the parent ("Tracked in #parent"), and list them in the parent as a task list (`- [ ] #child`).
   - An epic stays open until its children are closed.
4. **Unblock.** For issues labelled `status:blocked`: when every issue in their `**Blocked by:**` line is closed, replace the label with `status:ready`.
5. **Hygiene.**
   - **Stale claims:** an issue `status:in-progress` with no commit, PR or comment for 3 days gets a comment and goes back to `status:ready`.
   - **Overdue milestones:** report them.
   - **`platform-watch` issues:** check they have a clear deadline.
6. **Report** to the owner in chat, in French:
   - counts per status;
   - newly ready issues;
   - the open `needs-human` questions, with links.

Do not change the spec's priorities or milestones on your own; propose changes to the owner.
