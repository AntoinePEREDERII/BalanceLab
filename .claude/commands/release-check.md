---
description: Prepare the pre-release report for the dev → main release pull request (never merges)
argument-hint: "[version, e.g. 0.1.0]"
---

Check whether `dev` is ready to become release `$ARGUMENTS`. You produce a report and open issues. **Only the owner merges into `main`.**

```bash
R=repos/AntoinePEREDERII/BalanceLab
```

1. **Milestone:**
   - every issue of the milestone is closed, or explicitly moved by the owner;
   - no open `prio:P0` bug.
2. **CI on `dev`:**
   - the latest run is green on Linux, Windows and macOS;
   - coverage thresholds hold;
   - no check is disabled.
3. **Release pipeline** (spec §14.1). The installers build. T8 makes the release workflow run in build-only mode on every pull request into `main`, so read that run's result on the release PR. Expect:
   - Windows x64 `.exe` and `.msi`, and ARM64 `.exe`;
   - a macOS universal `.dmg`;
   - Linux `.AppImage` and `.deb`;
   - the Link firmware `.bin`.
4. **Architecture guard.** Every Mach-O binary in the `.app` has both `arm64` and `x86_64` slices (`lipo -archs`).
5. **Release notes:**
   - the release-please PR on `main` has a complete changelog;
   - the notes include the first-launch steps for unsigned builds and both disclaimers verbatim (`.claude/rules/medical-and-trademark.md`).
6. **Docs:**
   - the README download links;
   - the install guide (FR/EN);
   - `docs/support-policy.md`, current for this date;
   - known issues listed;
   - `THIRD_PARTY_NOTICES.md` regenerated.
7. **Data safety:**
   - database migrations are tested from the previous release;
   - exports work;
   - no telemetry or network call was added.
8. **Report.**
   - Post the report as a comment on the release PR, or on the milestone's tracking issue: a pass/fail table and links.
   - Open an issue for each blocker.
   - Tell the owner in chat, in French: "ready to merge" or "not ready, because …".
