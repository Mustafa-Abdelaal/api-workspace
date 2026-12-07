# Priorities

The product owner's ranking of open work. `batch-run`, `night` and `project-planning` take work in this order, top to bottom. Ranking an item does not promote it (CLAUDE.md §1, `docs/backlog.md`); Full item text, design and Brief live in the backlog; this file holds only the rank and the reason.

**Levels.** **P0** unsafe or wrong: a secret leaks, data is lost, or the wrong request is sent. **P1** the owner's daily pain, a core persona's main job blocked, or a Postman switcher's dealbreaker. **P2** real friction with a workaround. **P3** polish. Within a level: how many users hit it × how often ÷ size, and items that build on recent work first.

Last ranked: 2026-12-07. Every shipped row was dropped (shipped work is in `features.md`; older rankings and their row numbers are in `git log -p docs/product/priorities.md`).

**Before building any row:** confirm it still applies in the code, because an open row can already be done.

**🎨 The owner sees it first.** A row marked 🎨 changes what users see in a way the owner has not approved yet (owner preference 29). It is not built until the owner has seen a sketch or demo and said yes. No row is marked today.

## Open and promoted

| # | Item | Level | Size | What is left |
|:--|:--|:--|:--|:--|
| ▲3 | IAM-SSO-LOGIN | P1 | L, 3 slices | **In the 2026-12-07 night run.** Login with iSupply on web and desktop, access removed when IAM removes it (ADR 040, `docs/iam-sso.md`). Live sign-in needs the IAM setup under *Waiting on the owner*. |
| C | UX-sync-dev-copy-stale | P3 | S | Dry-run push of the PMS dev copy to confirm the 26 old tenant paths and old names are gone. No record yet that it ran. |
| ▲1 | SAKUGA-FX-2 | P3 | S | Slices 1 to 10 built; the slice 11 live walk is not recorded. |
| B | UX-AUDIT-TASKS (rest) | P3 | S–M | Fixtures and checks for the five non-core jobs. The teammate-session kit is in `docs/audits/2026-12-07-teammate-session/kit.md`. |
| — | UX-fullscreen-layout-audit | P3 | M | Check every dialog and screen in full screen (follows `UX-import-fullscreen-layout`). |
| 120 | UX-firefox-effects-performance (rest) | P3 | S | Measure frame times before and after in a real Firefox; the fix itself shipped (`893ba196`). |

## Proposed, not promoted

| # | Item | Level | Size | Why this rank |
|--:|:--|:--|:--|:--|
| 125 | UX-shipped-features-discoverability | P3 | S | **Proposed 2026-12-02** (not promoted; the owner could not find two shipped features). Consider a "What's new" note in the account menu listing features shipped in the last two weeks. |
| 126 | UX-enrich-upgrade-to-form-data | P3 | S | **Proposed 2026-12-02** (not promoted; found by the review of UX-file-upload-body slice 3). When a Postman request has file fields, the enrich import switches an Urlencoded endpoint to Form-data, so endpoints imported before get their File rows back. |
| 127 | UX-form-data-to-urlencoded-switch | P3 | S | **Proposed 2026-12-02** (not promoted; found while building UX-file-upload-body slice 3, seen in the code, not reproduced). Switching a Form-data tab to Urlencoded with no Urlencoded rows yet reads the saved list of parts as one key. |
| 128 | UX-remove-set-anime-effects-action | P3 | XS | **Proposed 2026-12-06** (not promoted; found by the review of UX-account-menu-on-profile-and-admin). The store action `setAnimeEffects` (the one-click effects on/off that came back at the last level used) has no caller left outside tests; remove it, or give it a caller again if the owner wants one-click on/off back. |

Other follow-ups found by reviews sit in `docs/backlog.md` under its *not promoted* headings and are not ranked here. On 2026-12-07 the owner chose to build only approved work.

## Waiting on the owner

- **IAM setup for IAM-SSO-LOGIN:** an IAM admin adds the Postboy Application and a confidential Client per environment (redirect URIs in `docs/iam-sso.md`).
- **The teammate session:** fill the blank PMS request and server names in the kit, then run it with a PMS teammate.
- **The Postman gap list** (`docs/backlog.md`, *Proposed 2026-11-29: what Postman does that Postboy can't yet*): eight proposals to talk through one by one.
- **Owner preference 27** (fan references are fine because the project is *"personal … not commercial"*, 2026-11-14) sits awkwardly with *"postboy is technically part of isupply company"* (2026-11-29). Confirm it still stands.
- UX-history-mine-server-side: parked by the owner.
