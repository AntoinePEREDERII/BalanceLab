# ADR-006: Third-party licenses beyond the standard list

- **Status:** cases 1 to 3 accepted by the owner on 2026-12-24. Case 4 is **proposed** (issue #98) and waits for the owner.
- **Date:** 2026-12-24
- **Issue:** #27
- **Rules:** `.claude/rules/clean-room.md`, "Dependencies": a license outside MIT, BSD, Apache-2.0, ISC, Zlib and MPL-2.0 needs an ADR and the owner's approval.

## Context

`tools/licenses/notices.mjs` reads the license of every package that ships in the desktop app or the web demo. On 2026-12-24 that is 13 npm packages and 240 crates. Four findings are outside the list:

1. **Unicode-3.0**, 16 crates: the ICU4X crates (`icu_*`, `zerovec`, `yoke`…) and `unicode-ident`. They come with Tauri, for internationalised web addresses. The app cannot drop them and keep Tauri.
2. **LGPL system libraries in the `.AppImage`.** An AppImage carries the libraries of the system it was built on: GTK, GLib, WebKitGTK and others, mostly LGPL. The `.deb`, the Windows and the macOS installers carry none of them.
3. **0BSD**: `tslib`, a small helper library that the web flasher brings in (PR #97, not merged yet on that date).
4. **GPL-2.0-or-later**, one library of the `.AppImage`: `libjbig0`, which decodes JBIG images. It comes with GTK, through its TIFF image loader and `libtiff`. Issue #98 found it on 2026-12-25; the other libraries are under the LGPL or a permissive license, offer one of them as a choice, or are GCC run-time code with its linking exception.

## Decision

1. **Accept Unicode-3.0** as a dependency license. It is a permissive license approved by the Open Source Initiative. Its condition is to keep the notice, which `THIRD_PARTY_NOTICES.md` does.
2. **Keep the `.AppImage`**, with the code of the libraries unchanged and as separate shared files. The packaging tool only strips their symbols and sets where they look for each other. Each release lists them with their exact versions, license texts and sources. The LGPL allows this use by an MIT application; it does not change BalanceLab's own license.
3. **Accept 0BSD** as a dependency license. It is approved by the Open Source Initiative and has no condition, not even keeping the notice.
4. **Proposed: keep `libjbig0` in the `.AppImage`.** The GPL allows its redistribution, and the MIT license is compatible with it. The release gives its license text and a link to its exact source code. BalanceLab's own code stays under MIT.

Every other license outside the list stays refused: the check fails in CI.

## Alternatives

- Refusing Unicode-3.0 means leaving Tauri.
- Removing `libjbig0` from the `.AppImage` is possible: only the system's TIFF image loader needs it, and BalanceLab shows no TIFF image. But Tauri has no option for it, so each build would have to unpack, change and rebuild the `.AppImage`.
- Shipping only the `.deb` removes the LGPL question, but leaves out every Linux distribution that does not use `.deb` packages. Spec §14.1 asks for both.

## Consequences

- This ADR is an engineering reading of the licenses, not legal advice.
- `tools/licenses/appimage.mjs` lists the libraries inside the AppImage in each build (issue #98). The build fails on a library without an Ubuntu package, from outside Ubuntu's `main` and `universe`, or whose copyright file points to the GPL and was not reviewed.
