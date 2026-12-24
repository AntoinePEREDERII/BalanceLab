# ADR-006: Third-party licenses beyond the standard list

- **Status:** proposed. The owner decides, by merging or by answering the `needs-human` comment on #27.
- **Date:** 2026-12-24
- **Issue:** #27
- **Rules:** `.claude/rules/clean-room.md`, "Dependencies": a license outside MIT, BSD, Apache-2.0, ISC, Zlib and MPL-2.0 needs an ADR and the owner's approval.

## Context

`tools/licenses/notices.mjs` reads the license of every package that ships in the desktop app or the web demo. On 2026-12-24 that is 13 npm packages and 240 crates. Three findings are outside the list:

1. **Unicode-3.0**, 16 crates: the ICU4X crates (`icu_*`, `zerovec`, `yoke`…) and `unicode-ident`. They come with Tauri, for internationalised web addresses. The app cannot drop them and keep Tauri.
2. **LGPL system libraries in the `.AppImage`.** An AppImage carries the libraries of the system it was built on: GTK, GLib, WebKitGTK and others, mostly LGPL. The `.deb`, the Windows and the macOS installers carry none of them.
3. **0BSD**: `tslib`, a small helper library that the web flasher brings in (PR #97, not merged yet on that date).

## Decision

1. **Accept Unicode-3.0** as a dependency license. It is a permissive license approved by the Open Source Initiative. Its condition is to keep the notice, which `THIRD_PARTY_NOTICES.md` does.
2. **Keep the `.AppImage`**, with the libraries unmodified and as separate shared files. `THIRD_PARTY_NOTICES.md` names them and points to Ubuntu's sources. The LGPL allows this use by an MIT application; it does not change BalanceLab's own license.
3. **Accept 0BSD** as a dependency license. It is approved by the Open Source Initiative and has no condition, not even keeping the notice.

Every other license outside the list stays refused: the check fails in CI.

## Alternatives

- Refusing Unicode-3.0 means leaving Tauri.
- Shipping only the `.deb` removes the LGPL question, but leaves out every Linux distribution that does not use `.deb` packages. Spec §14.1 asks for both.

## Consequences

- This ADR is an engineering reading of the licenses, not legal advice.
- The list of libraries inside the AppImage is not generated yet. Issue #98 covers it, before v0.1.0.
