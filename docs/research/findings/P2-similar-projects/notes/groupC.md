# Group C: terminal and CLI API clients (notes, 2026-12-17)

Labels: **verified** = primary source read (repo file in a shallow clone at the commit noted, or the vendor's own doc page); **reported** = third-party page or a cached copy of a GitHub page whose date is older than today; **guess** = my inference, not stated anywhere.

Method: shallow clones (`git clone --depth 1`) into (lab clone) , `git ls-remote --tags` for tag lists, and `git fetch --depth 1 origin tag X` to read tag commit dates. Nothing was built, installed or run. GitHub HTML via curl was refused by the proxy; GitHub pages via WebFetch came from cached copies (dates noted). GitHub issue *search* URLs are robots-disallowed, so "issues with many reactions" could not be sorted by reactions; issue lists below are the default (newest) view. The WebFetch hourly cap was hit near the end, so the ATAC, Posting and Slumber issue lists were not read.

Clone commits read:
- posting 0ce7d88 (2026-12-09)
- ATAC f976ee5 (2026-10-19)
- hurl a3d17e2 (2026-12-17)
- stepci e9af898 (2024-08-03)
- slumber 4a847a8 (2026-12-13)
- kulala.nvim 0ed96c8 (2026-12-17)
- httpyac 89a439d (2026-03-04)
- vscode-restclient 0773d56 (2026-01-30)

---

## 1. Posting (darrenburns/posting), TUI

**What / who / licence / price**
- Terminal HTTP client by Darren Burns (pyproject `authors`). **verified** [S1, S2]
- Licence: Apache License 2.0 (LICENSE file). A NOTICE file credits httpx (BSD-3) and a fork of Charm's Ultraviolet (MIT). **verified** [S3]
- Price: free and open source. No paid tier was found. **verified** (licence) / **not found** (paid tier)

**Stack**
- Posting 2.x (stable, latest 2.11.2) is Python ≥3.11 on Textual 6.1.0, httpx 0.28.1 (pinned and monkeypatched), and pydantic. **verified** [S2]
- **Posting 3 is a rewrite in Go**: `go.mod` module `github.com/darrenburns/posting/v3`, Go 1.25.5. It uses Darren Burns' own `terma` TUI library and an Ultraviolet fork, and ships as a single binary for macOS, Linux and Windows. Status is public beta (3.0.0-beta.0 on 2026-10-13, beta.1 on 2026-10-15). `uv` and `pipx` installs stay on Posting 2. **verified** [S4, S5]

**Storage model**
- A collection is a plain directory of `*.posting.yaml` files (one request per file), with folders for grouping and "no hidden files or metadata". The docs say collections are easy "to share, review and keep in version control". **verified** [S6]
- Example from the docs [S7], trimmed:
  ```yaml
  name: Create user
  method: POST
  url: https://${API_HOST}/users/:team
  body:
    content: |-
      { "firstName": "John" }
    content_type: application/json
  headers:
  - name: X-Request-ID
    value: docs-example
  ```
- Environments are dotenv files. Posting 3 layers them: `posting.env` (base), `posting.local.env` (git-ignored secrets), `<name>.env`, `<name>.local.env`. **verified** [S8]
- Compatibility caveat: if a request is saved in Posting 2, the Posting 3-only fields (`kind`, `graphql`, `grpc`, `variable_scope`) are removed. **verified** [S9]

**Tagline and standout features**
- README tagline: "A powerful HTTP client that lives in your terminal." pyproject description: "The modern API client that lives in your terminal." **verified** [S1, S2]
- Features listed in the README [S1] (**verified**):
  - request tabs and "jump mode"
  - layered environments with a variables screen
  - header autocompletion
  - collapsible JSON tree with JSONPath filtering and response search
  - HTTP, GraphQL and gRPC (including streaming), plus SSE
  - request timing and persistent history
  - 37 themes, $EDITOR/$PAGER integration
  - curl import (paste into the URL bar) and curl export
  - import from OpenAPI, Postman and Bruno
  - command palette (`ctrl+p`, fuzzy search, some actions are palette-only) [S10]
  - `posting remote`, so coding agents can drive a running instance, and a bundled `using-posting` agent skill
- 3.0.0-beta.1 adds WebSocket. 3.0.0-beta.0 adds OAuth 2.0 (auth code with PKCE, client credentials, tokens kept in the OS keychain), multipart uploads, and Bruno import. **verified** [S4]
- `posting run` runs saved requests headless and emits `--json`. The docs state plainly: "This is a request-execution command, not an assertion-based test runner" and "Custom response assertions are outside its current scope." **verified** [S11]

**Weaknesses**
- Posting 3 has no scripting at all: "Posting 3 doesn't run scripts". Posting 2's Python pre-request and post-response scripts are kept in the files but not executed. **verified** [S12]
- There are no assertions, so it cannot be used as a test runner. **verified** [S11]
- Posting 2.11.1 (2026-10-05) fixed a code-execution hole: YAML Python object tags in request files could run code from a crafted collection (#348, #383). **verified** [S4]
- The issue list sorted by reactions could not be read (robots-disallowed). The releases page showed 64 open issues and 24 open PRs (cached copy dated 2026-11-27). **reported** [S13]

**Stars and releases**
- Stars: about 12,691 per relatedrepos.com, read 2026-12-17 (the page date is unclear; a "Dec 10, 2026" activity date sits beside it). **reported** [S14] A GitHub star count could not be read: the cached repo page had no sidebar and curl to github.com was refused.
- Latest stable: **2.11.2**, 2026-10-05 (changelog and tag commit). Latest pre-release: **v3.0.0-beta.1**, 2026-10-15 (tag commit date; the changelog heading says 15th October 2026). **verified** [S4, S15]

**Schema / contract checks**
- None. Posting has no assertion or schema feature. Its OpenAPI support is import only (it generates requests). **verified** [S11, S16]

**Concurrency**
- Request tabs can be sent independently from the UI. There is no load or parallel test mode and no race assertions. **verified** (tabs) [S4] / **not found** (load)

**Timing breakdown**
- Posting 3 has a "Trace" tab with these stages: connect, tls handshake, send headers, send body, receive headers (≈TTFB), receive body, response closed. **There is no DNS stage** in the documented list. Traces are saved in history. **verified** [S17]
- Other features (**verified** [S1, S4, S10]):
  - code generation: curl only (with resolved values or with variable expressions preserved)
  - filtering: JSONPath in the JSON tree
  - command palette: yes
  - import: OpenAPI, Postman, Bruno, curl, plus Postman and Bruno environments

**Notable 2025–2026 changes**
- 2.10.0 (dated 25 Mar on the releases page, year not shown).
- 2.11.0, 2026-09-26: History tab, variables screen.
- 2.11.1: YAML security fix.
- 2.11.2: client-certificate fixes.
- 3.0.0 betas from 2026-10-13: the Go rewrite, which adds GraphQL, gRPC, WebSocket, SSE, OAuth2, remote control and agent skill, and traces, and drops scripting.
- All **verified** [S4]

---

## 2. ATAC (Julien-cpsn/ATAC), TUI

**What / who / licence / price**
- "ATAC is Arguably a Terminal API Client", by Julien Caposiena. MIT licence (LICENSE: "Copyright (c) 2025 Julien Caposiena"). **verified** [S20, S21]
- Philosophy: "free, account-less, and offline for now and forever." **verified** [S20]
- Price: free. **verified**

**Stack**
- Rust (edition 2024, rust-version 1.93): ratatui 0.30.2, reqwest 0.13.5 with rustls, tokio, reqwest-websocket. Scripts run on `boa_engine` 0.22.0, an embedded JavaScript engine. **verified** [S22]
- The README says pre- and post-request scripts are supported. That they are JavaScript is a **guess** from the boa_engine dependency.

**Storage model**
- Per the README feature table: "Your own committable, readable, versioned and retro-compatible files (JSON or YAML)". Environments are `.env.<name>` files (the source reads files whose names start with `.env.`; the CLI help says "from the file .env.my_env"). **verified** [S20, S23]
- YAML collection example from the repo [S24], trimmed:
  ```yaml
  name: Yaml collection
  last_position: 11
  requests:
  - name: Test Get
    url: https://httpbin.org/get
    headers:
    - enabled: true
      data: [cache-control, no-cache]
    auth: no_auth
    settings: { allow_redirects: true, timeout: 30000 }
  ```
- **guess**: UI state such as `last_position` lives in the collection file, which may make git diffs noisy.

**Tagline and features**
- GitHub description: "A simple API client (postman like) in your terminal." (cached copy 2026-11-26). **reported** [S25]
- Features from the README table (**verified** [S20]):
  - methods include QUERY, TRACE and CONNECT
  - auth: Basic, Bearer, Digest, JWT. OAuth1/2 and AWS are listed as "soon".
  - WebSocket (text, binary, ping, pong, close)
  - MQTT client (3.1.1 and 5)
  - pre- and post-request scripts
  - code export to HTTP, cURL, PHP Guzzle, NodeJS Axios and Rust Reqwest
  - import from Postman v2.1.0 and Postman environments, cURL, and OpenAPI. The README itself labels OpenAPI import "(AI generated, prone to bugs)".
  - themes, remappable keys, Vim and Emacs text-input bindings (v0.23.0)
  - "Full command line usage": `collection`, `request`, `try`, `env` and `import` subcommands [S26]
- GraphQL and gRPC are not supported ("soon"). Insomnia import is on the TODO list for v1.0.0. **verified** [S20]

**Weaknesses**
- Missing GraphQL, gRPC and OAuth (see above).
- OpenAPI import is self-described as AI-generated and buggy. **verified** [S20]
- No assertions or test runner: none were found in the README feature table. **verified** (absence in README)
- The issue list could not be read (fetch cap).

**Stars and releases**
- Stars: 3.8k (GitHub page, cached copy 2026-11-26) **reported** [S25]; 3,762 per relatedrepos.com **reported** [S14].
- Latest tag **v0.24.0**, tag commit dated 2026-10-11. **verified** [S27]
- A cached releases page (2026-09-30) showed v0.23.1 (2026-09-03) as Latest: one auth-field fix. v0.23.0 added JWT and Digest auth, a global config file, and the reworked text input. **reported** [S28] The v0.24.0 release notes were not read.

**Schema / concurrency / timing**
- No schema validation found.
- "Asynchronous requests" is listed in the README; there is no load testing. **verified** [S20]
- Response duration is shown. No DNS, TCP or TLS breakdown was found. **verified** (README "Duration") / **not found** (breakdown)

---

## 3. Hurl (Orange-OpenSource/hurl), CLI

**What / who / licence / price**
- Command-line runner for HTTP requests written in a plain-text `.hurl` format, built by Orange (Orange-OpenSource org). Licence: Apache 2.0. Free. **verified** [S30, S31]
- Tagline: "Hurl is a command line tool that runs HTTP requests defined in a simple plain text format." **verified** [S30]

**Stack**
- Rust on top of libcurl (the FAQ explains what Hurl adds on top of libcurl). XPath uses libxml2. **verified** [S32, S33]

**Storage model**
- `.hurl` text files (UTF-8, one or more entries per file), designed to live in git and to serve as documentation. **verified** [S34]
- Example from the docs [S34]:
  ```hurl
  GET https://www.sample.net
  x-app: MY_APP
  HTTP 302
  [Asserts]
  header "Location" contains "login"
  ```
- Variables are passed with `--variable`, `--variables-file`, or `HURL_VARIABLE_*` env vars (8.0 dropped the old `HURL_foo` form). Secrets use `--secret` and `--secrets-file`. **verified** [S35, S36]

**Query types (assert and capture), per hurl.dev and the repo docs**
- status, version, header, cookie, body, bytes, rawbytes, xpath, jsonpath, regex, sha256, md5, url, redirects, ip, variable, duration, certificate. That is 18 in total. **verified** [S37, S38]
- Predicates (**verified** [S38]):
  - `== != > >= < <=`
  - startsWith, endsWith, contains, matches (regex)
  - exists
  - isBoolean, isEmpty, isFloat, isInteger, isIpv4, isIpv6, isIsoDate, isList, isNumber, isObject, isString, isUuid
  - date comparisons (7.0.0)
- There are also many filters (examples: jsonpath, xpath, regex, replaceRegex, nth, first, last, toDate, base64, urlQueryParam, utf8Decode). **verified** [S36]
- JSONPath follows RFC 9535 since 8.0.0. 8.1.0 adds `--no-jsonpath-coercion`. **verified** [S36]

**JSON Schema validation: none.**
- There is no schema predicate on the asserts page. **verified** [S37]
- Issue #543, "Add support for JSON Schema validation assert?", has maintainers open to it: names floated are `matchesJsonSchema` and `jsonSchema`. One commenter proposed a generic `command` assert instead. The open/closed state could not be read (cached 2026-09-27). **reported** [S39]
- A discussion mirror notes JSON schema (#543) as "not implemented". **reported** [S40]

**Concurrency (precise)**
- `--parallel` / `--jobs` were added as *experimental* in **4.3.0 (2024-04-23)**. In **5.0.0 (2024-08-29)**, parallel became the default in `--test` mode ("Run tests in parallel", #2753), and the JSON report was added. **verified** [S36]
- What runs in parallel is **files, not requests**:
  - "Each Hurl file is executed in its own worker thread, without sharing anything with the other workers."
  - "requests within a file are run sequentially".
  - `--jobs` defaults to roughly the CPU count; `--jobs 1` disables parallelism. **verified** [S35, S41]
- `--repeat N` repeats the input file sequence. Combined with `--test`, it is the documented stress or performance pattern. The docs warn that this can exhaust ephemeral ports. **verified** [S41]
- **No cross-file assertion exists.** Workers share nothing, so Hurl cannot assert a race outcome such as "exactly one of N concurrent requests got 201". **verified** (isolation) / **guess** (the consequence); no such feature was found.
- Open issues touch on this: "Share data across files" #4574 (7 comments), "Add support for loops" #5034, "Waiting for Conditions/Predicate to be true" #5365. **reported** [S42]

**Timing breakdown**
- libcurl timings per response: `time_namelookup`, `time_connect`, `time_appconnect`, `time_starttransfer`, `time_total`, plus pre_transfer and begin/end timestamps, all in microseconds. **verified** [S43]
- These timings appear in four places:
  - `--very-verbose` output, under a "Timings:" block (namelookup, connect, app_connect, pre_transfer, start_transfer, total) [S44]
  - `--json` structured output
  - the `--report-json` report (fields such as `name_lookup`, `connect`, `app_connect`, `pre_transfer`, `start_transfer`, `total`) [S41]
  - the `--report-html` report, which has a timeline view (7.0.0 linked it from status labels) [S36]
- Other report formats: `--report-junit`, `--report-tap`. **verified** [S35]
- A `duration` assert exists. **verified** [S38]
- `--verbosity brief|verbose|debug` was added in 8.0.0; `--very-verbose` is an alias for debug. **verified** [S35, S36]

**Other features**
- Curl import: `hurlfmt --in curl`. hurlfmt can output hurl, json or html. **verified** [S45]
- Curl export: `hurl --curl FILE` (6.0.0). **verified** [S36]
- No OpenAPI or Postman import was found in the hurlfmt docs. **verified** (absence)
- No GUI: the FAQ's "Why shouldn't I use Hurl?" answers "If you need a GUI". **verified** [S32]
- Templating is limited to variables ("Currently, the templating is very simple, only accessing variables"). **verified** [S32]

**Weaknesses (reported, from the open issues list, cached 2026-11-16)** [S42]
- 200 open issues.
- "Add Hurl to official Debian repository" (#366, 30 comments).
- "Deb package 8.1.0 does not install on Ubuntu 26.04 LTS" (#5426).
- Loops, library mode, and data sharing across files are all open requests.

**Stars and releases**
- Stars: 19.3k (GitHub page, cached copy 2026-10-30) **reported** [S31]; 19,453 per relatedrepos.com **reported** [S14].
- Latest release **8.1.0, 2026-10-27**: changelog heading and tag commit; marked Latest on the releases page. **verified** [S36, S27]
- Master's Cargo.toml already says 9.0.0, which is unreleased. **verified** [S46]
- Note: the repo `docs/` folder is master and may describe unreleased options. Released-feature claims above are anchored to CHANGELOG versions.

**2025–2026 changes**
- 6.0.0 (2024-12-03):
  - `--curl` export
  - newUuid and newDate
  - short section names `[Query]`, `[Form]`, `[Multipart]`
  - `--limit-rate`
- 6.1.0 (2025-03-12):
  - IP query and isIpv4/isIpv6
  - HTTP version query
  - base64 filters
  - per-request `--header`
- 7.0.0 (2025-07-28):
  - redirects query
  - date predicates
  - `--ntlm`, `--negotiate`, pinnedpubkey
  - replaceRegex (breaking change)
  - isUuid
- 7.1.0 (2025-11-18):
  - pretty-print
  - `--secrets-file`
  - isList, isObject
- 8.0.0 (2026-04-24):
  - RFC 9535 JSONPath
  - `--verbosity`
  - TLS certificate SAN asserts
  - `rawbytes`
  - `--interactive` removed
  - `HURL_VARIABLE_` rename
  - `--ignore-asserts` renamed to `--no-assert`
- 8.1.0 (2026-10-27):
  - Hurl config file
  - `--tls-min`, `--tls-max`
  - `--http2-prior-knowledge`
  - `--fail-with-body`
  - `--no-header`
  - security fixes, including a CVE-2026-63481 fix for cookie stripping on cross-host redirect, and credential leaks via `--header` on redirect
- All **verified** [S36]

---

## 4. Step CI (stepci/stepci), CLI

**What / who / licence / price**
- "Step CI is an open-source API Quality Assurance framework". Author: Mish Ushakov (package.json). **verified** [S50, S51]
- Licence: Mozilla Public License 2.0. **verified** [S52]
- Price: the open-source CLI is free; a "Support Plan" is announced in the README. A third-party page lists the support plan as custom / contact sales. **verified** (README note) / **reported** (pricing) [S50, S53]

**Stack**
- Node.js / TypeScript CLI (npm `stepci` 2.8.2) that wraps the `@stepci/runner` library and `@stepci/plugin-openapi`. Installs via npm or Homebrew. **verified** [S51, S50]

**Storage model**
- Workflow files in YAML (or JSON or JS), `version: "1.1"`, designed for CI. A GitHub Action is provided (`action.yml`). **verified** [S50]
- Example from the README [S50]:
  ```yaml
  version: "1.1"
  name: Status Check
  env:
    host: example.com
  tests:
    example:
      steps:
        - name: GET request
          http:
            url: https://${{env.host}}
            method: GET
            check:
              status: /^20/
  ```

**Checks available on http steps** (workflow syntax reference) [S54] **verified**
- status, statusText, redirected, redirects, headers, body, json, **schema**, jsonpath, xpath, selectors (HTML), cookies, captures, sha256, md5, size, requestSize, bodySize, performance, ssl, co2.

**Schema / contract checks (precise)** **verified** [S55, S54, S56]
- `check.schema` means "Check response against JSON Schema". It validates the **response body** against an inline JSON Schema.
- The schema can also be a `$ref` into an OpenAPI document, e.g. `$ref: "openapi.yml#/components/schemas/Post"`. Docs page: "Contract Testing" (docs.stepci.com/guides/contract-testing.html).
- Workflows also have a `components.schemas` section, labelled "OpenAPI schemas", for reusable schemas.
- The runner takes an Ajv instance as `schemaValidator` (plugin API boilerplate), so validation is Ajv-based. **verified** [S57]
- What is *not* checked:
  - Request conformance to the spec is not mentioned anywhere: only response checks are documented. **verified** (absence)
  - A live document set ("Importing from OpenAPI") is generation, not continuous validation.
- **Generating tests from OpenAPI**: `stepci generate [spec] [path]`, documented in "Importing from OpenAPI" (docs/import/openapi.md) and the CLI reference. [S58, S59]
  - Requires OpenAPI 3.0 or newer. The docs warn you to prepare the spec first ("Add request and response examples, default values and specify required params").
  - Options (all default true): generatePathParams, generateOptionalParams, generateRequestBody, useExampleValues, useDefaultValues, **checkStatus**, **checkExamples**, **checkSchema**. `contentType` defaults to application/json.
  - So the generated workflow asserts the status code, the example bodies, and the response JSON schema per operation.
- Open bugs touch this area: "schema.json disallows $ref" #256 (2025-11-07) and "YAML schema is not being checked" #253 (2025-09-18). Note that #253 and #256 may concern Step CI's own workflow schema rather than response schemas; that is a **guess** from the titles. **reported** [S60]

**Concurrency / load (precise)** **verified** [S61, S54]
- Tests in a workflow run concurrently. `config.concurrency` ("default amount is ∞") and a `--concurrency` CLI flag control this. Steps within a test run sequentially and share context.
- Load testing is "currently in preview", with every key badged "Unstable".
  - Config: `config.loadTest.phases[]` with `duration` and `arrivalRate` (requests per second). Run with `stepci run --loadtest`.
  - Checks are **aggregate response-time stats only**: avg, min, max, med, p95, p99. The output also reports rps, iterations, and step and test pass/fail counts.
- There is no assertion over how many concurrent requests succeeded, so it cannot assert "exactly one of N wins". **verified** (checks list) / **guess** (consequence)

**Timing**
- `check.performance` keys: wait, dns, tcp, tls, request, firstByte, download, total (milliseconds). So DNS, connect, TLS and TTFB *can be asserted*. **verified** [S54]

**Other**
- Import: OpenAPI (generate). The README points Postman and Insomnia migrants to issues #29 and #30. **verified** [S50]
- Also tests GraphQL, gRPC, tRPC, SOAP and SSE, plus fuzz, coverage and CO2 guides. **verified** [S62]
- **Telemetry is on by default**: anonymous usage data (unique user ID, OS, Node and CLI versions, command, environment). Disable it with `STEPCI_DISABLE_ANALYTICS`. **verified** [S63] Open bug #239: "Tests don't pass because of analytics". **reported** [S60]

**Weaknesses / maintenance**
- Last commit on the default branch: **2024-08-03**. Latest tag **2.8.2 on 2024-06-10**. No release in about 2.5 years. **verified** [S64, S27]
- 63 open issues, including 2025–2026 reports with no visible fix:
  - #259 (2026-03-14) "Matcher crashes on undefined jsonpath result, poisoning all jsonpath checks"
  - #249 "`stepci/stepci@main` does not work"
  - #260 Docker image not reproducible
  - **reported** [S60] (cached 2026-11-16)
- Load testing is preview/unstable. **verified** [S61]

**Stars**
- 1.9k (GitHub page, cached copy 2026-10-17). **reported** [S65]

---

## 5. Slumber (LucasPickering/slumber), TUI

**What / who / licence / price**
- "Slumber is a TUI (terminal user interface) HTTP client", by Lucas Pickering. MIT licence ("Copyright 2023 Lucas Pickering"). **verified** [S70, S71]
- Free, with GitHub Sponsors. The README pledges it "will remain free to use forever" and "will never be enshittified". **verified** [S70]

**Stack**
- Rust (edition 2024, toolchain pinned to Rust 1.100 per 5.4.5): ratatui 0.30 alpha and reqwest 0.13 with rustls. A Python package (`slumber-python`, PyO3) is also offered. **verified** [S72, S73]

**Storage model**
- A single YAML collection file (`slumber.yml`) of "recipes" plus "profiles" for environments. Templates use `{{...}}` with Jinja-like functions (4.0 replaced "chains"). `$ref` composition is supported. Data is "stored locally and can be checked into version control". **verified** [S70, S73, S74]
- Example from the README [S70]:
  ```yaml
  requests:
    get:
      method: GET
      url: https://shoal.lucaspickering.me/fish
  ```
- Request history lives in a local database (SQLite is a **guess**; the docs page is named "Database & Persistence"). [S74]
- Slumber publishes JSON Schemas for its **own** config and collection files, for IDE completion. This is not response validation. **verified** [S75]

**Features**
- Usable as a TUI, a CLI, or a Python package. **verified** [S70]
- Import: Insomnia, OpenAPI v3.0 and v3.1, VS Code `.rest`, JetBrains `.http`. The docs say importers are "approximate". **verified** [S76]
- Code generation: `slumber generate curl` (curl only). **verified** [S76]
- Response filtering runs **arbitrary shell commands**: the response body is piped to `jq`, `grep` and so on, and the default query command is configurable per MIME type. The README still says "JSONPath selectors". **verified** [S70, S77]
- 5.4.0 added response decompression. 5.3.0 added resizable panes. **verified** [S73]

**Schema / concurrency / timing**
- No response schema validation, no assertions, no load mode, and no DNS/TCP/TLS breakdown were found in the docs. **verified** (absence in the docs tree) [S74]

**Stars and releases**
- Stars: about 1,241 per relatedrepos.com (shown with "Dec 13, 2026"). **reported** [S78]
- Latest **v5.4.5, 2026-12-13**: changelog and tag commit; it moves background syntax highlighting off the main thread. **verified** [S73, S27]
- 2025–2026 releases **verified** [S73]:
  - 4.0.0 (2025-09-12): big format change, chains replaced by template functions
  - 5.0.0 (2026-02-14): TUI redesign with a collapsible sidebar, CLI reorganised
  - 5.4.3: security update, rustls-webpki certificate distrust

---

## 6. The ".http file" convention: JetBrains HTTP Client, VS Code REST Client, httpyac, kulala.nvim

**The format (shared core)**
- Plain-text `.http` / `.rest` files. Requests are separated by `###`. Each request is a request line (method, URL, optional HTTP version), then headers, a blank line, and the body. `{{var}}` placeholders. **verified** [S80, S81]
- JetBrains environments: `http-client.env.json` plus `http-client.private.env.json` for secrets. **verified** [S80]
- JetBrains scripting: response handler `> {% ... %}` and pre-request `< {% ... %}` in JavaScript, with `client.test()`, `client.assert()` and `client.global`. **verified** [S80]
- VS Code REST Client variables: `@name = value` file variables, `# @name` request variables, `# @prompt`, and environments in `settings.json` under `rest-client.environmentVariables` with `$shared`. **reported** (Marketplace page) [S81]
- The format is designed to live in git next to the code. **guess** (strongly implied, not quoted)
- Tiny example (common subset):
  ```http
  @host = https://example.org
  ### get user
  GET {{host}}/users/1
  Accept: application/json
  ```
- Dialects diverge: JetBrains JS handlers vs REST Client `@name` variables vs httpyac `??` asserts vs kulala `# @jq` directives. **guess** (synthesis of the sections below)

**JetBrains HTTP Client**
- Built into JetBrains IDEs. The doc page is the IntelliJ IDEA 2026.3 help. **verified** [S80]
- Which editions include it was not stated on that page. **not found**
- CLI: `ijhttp` (ZIP needs JDK 25+, also Docker and Homebrew). Writes JUnit XML reports with `--report`. "does not require you to have the Ultimate license". No SSL client-certificate or OAuth2 support in the CLI. No parallel or timing options. **reported** (cached 2026-12-16) [S82]

**VS Code REST Client (Huachao/vscode-restclient, Marketplace `humao.rest-client`)**
- MIT licence. **verified** [S83]
- Last release **0.25.1, 2022-07-06** (changelog). The newest git tag is v0.25.0 (2022-06-21). HEAD package.json says 0.26.0, but that is unreleased; the last commit was 2026-01-30. **verified** [S83, S84]
- Effectively unmaintained for releases. **guess**
- 7.8M installs, 5-star rating from 388 reviews. **reported** [S81]
- About 6.1k stars (cached 2026-12-12). **reported** [S85]
- Timing: hovering the status bar shows Socket, DNS, TCP, First Byte and Download. **reported** [S81]
- Code generation: many languages. **reported** [S81]
- Test assertions: none mentioned. **reported** [S81]

**httpyac (AnWeber/httpyac)**
- CLI (and VS Code extension) for `.http` / `.rest` files covering HTTP, GraphQL, gRPC, WebSocket, MQTT and AMQP (plugin directories), plus EventSource. MIT, TypeScript on Node (`got` HTTP client). **verified** [S86, S87]
- Assertion plugin: `?? status`, `?? header`, `?? duration`, and JS-based asserts. JetBrains-compatible JS is supported (an "intellij" plugin directory). **verified** [S87]
- Timings model: wait, dns, tcp, tls, request, firstByte, download, total. The CLI has `--output timings`. Concurrency options: `--parallel <count>`, `--repeat <count>`, `--repeat-mode sequential|parallel`. **verified** [S88]
- No JSON-schema validation code found (no ajv or jsonschema in src or package.json). **verified** (absence)
- Latest release **6.16.7, 2025-03-30**. The repo has commits up to 2026-03-04 but no newer tag. **verified** [S89, S27]
- About 888 stars (cached 2026-11-04). **reported** [S90]

**kulala.nvim (mistweaverco/kulala.nvim; README now points at `dont-be-evil-company/kulala.nvim`)**
- Neovim client for the JetBrains `.http` spec, "with full scripting support". Plugin licence MIT ("Copyright (c) 2026+ The Don't Be Evil Company"). **verified** [S91, S92]
- **Surprise:** the README says "Kulala-Core went private and closed-source, All Kulala tools require a license token to run". Since 6.0.0, request execution moved to the `kulala-core` binary, which is auto-downloaded from core.kulala.app and needs a `KULALA_CORE_LICENSE_TOKEN`. kulala-core embeds curl, jq and Node. The Kulala CLI and kulala-fmt were removed from the plugin repo. Token requests go through a GitHub issue template. **verified** [S91, S93]
  - Price of a token: **not found**.
  - Requires Neovim 0.12+ and tree-sitter-cli, and limited architectures (x86_64 and arm64 on macOS/Linux, x86_64 only on Windows). **verified** [S91]
- Features: HTTP, gRPC, GraphQL, WebSocket, streaming, OpenAPI explorer; JetBrains-compatible JS pre/post scripts; `client.test` and `assert.*` helpers with reporting; `# @jq` filter directive and an `F` toggle in the response buffer; copy as curl and paste from curl. **verified** [S91, S94, S95]
- No response JSON-schema validation found. **verified** (absence)
- No DNS/TLS timing breakdown found. **not found**
- Latest tag **v8.2.0, 2026-12-17** (tag commit). CHANGELOG.md stops at 6.29.0 (2026-09-25). **verified** [S27, S96]
- Stars on the mistweaverco page: 37, 9 forks (cached 2026-10-23). That looks anomalous for this project; the repo may have moved or been recreated. **reported**, treat with caution [S97]

---

## Cross-cutting answers

**Response schema / contract validation**
- Step CI is the only tool in group C with documented JSON Schema validation of responses (`check.schema`, including `$ref` into OpenAPI) and OpenAPI-driven test generation with `checkSchema`.
- Hurl: none (issue #543).
- Posting, ATAC, Slumber: none.
- httpyac and kulala: none built in. They could do it via JS scripts. **guess**

**Race / "exactly one of N wins" assertions**
- No tool asserts this.
  - Hurl parallelises whole files in isolated workers.
  - Step CI load tests assert latency percentiles only.
  - httpyac `--parallel` sends requests concurrently, but no aggregate assertion was found.
- **verified** (feature lists) / **guess** (none exists; absence of evidence)

**DNS / connect / TLS / TTFB breakdown**

| Tool | DNS | Connect | TLS | TTFB / start transfer | Notes |
|------|-----|---------|-----|-----------------------|-------|
| Hurl | yes | yes | yes | yes | Plus total; can assert `duration` only |
| Step CI | yes | yes (tcp) | yes | yes (firstByte) | Asserts all of these |
| httpyac | yes | yes (tcp) | yes | yes (firstByte) | Timings output |
| VS Code REST Client | yes | yes (TCP) | no | yes (First Byte) | Hover in UI; also Socket |
| Posting 3 | **no** | yes | yes | ≈receive headers | Trace view |
| ATAC, Slumber | — | — | — | — | Not found |

**Command palette**
- Posting: yes, `ctrl+p`. **verified** [S10]
- Slumber: an "export palette" for shell commands. **verified** [S77]

**Import**

| Tool | Imports from |
|------|--------------|
| Posting | OpenAPI, Postman, Bruno, curl |
| ATAC | Postman, curl, OpenAPI (buggy) |
| Slumber | Insomnia, OpenAPI 3.0/3.1, .rest, .http |
| Hurl | curl only |
| Step CI | OpenAPI |

---

## Sources (accessed 2026-12-17 unless a cached date is noted)

- S1 posting README.md (clone 0ce7d88) https://github.com/darrenburns/posting/blob/main/README.md
- S2 posting pyproject.toml https://github.com/darrenburns/posting/blob/main/pyproject.toml
- S3 posting LICENSE, NOTICE https://github.com/darrenburns/posting/blob/main/LICENSE
- S4 posting docs/CHANGELOG.md https://github.com/darrenburns/posting/blob/main/docs/CHANGELOG.md
- S5 posting go.mod https://github.com/darrenburns/posting/blob/main/go.mod
- S6 posting docs/guide/collections.md (https://posting.sh/guide/)
- S7 posting docs/guide/requests.md, section "The request file format"
- S8 posting docs/guide/environments.md, section "Layered environments"
- S9 posting docs/guide/migrating.md
- S10 posting docs/guide/command_palette.md
- S11 posting docs/guide/running.md
- S12 posting docs/guide/scripting.md
- S13 https://github.com/darrenburns/posting/releases (WebFetch cached 2026-11-27)
- S14 https://relatedrepos.com/gh/darrenburns/posting
- S15 `git ls-remote --tags` and tag commit dates, github.com/darrenburns/posting
- S16 posting docs/guide/importing.md
- S17 posting docs/guide/responses.md, section "Trace"
- S20 ATAC README.md (clone f976ee5) https://github.com/Julien-cpsn/ATAC
- S21 ATAC LICENSE
- S22 ATAC Cargo.toml
- S23 ATAC src/app/startup/startup.rs, src/cli/commands/env.rs
- S24 ATAC example_resources/collections/yaml_collection.yaml
- S25 https://github.com/Julien-cpsn/ATAC (WebFetch cached 2026-11-26)
- S26 ATAC src/cli/args.rs
- S27 `git ls-remote --tags` plus `git fetch --depth 1 origin tag <t>` commit dates for each repo, run 2026-12-17
- S28 https://github.com/Julien-cpsn/ATAC/releases (WebFetch cached 2026-09-30)
- S30 hurl README.md (clone a3d17e2) https://github.com/Orange-OpenSource/hurl
- S31 https://github.com/Orange-OpenSource/hurl (WebFetch cached 2026-10-30); LICENSE
- S32 hurl docs/frequently-asked-questions.md (https://hurl.dev/docs/frequently-asked-questions.html)
- S33 hurl CHANGELOG (libxml2 mention, 7.0.0)
- S34 hurl docs/hurl-file.md (https://hurl.dev/docs/hurl-file.html)
- S35 hurl docs/manual.md (https://hurl.dev/docs/manual.html)
- S36 hurl CHANGELOG.md https://github.com/Orange-OpenSource/hurl/blob/master/CHANGELOG.md
- S37 https://hurl.dev/docs/asserting-response.html (WebFetch)
- S38 hurl docs/asserting-response.md
- S39 https://github.com/Orange-OpenSource/hurl/issues/543 (WebFetch cached 2026-09-27)
- S40 https://git.tdem.in/Orange-OpenSource/hurl/discussions/2260 (mirror)
- S41 hurl docs/running-tests.md (https://hurl.dev/docs/running-tests.html)
- S42 https://github.com/Orange-OpenSource/hurl/issues (WebFetch cached 2026-11-16)
- S43 hurl docs/response.md, section "Timings" (https://hurl.dev/docs/response.html)
- S44 hurl docs/tutorial/debug-tips.md
- S45 hurl docs/manual/hurlfmt.md
- S46 hurl packages/hurl/Cargo.toml
- S50 stepci README.md (clone e9af898) https://github.com/stepci/stepci
- S51 stepci package.json
- S52 stepci LICENSE
- S53 https://toolradar.com/tools/step-ci/pricing (third party)
- S54 stepci docs/reference/workflow-syntax.md (https://docs.stepci.com/reference/workflow-syntax.html)
- S55 stepci docs/guides/contract-testing.md; https://docs.stepci.com/guides/contract-testing.html (WebFetch)
- S56 stepci workflow-syntax `components.schemas`
- S57 stepci docs/guides/plugins.md
- S58 stepci docs/import/openapi.md
- S59 stepci docs/reference/cli.md, section `generate`
- S60 https://github.com/stepci/stepci/issues (WebFetch cached 2026-11-16)
- S61 stepci docs/guides/load-testing.md
- S62 stepci docs/guides/ (file list)
- S63 stepci docs/legal/privacy.md
- S64 stepci clone HEAD commit date
- S65 https://github.com/stepci/stepci (WebFetch cached 2026-10-17)
- S70 slumber README.md (clone 4a847a8) https://github.com/LucasPickering/slumber
- S71 slumber LICENSE
- S72 slumber Cargo.toml and crates/*/Cargo.toml
- S73 slumber CHANGELOG.md
- S74 slumber docs/src/SUMMARY.md (https://slumber.lucaspickering.me/)
- S75 slumber docs/src/user_guide/json_schema.md
- S76 slumber docs/src/user_guide/cli/subcommands.md
- S77 slumber docs/src/user_guide/tui/filter_query.md
- S78 https://relatedrepos.com/gh/LucasPickering/slumber
- S80 https://www.jetbrains.com/help/idea/http-client-in-product-code-editor.html (WebFetch cached 2026-12-17)
- S81 https://marketplace.visualstudio.com/items?itemName=humao.rest-client (WebFetch)
- S82 https://www.jetbrains.com/help/idea/2026.3/http-client-cli.html (WebFetch cached 2026-12-16)
- S83 vscode-restclient CHANGELOG.md, LICENSE, package.json (HEAD 0773d56)
- S84 vscode-restclient tag v0.25.0 commit date
- S85 https://github.com/Huachao/vscode-restclient (WebFetch cached 2026-12-12)
- S86 httpyac README.md (clone 89a439d) https://github.com/AnWeber/httpyac
- S87 httpyac src/plugins/ (assert, intellij, mqtt, amqp …)
- S88 httpyac src/models/httpTimings.ts, src/cli/send/send.ts
- S89 httpyac CHANGELOG.md
- S90 https://github.com/AnWeber/httpyac (WebFetch cached 2026-11-04)
- S91 kulala.nvim README.md (clone 0ed96c8) https://github.com/mistweaverco/kulala.nvim
- S92 kulala.nvim LICENSE
- S93 kulala.nvim doc/kulala.NEWS.txt
- S94 kulala.nvim doc/kulala.testing-and-reporting.txt
- S95 kulala.nvim doc/kulala.filter-response.txt
- S96 kulala.nvim CHANGELOG.md
- S97 https://github.com/mistweaverco/kulala.nvim (WebFetch cached 2026-10-23)
