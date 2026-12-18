# Medical, privacy and trademark rules

## Medical positioning (spec §13)

BalanceLab is a non-medical tool for education, research and rehabilitation support. This disclaimer appears, verbatim:
- in the README;
- on the first-run screen;
- in the About screen;
- in every PDF report footer;
- in every release note.

> BalanceLab is not a medical device. It is a support tool for assessment and rehabilitation and does not provide any diagnosis.

French version for the UI and `README.fr.md`:

> BalanceLab n'est pas un dispositif médical. C'est un outil d'aide à l'évaluation et à la rééducation ; il ne fournit aucun diagnostic.

**Wording.**

| Never write | Write instead |
|---|---|
| diagnose, diagnosis, detects (a condition) | measures, shows, records |
| fall risk, risk score, normal/abnormal | value, change since last session, compared with the same person |
| medical-grade, clinically validated, certified | research-grade sensor (board accuracy ±9 N, PRT-16), indicative |
| treats, cures, prevents | supports exercises, tracks progress |

Age norms and fall-risk indicators (HLT-11) are out of scope until scientific validation and explicit owner approval.

**Quality.**
- Every result carries its **quality flag**: `complete`, `interrupted`, `noisy`, `low-battery`, `clipped` or `overload`. **No result is ever shown without its quality flag.**
- Documents and reports state the board's limits honestly: accuracy (PRT-16) and irregular sampling (PRT-15).

## Health data and privacy (GDPR art. 9)

- **Local only:** no cloud sync, no accounts, no telemetry, no analytics, no crash upload.
- **Identity and data rights:**
  - patients are identified by a **pseudonym**, plus optional birth year, sex and height;
  - full export and full deletion are available per patient.
- **Diagnostics never contain personal data.** "Copy diagnostics" shows its content before copying.
- **Test fixtures** are synthetic or simulated. Real golden traces are recorded by the owner with consent, carry no name, and keep only the pseudonym `owner` or `volunteer-N`.

## Trademark (spec §4)

- The product name is **BalanceLab**. "Wii" and "Wii Balance Board" are Nintendo trademarks and appear only descriptively: "compatible with the Wii Balance Board".
- Every public surface carries this notice, verbatim: README, About screen, release notes, website and web demo.

  > BalanceLab is not affiliated with, endorsed or sponsored by Nintendo. Wii and Wii Balance Board are trademarks of Nintendo.

  French: « BalanceLab n'est ni affilié à Nintendo, ni approuvé ou sponsorisé par Nintendo. Wii et Wii Balance Board sont des marques de Nintendo. »
- No Nintendo logos, artwork, sounds, fonts, product photos or UI imitation. The board diagram in the UI is our own simple drawing.
- No "Wii" in package names, app identifiers, domain names, executable names or icons.
