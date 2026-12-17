# S3 Web and desktop security practice, checked against ours

Research date 2026-12-17. Repo at `main` `61f06a5`. Lab: `S3-lab/` (Electron 45.8.0, the real `ProxyService` on real sockets, gitleaks 8.30.1 and secretlint on a generated corpus, dependency audits). Labels: *verified* (read the code or spec, or ran it), *reported* (credible source, not checked by me), *guess*. Nothing live was probed; items marked **check this** look like real defects in our setup and were reproduced only in the scratch lab.

## Answer in five lines

1. **Do today:** `composer audit` now fails on `main` (36 advisories in 11 packages published since the 2026-12-07 update, including `symfony/http-foundation` 7.4.25 → 7.4.27 and `laravel/framework` 12.75 → 12.77), so the next main build breaks. Login, register and IAM exchange have no rate limit.
2. **Desktop is the biggest gap.** The CORS passthrough runs on every page in the default session and Electron grants every permission. So a link in an endpoint description opens an Electron window that can read intranet pages and the user's clipboard. If the main window is ever navigated away, the page also gets the bridge: silent certificate acceptance and an IAM sign-in with its own PKCE challenge. In the `file://` build, app script can read any local file (all verified in the lab).
3. **Tokens:** the bearer and the raw `personal_access_tokens.token` value (itself a login credential) sit in `localStorage` for 365 days. Logout does not revoke them, and the hash login ignores expiry. Laravel, OWASP and RFC 10017 all say to use cookies or a BFF for a first-party SPA.
4. **Secrets:** secret variables are plaintext in MySQL and sent in full to every member. Shared History/Examples masking catches 3 of 17 provider-format secrets; adding gitleaks' provider rules raises that to 12 with 0 false alarms on 200 ordinary bodies.
5. **The relay is in good shape:** the DNS pin works on real sockets. Its remaining gaps are that custom key headers follow cross-origin redirects, the C2 metadata and port gaps, and the lack of an audit log or in-flight cap.

## What I found

### 1. Token storage in the SPA

- **What Postboy does** (verified, code). `authStore.ts` persists `token` (the Sanctum `id|plaintext` bearer) and `accessToken` (the SHA-256 value stored in `personal_access_tokens.token`) to `localStorage` key `auth-storage`.
  - `AuthService::resolveUserFromToken` logs in with that column value "copied straight out of the database". It does no hashing and no `expires_at` check (`AuthService.php:115-128`).
  - `logout()` deletes the token only for IAM sessions (`:192-203`). Other tokens stay valid after logout. This is by design and documented in `docs/rules/laravel-12.md`.
  - `config/sanctum.php:50` sets expiry to 525,600 min (365 days). `sanctum:prune-expired` runs daily if cron runs.
- **What best practice says.**
  - Laravel 12.x: "You should not use API tokens to authenticate your own first-party SPA. Instead, use Sanctum's built-in SPA authentication features." The same page says tokens are hashed with SHA-256 before storage (reported [S1]).
  - OWASP Session Management: "Do not store authentication tokens … in localStorage or sessionStorage", and use "HttpOnly; Secure; SameSite=Strict cookies (preferred) or a Backend-for-Frontend" (reported [S5]). The HTML5 sheet says the same about session identifiers (reported [S4]).
  - RFC 10017 (OAuth 2.0 for Browser-Based Apps, BCP, August 2026) ranks the BFF pattern most secure and "strongly recommended for business applications … and applications that handle personal data" (reported [S7]).
- **Gap.** One XSS steals two long-lived credentials. One of them (the hash) is also what a database dump, backup or read-only SQL access holds for every user, so the hashing gives no protection: anyone who can read the table can log in as anyone (verified, code; impact guess). There is no CSP to limit XSS (§5).
- **Cheapest moves, smallest first.**
  - Check `expires_at` in `resolveUserFromToken`.
  - Revoke the current token on logout.
  - Shorten expiry to days, with silent renewal.
  - Stop persisting `accessToken`: show it once on /profile.
  - Then move the web app to Sanctum SPA cookies.
  - Desktop can keep a bearer in memory, with `safeStorage` for "stay signed in" [S26]; on Linux without a keyring it falls back to `basic_text`, which is unprotected.
- The hash login is a deliberate product feature, so it needs an owner decision. Option C in the table below keeps the feature with a separate, revocable, hashed "login key" instead of the column value.

### 2. Secrets at rest

| Tool | Secret type | Leaves the device? | At rest | Source |
|:--|:--|:--|:--|:--|
| Postman | secure variable = vault secret | Local Vault: no. Shared Vault: "end-to-end encrypted" | AES-256; vault key in OS password manager | reported [S13] |
| Insomnia | secret vars in private sub-envs | "not synced or exported"; cloud is E2EE (AES-GCM-256, passphrase never stored) | vault key held by user; other env vars "stored on disk without encryption" | reported [S14] |
| Bruno | secret vars | no; only names in the committed file | "OS level encryption when available or falls back to AES256" | reported [S15] |
| Hoppscotch | secret vars | "never be synced to the server or shared" | not stated | reported [S16] |
| Yaak | encrypted values | per-workspace key | ChaCha20-Poly1305, master key in OS keychain | reported [S17] |
| **Postboy** | `is_secret` flag | **yes, to the server and to every member** | **plaintext** column; `*VariableResource` returns `value` | verified, code |

- **Laravel's `encrypted` cast** uses "OpenSSL and the AES-256-CBC cipher" with a MAC. Key rotation goes through `APP_PREVIOUS_KEYS`. The column must be `TEXT` or larger, and "you will not be able to query or search encrypted attribute values" (reported [S3]).
- **What the cast protects against.** A leaked database dump or backup is unreadable without `APP_KEY`.
- **What it does not protect against.** It does nothing against anyone who can run the app, read `.env`, or call the API as a member. Postboy already uses it for `IamSession.refresh_token`. It already stores integration tokens only as a hash plus last four, shown once (verified, code). Those are the two patterns to copy.
- **Minimal plan.**
  - Put the `encrypted` cast on every `value` whose row is secret.
  - Return secret values only to the sender at send time, or behind an explicit "reveal" that writes an audit row, never in list responses.
  - Long term, consider Hoppscotch/Bruno-style local-only secrets for desktop.
- Note that the relay must still see the real value to send it.

### 3. The relay (SSRF)

C2 §5 already holds the checklist and the IP-form results (`C2-proxy-and-relay-at-scale/ssrf/guardcheck.php`). New in S3, run on real sockets (`S3-lab/relay`):

| Check | Result | Label |
|:--|:--|:--|
| DNS rebinding (first answer public, second private) | real code made one lookup and hit only the public host | verified [L] |
| Same, with `CURLOPT_CONNECT_TO` removed | the POST **reached the private service**; `guardConnectedIp` threw only afterwards | verified [L] |
| Cross-origin redirect | `Authorization`, `Cookie` dropped; **`X-API-Key`, `Api-Key`, `X-Auth-Token`, `PRIVATE-TOKEN` sent to the new host** | verified [L] — **check this** |
| Ports | any port accepted | verified [L] |
| Still open from C2 | 192.0.0.0/24 and Azure 168.63.129.16 allowed; own public IP allowed; no audit log; 60/min but no in-flight cap (one user can hold about 30 FPM workers for 30 s) | verified (code) |

- **Why the pin result matters.** The pin is the line that stops writes. `ProxyControllerTest` covers it only with `Http::fake`, which never reaches curl. The code comment records that an earlier pin was silently inert (verified, code). A real-socket test is the only thing that would catch a regression.
- **Redirect headers.** Guzzle's middleware, curl and browsers also keep custom headers across redirects (guess based on behaviour, not re-tested), so this matches common practice. Postboy, though, knows which headers its own auth config injects.
- **Suggested fix.** Drop every header the endpoint's auth config marks as a credential, plus any whose name matches the masking rule, on a cross-origin hop.
- **Related advisory.** `symfony/http-foundation` CVE-2026-149603 lets a crafted multipart body make an `UploadedFile` point at a server file (reported [S35]). The relay is the one place that reads uploads (`getRealPath()`) and sends them to an arbitrary URL. Laravel's `file` rule rejects such a file (`isValidFileInstance` returns false when `isValid()` is false; verified in illuminate/validation 12.77). `ProxyRequestRequest` applies `file` to `binary` and `parts.*.file`, and the controller uses `validated()`, so the route looks protected (verified, code). Upgrade anyway.

### 4. Electron

- **Configuration** (verified, code and lab).
  - The main window has `contextIsolation`, no `nodeIntegration` and `webSecurity` on. Effective `sandbox: true` is the default since Electron 20 (reported [S30]).
  - The main window has **no `setWindowOpenHandler`, no `will-navigate` guard and no permission handler**. Only the OAuth windows have them.
  - No IPC handler checks `senderFrame`. `accept-certificate` adds any string with no prompt.
  - No fuses are set. There is no auto-updater, and no Windows signing config. The mac entitlements include `allow-dyld-environment-variables` and `disable-library-validation`.
- **Electron's checklist** has 20 items (reported [S22]). Postboy misses these:
  - #5, permission handler: Electron's docs say "By default, Electron will automatically approve all permission requests".
  - #7, CSP.
  - #13, limit navigation.
  - #14, limit new windows.
  - #17, validate IPC sender.
  - #18, avoid `file://`.
  - #19, fuses.
- **Lab, with Postboy's unmodified `main.js` and `preload.js`** (`S3-lab/electron`, verified [L]).

| Path | Bridge (`electronAPI`)? | What the outside page could do |
|:--|:--|:--|
| Link in an endpoint description (`InlineMarkdown`, `target=_blank rel=noopener noreferrer`), plain `_blank`, `window.open` | no | read an intranet page that sends no CORS headers (CORS passthrough is on the whole default session); notifications, geolocation, camera, mic, clipboard-read `granted`; **read the user's clipboard** |
| Main window navigated to an outside page | **yes** | everything above, plus `acceptCertificate(fp)` → its self-signed server accepted with **no dialog** (control: dialog, timeout); `oauth2Authorize(<IAM>, loopback, 'iam')` with **its own PKCE challenge** returned the code |
| `file://` page (production build) | yes | `fetch('file:///etc/passwd')` returned the file (fuse `GrantFileProtocolExtraPrivileges` defaults to on [S24]) |

- **Electron's default here is safe.** Child windows did **not** inherit the preload (verified [L]; the docs only say security-related webPreferences are inherited [S23]).
- **The main-window row is the dangerous one.** `/api/auth/iam/exchange` takes only `code`, `code_verifier` and `redirect_uri` (verified, code). So a page that gets the bridge and an IdP that approves silently could turn that into a Postboy session for the attacker (**check this**; the lab used a fake IdP, and whether the real one re-prompts is unknown).
- **What navigates the main window today?** I found no plain link without `target` (guess). An XSS would, and so would a link added later without `target`. The cheap guard is `will-navigate` → deny.
- **Versions.** Electron 45 is supported until about 2027-04-27 (reported [S27]). GHSA-5q23-9fhh-mfv4 (high) affects 45.0 to <45.1.0; `^45.6.1` is already past it (reported [S28]). CVE-2025-55305 needs ASAR-integrity fuses, which Postboy does not enable (reported [S29]).
- **Fix list.** The first six items are small. The `app://` protocol is a larger change that S2 also recommends for speed.
  - `setWindowOpenHandler` → `shell.openExternal` for https only, deny everything else.
  - `will-navigate` → deny anything but the app origin.
  - Deny-all permission handlers on `defaultSession`.
  - Apply the CORS injection only to requests whose `webContentsId` is the main window, and only for the user's own sends.
  - Move certificate acceptance into main, showing the prompt there, and remove `acceptCertificate` from the bridge (along with dead `onCertificateError`, flagged by C5).
  - `senderFrame` checks on all three handlers.
  - Serve from `app://` instead of `file://`.
  - Fuses: `RunAsNode`, `EnableNodeOptionsEnvironmentVariable` and `EnableNodeCliInspectArguments` off; `EnableCookieEncryption` and `OnlyLoadAppFromAsar` on; `GrantFileProtocolExtraPrivileges` off. electron-builder documents an `electronFuses` key under v27 "next" (reported [S25]); in v26, use an `afterPack` hook.

### 5. CSP, SRI and the npm supply chain

- **Headers.** Neither the DEPLOYMENT.md nginx block nor `index.html` sets CSP, HSTS, `X-Content-Type-Options`, `frame-ancestors` or `Referrer-Policy`, and TLS is "(Optional)" (verified, code).
- **A starting CSP for the built app:** `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' https://<api>; object-src 'none'; base-uri 'none'; frame-ancestors 'none'`. The web app calls only the Postboy API, since sends go through the relay.
  - Vite inlines small assets as `data:`, so either allow `data:` or set `assetsInlineLimit: 0`. `html.cspNonce` exists for nonce-based setups (reported [S31]).
  - Styles set through `el.style.x = …` are not blocked by `style-src`, but `style=""` attributes and injected `<style>` tags are (reported [S32]). React's `style={{}}` prop sets properties, so `'unsafe-inline'` may be droppable after a test (guess).
  - Canvas needs nothing.
  - Ship it first as `Content-Security-Policy-Report-Only`.
  - In Electron, deliver the same policy from main through `onHeadersReceived` for the app's own pages (reported [S22]).
- **SRI** adds little for same-origin bundles (guess). No Vite-native option was found; plugins exist (reported).
- **Supply chain.**
  - CI gates `composer audit` but not `npm audit` (verified).
  - **Today:** frontend has 1 moderate. Electron has 12 moderate and 1 high (`tar`, 22 advisories, build tooling only). Backend has 36 advisories in 11 packages (verified [L]; detail in `S3-lab/audit`).
  - **What the 2026-12-07 update shows** (`0ac79bd`): fixes arrive after a red pipeline, and the desktop tree was never made clean. Ten days later the backend is red again.
  - **Background.** Shai-Hulud (September 2025) spread through "harmful install-time scripts" in packages from compromised maintainers (reported [S34]). npm 11 now has `min-release-age` ("only versions that were available more than the given number of days ago will be installed") and `ignore-scripts` (reported [S33]).
  - **Cheapest policy.**
    - `npm audit --audit-level=high` on frontend, plus on electron with `--omit=dev`.
    - A weekly scheduled `composer audit`/`npm audit` run, so advisories show before a merge does.
    - `min-release-age=7` in `.npmrc`.
    - `ignore-scripts=true` with an allow-list for `electron` and `esbuild`.
    - `npm ci` only.
    - Pin `.github/workflows/release.yml` off Node 20.
- **Runtime.** PHP 8.2, named in DEPLOYMENT.md, gets no security fixes after **2026-12-31** (reported [S11]).

### 6. Single sign-on

- **What is good** (verified, code).
  - PKCE S256 and `state` everywhere.
  - The IAM client is confidential, and the server exchanges the code.
  - The refresh token is stored encrypted.
  - The web popup is opened without an opener and answers over a same-origin BroadcastChannel.
  - Logout calls the IdP's logout URL.
  - The desktop callback is caught in `will-redirect`, so nothing listens.
- **Gaps.**
  - (a) RFC 8252 §8.12: "native apps MUST NOT use embedded user-agents to perform authorization requests", because the host "can record every keystroke" (reported [S9]). Both target-API OAuth and IAM run in an embedded `BrowserWindow`. For IAM, Postboy is first-party, so the risk is mostly that users learn to type company passwords into app windows (guess). §7.3 wants a real loopback listener on an ephemeral port, with the system browser.
  - (b) The IAM exchange is not bound to the device that started it (§4).
  - (c) RFC 9700: public clients "MUST use PKCE", and refresh tokens "MUST be sender-constrained or use refresh token rotation" (reported [S8]). Server-held refresh fits that.
  - (d) Logout does not revoke a password-login token (§1), and there is no back-channel logout (OIDC Back-Channel Logout 1.0 exists for this [S10]).

### 7. Privacy of shared data

- **What gets masked today** (verified, code). History and Example masking matches field names (`CREDENTIAL_BODY_FIELDS`, `looksSecretLike`) and values the request sent. Server backfill (`SharedCopyRedactor`) matches names only. The browser Scratchpad journal is unmasked in `localStorage`.
- **Lab** (`S3-lab/redaction`, verified [L]): 17 fake secrets in real formats, 200 ordinary bodies, 3 with personal data.

| Detector | Caught | False alarms |
|:--|:--|:--|
| Postboy today | 3/17 | 0/200 |
| gitleaks, all 222 rules | 14/17 | **50/200** (`generic-api-key` on pagination cursors and publishable keys) |
| gitleaks without `generic-api-key` | 9/17 | 0/200 |
| secretlint recommend | 9/17 | 0/200 |
| Postboy + gitleaks provider rules | **12/17** | **0/200** |
| any, on personal data | 0/3 | n/a |

- **Missed by name matching:** AWS STS keys, a JWT under `jwt`, a GitHub PAT under `key`, Stripe, Slack, SendGrid, OpenAI, an RSA private key, a DB URL with a password, and a Slack webhook.
- **This matches published numbers.** A 2023 comparison measured gitleaks precision at 46% and TruffleHog's regex-plus-entropy at 6% (reported [S20]).
- **What other tools do.** Postman runs pattern-based Secret Scanner and Local Secret Protection, which move detected values into the vault before data leaves (reported [S13]). None of the five tools masks personal data in History or examples; only Postman Insights offers optional regexes for emails, phones and cards (reported).
- **Is "scan before share" without AI reasonable? Yes.**
  - Port gitleaks' provider rules (MIT, plain regex plus entropy, 222 rules in v8.30.1 [S18]) or use secretlint's browser-capable core (MIT [S19]).
  - Run them on the body before POST, as masking runs today, and server-side in `SharedCopyRedactor`.
  - GitHub's push protection likewise pairs provider patterns with a separate generic detector [S21]. Keep the generic entropy rule as a **warning, not a mask**, and skip `next_page_token`, `cursor`, `publishable_key` and `client_id`.
  - Add opt-in personal-data patterns: email, phone, and card numbers with a Luhn check.
  - Never call a provider to "verify" a key, as TruffleHog does: that sends the user's secret to a third party.

### 8. Audit and abuse

- **Rate limits** (verified, code): only `throttle:proxy` (60/min by user or IP) and integration sync have limits. `auth/login`, `auth/register` and `auth/iam/exchange` have none, and there is no global API limit or nginx `limit_req`.
  - OWASP wants failed-login counters on the account, not only the IP (reported [S6]).
  - Laravel's starter throttling locks out "for one minute" after "several attempts", keyed by email and IP (reported [S2]).
  - **Minimal set:**
    - login: 5 a minute per email plus IP, and 20 per email per hour;
    - IAM exchange: 10 a minute per IP;
    - register: 3 an hour per IP;
    - relay: an in-flight cap of about 3 per user (C2).
- **Logs.** OWASP lists "Session identification values", "Access tokens" and "Authentication passwords" as things that "should usually not be recorded directly" (reported [S12]).
  - Add one audit table for: sign-in success and failure, token create and revoke, secret reveal, share or role changes, and relay sends (user, host, resolved IP, method, status, bytes; never headers or bodies, as C2 said).
- **Alerting** for a team of tens:
  - a daily summary of failed logins over a threshold;
  - relay 4xx blocks (`SsrfViolationException`) per user;
  - new admin roles;
  - a red `composer audit` or `npm audit` from a weekly scheduled run.
  - Mail or Slack is enough.

## Options compared

| Option | What it gives | Cost | Risk | Breaks which rule |
|:--|:--|:--|:--|:--|
| A. Quick fixes: upgrade deps, login throttle, Electron handlers + permissions + navigation, expiry check, logout revoke | closes the verified desktop paths and brute force | 2-3 days | low; mostly additive | none |
| B. A + encrypt secret values, reveal-with-audit, provider-rule scan before share, CSP report-only, audit table | covers secrets at rest and shared copies | ~2 weeks | masking false positives; reveal flow UX | none |
| C. B + Sanctum SPA cookies on web, memory + `safeStorage` on desktop, hash login replaced by a hashed, revocable "login key" | matches Laravel/OWASP/RFC 10017 | 2-3 weeks | CORS/CSRF setup; changes a documented feature | the "login by token from the DB" rule in `docs/rules/laravel-12.md` (owner decision) |
| D. C + system-browser SSO with loopback listener, `app://` protocol, fuses, Windows signing | full Electron checklist and RFC 8252 | +1-2 weeks | packaging changes per OS | none |

## Recommendation and the cheapest test to prove it

**Do A this week, B next, then decide on C.** Ranked table:

| # | Topic | Best practice | What Postboy does | Gap | Effort |
|:--|:--|:--|:--|:--|:--|
| 1 | Dependencies | gate on audits; patch fast [S33][S34] | composer gate only; 36 new advisories today | build red; `http-foundation` and `framework` behind | hours |
| 2 | Desktop windows and permissions | deny new windows, navigation and permissions; validate IPC [S22] | none on main window; CORS passthrough on whole session | outside page reads intranet and clipboard (lab) | 1 day |
| 3 | Desktop bridge and `file://` | custom protocol, fuses, no renderer-driven trust decisions [S22][S24] | silent `acceptCertificate`; IAM authorize from any page; `file://` reads disk | **check this**: needs only a navigation or XSS | 1-3 days |
| 4 | Login abuse | throttle by account and IP [S6][S2] | none on login, register, IAM exchange | brute force, credential stuffing | hours |
| 5 | Token storage and lifetime | cookie or BFF for first-party SPA [S1][S5][S7] | two credentials in `localStorage`, 365 days, no revoke on logout, hash login ignores expiry | XSS or DB read = long-lived account access | hours (quick fixes) to weeks |
| 6 | Security headers / CSP | CSP, HSTS, nosniff, frame-ancestors | none; TLS optional | no XSS damping | 1 day |
| 7 | Secrets at rest | vault/E2EE or local-only [S13]-[S17]; `encrypted` cast [S3] | plaintext, sent to all members | DB dump or any member sees every secret | 3-5 days |
| 8 | Shared data scan | provider patterns [S13][S18][S19] | name matching, 3/17 | 9 of 17 formats leak into History/Examples | 3 days |
| 9 | Relay details | strip credentials cross-origin; metadata list; ports; audit | custom key headers follow redirects; C2 gaps | key sent to a third party on redirect | 1 day |
| 10 | Runtime | supported PHP [S11] | PHP 8.2 in DEPLOYMENT.md | EOL 2026-12-31 | 1 day |
| 11 | SSO on desktop | system browser, loopback port [S9] | embedded window | users type IdP passwords into the app | 3-5 days |
| 12 | Desktop packaging | minimal entitlements, signing, fuses | DYLD + library-validation entitlements; no Windows signing; no fuses | weaker code-injection defences | 1-2 days |

**The five checks worth turning into automated tests:**

1. **Relay pin on real sockets** (PHPUnit `@group network`).
   - Make the guard's block list injectable.
   - Run a tiny DNS stub that answers public then private, as `S3-lab/relay/dns.py` does, plus two loopback servers.
   - Assert the private server sees no request and the result is the public one.
2. **Cross-origin redirect drops credentials** (`Http::fake` sequence).
   - A 302 to another host with `Authorization`, `Cookie`, `X-API-Key` and the auth config's API-key header.
   - Assert none reach hop 2, and all reach a same-origin hop.
   - Add a sibling test: an invalid `UploadedFile` in `parts` gets a 422.
3. **Electron hardening e2e** (Playwright `_electron`).
   - Clicking a description link opens nothing in Electron, and `shell.openExternal` is called with https only.
   - `location.href = 'https://example.test'` in the main window is cancelled.
   - `Notification.requestPermission()` returns `denied`.
   - A page that is not the app gets no `electronAPI`.
   - A fetch from a non-app window to a no-CORS server fails.
4. **Auth abuse.**
   - The 6th failed `POST /auth/login` in a minute returns 429, and so does the 11th `iam/exchange`.
   - An expired token cannot log in by value.
   - `POST /auth/logout` makes the same bearer return 401.
5. **Scan-before-share corpus.**
   - A Vitest over `redactSharedResponseBody` (and the PHP redactor) with credential formats generated at test time, as `S3-lab/redaction/corpus.mjs` does, so no key-shaped string is committed.
   - Assert every provider-format secret is masked and the 200 ordinary bodies are unchanged.

Cheapest single test to prove the top risk: test 3's first two asserts. They fail on `main` today and pass once the two handlers are added.

## What I could not find out

- Whether the real IdP (iSupply IAM) approves silently with a live session. That decides whether finding 3 can lead to an account takeover.
- Whether anything in the app can navigate the main window today besides an XSS. I found nothing; a dropped link might (guess).
- macOS and Windows behaviour (Linux only), and whether electron-builder 26 accepts `electronFuses`.
- Apple's own wording on the two entitlements. The pages were found but not read, so I give no quote.
- GHSA-296p-m29w-w257 (macOS ASAR integrity). I could not read it; it only matters once the ASAR fuses are on.
- How production stores `.env`/`APP_KEY` and backups, which decides what the `encrypted` cast buys.
- `npm audit signatures`. Not run, because it needs an install from the project lockfile.

## Sources (link, date, what it was used for)

Pages fetched 2026-12-16/17 unless noted.

- [S1] https://laravel.com/docs/12.x/sanctum — SPA vs API tokens, expiry, SHA-256 storage.
- [S2] https://laravel.com/docs/12.x/authentication — login throttling; https://laravel.com/docs/12.x/fortify — `EnsureLoginIsNotThrottled`.
- [S3] https://laravel.com/docs/12.x/encryption and https://laravel.com/docs/12.x/eloquent-mutators — cipher, MAC, `APP_PREVIOUS_KEYS`, cast limits.
- [S4] https://cheatsheetseries.owasp.org/cheatsheets/HTML5_Security_Cheat_Sheet.html — local storage.
- [S5] https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html — token storage, cookies or BFF.
- [S6] https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html — login throttling.
- [S7] https://www.rfc-editor.org/rfc/rfc10017.html (August 2026), status at https://datatracker.ietf.org/doc/draft-ietf-oauth-browser-based-apps/ — BFF, storage.
- [S8] https://rfc-editor.org/rfc/rfc9700.html (January 2025) — PKCE, refresh tokens.
- [S9] https://rfc-editor.org/rfc/rfc8252.html (October 2017) — §7.3, §8.3, §8.12.
- [S10] https://openid.net/specs/openid-connect-rpinitiated-1_0.html (2022) and https://openid.net/specs/openid-connect-backchannel-1_0.xml (2023) — logout.
- [S11] https://www.php.net/supported-versions.php — PHP 8.2 EOL 2026-12-31.
- [S12] https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html — what not to log.
- [S13] https://learning.postman.com/docs/use/postman-vault/manage-vault-secrets.md, …/postman-vault-key.md, …/secret-scanner/how-secret-scanner-works.md, …/secret-scanner/local-secret-protection — vault, scanner.
- [S14] https://developer.konghq.com/insomnia/environments/ and https://developer.konghq.com/insomnia/data-security/ — Insomnia.
- [S15] https://docs.usebruno.com/secrets-management/secret-variables.md — Bruno.
- [S16] https://docs.hoppscotch.io/documentation/features/environments — Hoppscotch.
- [S17] https://yaak.app/docs/using-yaak/secrets-encryption — Yaak.
- [S18] https://github.com/gitleaks/gitleaks (v8.30.1, MIT; `config/gitleaks.toml`, 222 rules) — scanner rules, lab.
- [S19] https://github.com/secretlint/secretlint (MIT) and https://github.com/secretlint/webextension — browser-capable rules, lab.
- [S20] https://arxiv.org/abs/2307.00714 (July 2023) — detector precision.
- [S21] https://docs.github.com/en/enterprise-cloud@latest/code-security/concepts/secret-security/push-protection — provider, generic and AI-detected secrets.
- [S22] https://www.electronjs.org/docs/latest/tutorial/security — checklist.
- [S23] https://www.electronjs.org/docs/latest/api/window-open — child window preferences.
- [S24] https://www.electronjs.org/docs/latest/tutorial/fuses — fuse defaults.
- [S25] https://www.electron.build/docs/tutorials/adding-electron-fuses — `electronFuses` (v27 "next").
- [S26] https://www.electronjs.org/docs/latest/api/safe-storage — per-OS protection, Linux `basic_text`.
- [S27] https://releases.electronjs.org/schedule — Electron 45 EOL about 2027-04-27.
- [S28] https://github.com/electron/electron/security/advisories (page 1, 2026-12-15) — GHSA-5q23-9fhh-mfv4, GHSA-9vrx-2w5f-5mw4.
- [S29] https://osv.dev/vulnerability/CVE-2025-55305 — ASAR integrity bypass scope.
- [S30] https://www.electronjs.org/docs/latest/breaking-changes — sandbox default, Electron 29 and 45 changes.
- [S31] https://vite.dev/guide/features (v8.4.2) — CSP, `html.cspNonce`, `data:` assets.
- [S32] https://developer.mozilla.org/docs/Web/HTTP/Headers/Content-Security-Policy/style-src (2025-12-15) — inline styles vs CSSOM.
- [S33] https://docs.npmjs.com/cli/v11/using-npm/config — `min-release-age`, `ignore-scripts`.
- [S34] https://blog.github.com/security/supply-chain-security/our-plan-for-a-more-secure-npm-supply-chain/ (2025-09-22) — Shai-Hulud, npm token changes.
- [S35] https://symfony.com/cve-2026-149603 (2026-12-16) — FileBag advisory.
- [C2] `C2-proxy-and-relay-at-scale.md` §5 — SSRF checklist and IP forms.
- [C5] `C5-desktop-sending-engine.md` §4 — `onCertificateError`, IPC.
- [S2-doc] `S2-app-performance-at-scale.md` — `app://` scheme.
- [L] `S3-lab/` — all lab results.
- Code: `frontend/src/lib/authStore.ts`, `backend/app/Services/AuthService.php`, `backend/config/sanctum.php`, `backend/routes/api.php`, `backend/app/Services/ProxyService.php`, `backend/app/Http/Requests/Proxy/ProxyRequestRequest.php`, `backend/app/Http/Requests/Auth/IamExchangeRequest.php`, `electron/main.js`, `electron/preload.js`, `electron/resources/entitlements.mac.plist`, `frontend/src/lib/scenarioRunRedaction.ts`, `DEPLOYMENT.md`, `azure-pipelines.yml`, commits `0ac79bd`, `ed0a62a`.
