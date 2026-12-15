# S3 Web and desktop security practice, checked against ours

> **Read first:** `00-context.md`. **Goal:** a short list of the places where current best practice differs from what Postboy does, ranked by risk, for an app that holds teams' API credentials and can send arbitrary requests.

## Why it matters

Postboy stores tokens and passwords (as secret variables, in logins and in saved examples), masks them wherever others can read, sends requests to any host (including through a server relay), and runs in Electron with the power to reach internal networks. A leak or an abused relay would be serious, and agents write most of the code. The team has done hardening work (masking everywhere, SSRF guards, SSO session checks), but there has been no outside review.

## Questions

1. **Token storage in a single-page app.** Sanctum bearer tokens kept in the browser (where: `localStorage`, memory, cookie?). Current guidance on `httpOnly` cookies versus bearer tokens for first-party SPAs, XSS exposure, token lifetimes and rotation, and what Laravel's own docs recommend for SPA versus API tokens in 2026.
2. **Secrets at rest.** How do Postman, Insomnia, Bruno and Hoppscotch protect stored secrets (a vault, OS keychain, encryption at rest, "secret" variable types that never sync)? What should Postboy's server do with secret variable values (encrypted columns, who can read them, audit)? What do Laravel's `encrypted` casts guarantee and not guarantee?
3. **The relay (SSRF).** A checklist from OWASP and real incident write-ups: private and metadata IPs, DNS rebinding, redirects, IPv6 and decimal or octal IP forms, URL parser differences, port and scheme limits, response size and time caps. Test cases a team can automate.
4. **Electron.** Current hardening guidance: context isolation, sandbox, disabled `nodeIntegration`, IPC validation, content security policy, navigation and window-open limits, protocol handlers, auto-update signing, and the risks of the CORS passthrough in `main.js` (webSecurity off or header rewrite). What do Electron's own security checklist and recent CVEs say we must check?
5. **Content security policy and third parties**: a CSP for a Vite-built React app with canvas and inline styles, subresource integrity, supply-chain protection for npm (lockfile policy, provenance, install scripts), and what our recent dependency security update implies.
6. **Single sign-on.** Notes on OAuth/OIDC with PKCE for web and a desktop app (loopback redirect versus custom protocol), logout propagation, and refresh handling, checked against common mistakes.
7. **Privacy of shared data**: History and examples store request and response bodies with credentials masked; masking by field name has gaps (personal data in bodies, tokens in unusual fields). What do other tools do beyond name matching (entropy detection, secret scanners such as gitleaks patterns)? Is a "scan before share" step reasonable without AI?
8. **Audit and abuse**: rate limits on login and the relay, logging without secrets, alerting. Minimal for a team of tens.

## Limits

No penetration of any live system. This is a desk review of practice and documents; findings that look like real defects in our setup should be reported as "check this", not exploited.

## Hand back

A ranked table (topic, what best practice says, what Postboy appears to do as stated in `00-context.md` and the repo if available, gap, effort), and the five checks worth turning into automated tests.
