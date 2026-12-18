# Contributing to BalanceLab

Thank you for helping. BalanceLab is a small open-source project with a clear goal: a trustworthy, low-cost balance and weight assessment tool. Please read this page before opening an issue or a pull request, and follow our [Code of Conduct](CODE_OF_CONDUCT.md).

## Ways to help

- **Hardware test reports.** Real boards, ESP32 dongles, operating systems and Bluetooth adapters behave differently. Use the *Hardware test report* issue form and attach logs or `.blrec` recordings.
- **Bug reports and feature ideas.** Use the issue forms. For open questions, use [Discussions](../../discussions).
- **Clinical expertise.** Physiotherapists and researchers can propose or review test protocols with the *Clinical protocol proposal* form.
- **Code and docs.** Pick an issue labelled `good first issue` or `help wanted`, or one in a milestone you care about. Comment on it before starting so two people do not do the same work.

## How the project is run

- **Planning.** Issues carry labels and milestones: the source of truth for status. The spec is [`docs/superpowers/specs/2026-12-16-balancelab-design.md`](docs/superpowers/specs/2026-12-16-balancelab-design.md).
- **Who writes code.** Most code is written by autonomous Claude Code agent threads. They follow the same rules as human contributors: [`CLAUDE.md`](CLAUDE.md) and [`.claude/rules/`](.claude/rules/). Human contributions are reviewed the same way.
- **Who releases.** The maintainer reviews and makes every release.

## Development setup

The toolchain arrives with the Foundations milestone (M0). The exact commands live in [`CLAUDE.md`](CLAUDE.md) → *Commands*. In short:
- Node.js 26 (Active LTS) with pnpm through corepack: `npm install -g corepack && corepack enable` (Node.js no longer bundles corepack);
- Rust stable;
- the Tauri 2 prerequisites for your OS;
- ESP-IDF, only for firmware work.

No Balance Board is needed: the simulator and the web demo cover the whole stack.

## Workflow

1. **Branch:** from `dev` (the default branch), named `<type>/<issue>-<slug>`, for example `fix/42-calibration-retry`. Fork first if you are not a maintainer.
2. **Test first.** Keep coverage at or above 90 % lines on the core packages.
3. **Commit** using [Conventional Commits](https://www.conventionalcommits.org/): `type(scope): summary`, where the scope is the area, for example `feat(signal): lock the weight when stable`.
4. **Open a pull request into `dev`** using the template, with `Closes #N`.
5. **Merge after checks and review:** CI must be green, and the reviewer adds `review:approved`. We squash-merge.
6. **Releases:** the maintainer merges `dev` into `main` to release.

### Definition of Done

- Linked issue; acceptance criteria met.
- Tests written first or alongside; CI green; coverage kept.
- Docs updated: protocol facts cited by PRT ID, an ADR for contract changes, user docs for UI changes.
- Screenshots for UI changes; a recording or simulator scenario for device changes.
- No GPL code copied, no Nintendo assets, no medical claims.
- Conventional Commit title; small, focused diff.

## Rules that protect the project

- **Clean-room.**
  - Many projects around the Wii Balance Board are GPL-licensed. You may read them to understand the protocol, but **never copy their code**: not even a few lines, not even translated.
  - Protocol facts go into the dossier (`docs/protocol/`) with two independent sources ([`.claude/rules/clean-room.md`](.claude/rules/clean-room.md)).
- **Medical wording.**
  - BalanceLab is not a medical device. Never describe a feature as diagnosing, detecting a condition or estimating a risk.
  - Every result shows its quality flag ([`.claude/rules/medical-and-trademark.md`](.claude/rules/medical-and-trademark.md)).
- **Trademarks.**
  - Use "Wii" only descriptively ("compatible with the Wii Balance Board").
  - Never use Nintendo logos, images, sounds or fonts.
- **Privacy.** No telemetry, no cloud calls, and no personal or health data in issues, logs, fixtures or screenshots. Use pseudonyms.
- **Dependencies.** Only permissive licenses compatible with MIT. Anything else needs a discussion first.

## Licensing of contributions

By contributing, you agree that your contribution is licensed under the license of the part you change. Inbound licensing is the same as outbound:
- MIT for code;
- CERN-OHL-P-2.0 for hardware designs;
- CC BY 4.0 for documentation and clinical protocols.
