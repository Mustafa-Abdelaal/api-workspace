# ADR 040 — Login with iSupply (IAM SSO)

**Status:** Accepted (confirmed by the owner on 2026-12-07; see *Confirmation*).
**Date:** 2026-12-07
**Phase:** 8, Auth track (`IAM-SSO-LOGIN` in `docs/backlog.md`).
**Source:** `docs/iam-sso.md` (build spec, with the owner's answers of 2026-11-29 at its top).

## Context

Every Postboy account is created and removed by hand, so a person who leaves iSupply keeps their access until an admin remembers. The other iSupply back offices sign in through iSupply IAM.

## Decision

`docs/iam-sso.md` sections 3 to 6 are the build, with these points settling or overriding it:

1. **Confidential IAM Client with PKCE.** The secret (`IAM_CLIENT_SECRET`) lives only in the server environment. This overrides the spec's "public client, no secret".
2. **The backend exchanges the code.** IAM tokens never reach the browser or desktop app. Sanctum stays the credential on every API call; the IAM refresh token is stored encrypted beside it (`iam_sessions`).
3. **Linking:** by IAM `sub` first, then by email ignoring case, only onto a row with no `sub`. An email linked to another `sub` is refused and logged.
4. **First sign-in creates the account** and lets the person in: not admin, no password, with the registration side effects (default team, official project). An IAM Access Grant is the invite.
5. **Switch:** `IAM_SSO_ENABLED` is false by default. Off means no button and a 404 on the exchange route.
6. **Linked users lose password and raw-token login** while the switch is on.
7. **Revocation within about an hour**, with 15 minutes of grace when IAM is down. A refused refresh deletes the Sanctum token and the person's personal sync codes (`pbu_`).
8. **Logout** revokes the token, removes its `iam_sessions` row and ends the IAM session through `GET {IAM_BASE_URL}/oauth/logout`.
9. `regenerateToken` keeps the IAM link; Profile shows no raw token for an SSO session and no change-password form for an account with no password; the desktop app signs in through its own `persist:iam` partition.

## Where this differs from the other iSupply apps

WMS and catalog create a first-time user with no role and keep them out until an admin assigns one. Postboy has no global role (only `is_admin` and per-project roles), so point 4 lets the person in.

## Confirmation

On 2026-12-07 the owner answered that sign-in follows the same rules as WMS, catalog and the open PMS pull request, and for the one difference above chose to let new people straight in.
