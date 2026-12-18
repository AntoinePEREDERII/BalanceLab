---
description: Turn a real-hardware test report into issues, protocol-dossier updates and golden traces
argument-hint: "<issue number of a hardware report, or pasted notes and log paths>"
---

Process a real-hardware report. Input: `$ARGUMENTS`. It is either the number of an issue filed with the hardware-report form, or notes and file paths pasted by the owner (often on hardware day, 2027-01-06).

```bash
R=repos/AntoinePEREDERII/BalanceLab
```

1. **Collect.**
   - Read the report:
     - the test-plan step IDs (`docs/hardware/test-plan-j21.md`);
     - the OS and version;
     - the connection path (Link, Bluetooth direct);
     - the board details;
     - the results;
     - the logs and recordings (`.blrec`).
   - Ask the owner in French for anything missing that you cannot infer, in one message.
2. **Map each result to its test-plan step** and its expected result:
   - pass: tick the step;
   - fail or partial: one finding.
3. **For each failure or surprise**, search the open issues first (`gh api "$R/issues?state=open&labels=area:<area>&per_page=100"`).
   - If an issue already covers it, comment with the evidence.
   - Otherwise open an issue:
     - labels `type:bug`, or `type:research` for unexplained behaviour, plus `area:…`, `prio:P0` for anything that breaks S1–S6, and `needs-hardware` if only the board can verify the fix;
     - the evidence (log excerpt, recording path, step ID), expected versus actual, and a first hypothesis marked as such.
4. **Protocol dossier.** For every PRT fact the report confirms or contradicts:
   - update its confidence (`verify` becomes `confirmed`, or the value is corrected);
   - cite the recording as a source ("hardware recording, 2027-01-06, step 3").
   - This happens in a `research/<n>-prt-hardware-results` PR.
5. **Golden traces.**
   - Gzip the useful recordings into `fixtures/golden/` (≤ 5 MB each, pseudonymous: `owner`).
   - Add replay tests that assert the decoded frames are stable.
   - Open a `test/<n>-golden-traces` PR.
6. **Summary.** Comment on the report issue:
   - a table: step, result, issue or PR;
   - the S1–S6 status (spec §3).

   Tell the owner in chat, in French: what works, what does not, and what comes next.

Never "fix" a recording, never drop failing samples, and never report a step as passed without evidence.
