# Security policy

## Supported versions

| Version | Supported |
|---|---|
| Latest release | Yes |
| `dev` branch | Yes (fixes land here first) |
| Older releases | No — please update |

BalanceLab has not published a release yet. The first one (v0.1.0) is planned for January 2027.

## Reporting a vulnerability

Please **do not open a public issue** for security problems. Report them privately instead: on this repository's **Security** tab, click **Report a vulnerability** (GitHub private vulnerability reporting).

Please include:
- the affected version or commit and your operating system;
- the component: desktop app, web demo, BalanceLab Link firmware, or the local API;
- steps to reproduce, and the impact you expect;
- whether the issue is already public.

## What to expect

This is a volunteer project, so response times are best effort:
- acknowledgement within 7 days;
- a first assessment within 14 days;
- a fix or mitigation as fast as the severity requires.

We credit reporters in the advisory unless you prefer otherwise.

## Scope notes

- **Local only.** BalanceLab keeps all data on the user's computer. It has no server, no account and no telemetry.
- **Health data.** Reports about the exposure of patient data stored locally (database, exports, recordings, diagnostics) are in scope and treated as high priority.
- **Local API.** The optional local API (controller mode, P2) must only listen on `127.0.0.1`. Anything reachable from another machine is a vulnerability.
- **Firmware.** The BalanceLab Link is a USB dongle with Bluetooth Classic. Pairing, the serial protocol and firmware updates are in scope.
- **Unsigned builds.** Early releases are not code-signed (see the release notes). Download them only from this repository's GitHub Releases.
