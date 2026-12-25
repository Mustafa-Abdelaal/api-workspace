# Coming from Postman — User Guide

This is the word map: each Postman word on the left, what Postboy calls it, and where the two differ. Import your collection and it becomes a project; each saved request is an endpoint; the Collection Runner is Workflows; test scripts become Checks and Extractions rules. Every Postboy word below is covered in detail in the rest of this handbook. The same map also opens inside the app: account menu (your avatar, top right) → **Coming from Postman**, or **Coming from Postman** in Search everywhere (`Shift` twice), a dialog with the same 12 rows, each difference on an info icon's tooltip.

Postboy has no script engine — nothing runs the way `pm.test` or a pre-request script does. A response's value is saved with Extractions (on an endpoint) and Extract rules (on a Workflow step); assertions live in a step's Checks.

| In Postman | In Postboy | What differs |
|---|---|---|
| Collection | Project | A collection becomes one Project: import a Postman collection and it lands as a project, export a project and it goes back out as a Postman collection. Folders, endpoints and their variables come with it. |
| Request | Endpoint | A saved request is an Endpoint — method, path, headers, body and auth, kept in the project's sidebar. Sending it is still "Send." |
| Folder | Folder | Folders work the same: drag endpoints into them and nest folders up to 20 levels deep. Postboy folders don't carry auth or variables of their own; on import a folder's auth is copied onto each request inside it, and each endpoint keeps its own auth after that. |
| Environment | Environment | One Base URL per project, never per environment; `baseUrl` is reserved for it. For a host per stage, put `{{apiHost}}` in the Base URL and set it in each environment — see [Project Settings](project-management.md) for the rest. |
| Collection variables | Project variables | Project variables live at the top of the Variables panel's Project tab — one value per key shared by every environment. An environment can set its own value for a key ("Custom here") or leave it empty to use the project default. An import adds a collection's variables to every environment (listed on the Project tab), not to this list. |
| Globals | Global variables | Personal to your account: only you see them, they follow you between web and desktop, and they apply in every project. |
| A variable's "current value" | Your own overrides | A personal value for a shared variable, for one environment or all of them — yours only, and it wins over the shared value wherever the variable is resolved. Add it from a variable row's "Use my own value" or from the Global tab of the Variables panel. |
| Dynamic variables (`{{$guid}}` and others) | Built-in values | Only `{{$guid}}`, `{{$timestamp}}`, `{{$randomInt}}` and `{{$randomEmail}}`; other Postman dynamic names stay unresolved. |
| Request timeout | **Settings** tab, **Wait up to** | Per request, 1–300 seconds. |
| Examples | Examples | A saved request/response pair you can open, edit and resend. Response headers and a text body are saved with it, and credentials are masked so teammates can't read them. |
| Collection Runner | Workflows | A Workflow is a saved sequence of steps, each bound to an endpoint or a custom URL. Threads per step fire the same request many times at once, to race a request and catch bugs that only show up under concurrency. |
| Test scripts (`pm.test`) | Checks | Assertions live in a step's Checks tab — "each thread must" and "whole batch must" rules checked against responses. Nothing runs like a script; nothing you write there is executed. |
| `pm.environment.set(...)` from a response | **Extractions** on the endpoint (and **Extract** on a Workflow step) | A rule pulls a value out of the response by JSON path into a variable. On import, a line like `pm.environment.set('accessToken', …)` becomes a saved Extractions rule on that endpoint, saved to the active environment (`pm.globals` to your Globals). Nothing in the script runs. For "log in once, everything else uses the token," set up Login Token Automation on the project's Auth tab instead. |
| Pre-request scripts | None | There are no pre-request scripts: Postboy has no script engine. Use Extractions (on an endpoint) and Extract rules (on a Workflow step) instead. |
| History | History | Every send against a saved endpoint is logged for the whole team (the most recent 50 per endpoint). Requests from the Scratchpad go to your own private local log instead. |
| Import / Export | Import / Export | Import a Postman collection (v2.0 and v2.1 exports both work) or an OpenAPI file with a preview and a "What changes" report first. If an import fails, the error names the request and the field. Export a project as a Postman collection plus one environment file per environment. |

## New in Postboy

Two things Postboy has that Postman doesn't, under their Postboy names:

- **Contract** — an Endpoint's request shape is its Request DTO and its response shape is a Response Resource; Postboy checks every live response against the contract and reports drift field by field. See [Endpoints & Request Builder](endpoints.md).
- **Workflow concurrency** — any Workflow step can fire the same request from many simultaneous threads, with per-thread and whole-batch assertions, to catch race conditions that only appear under concurrency. See [Workflows — User Guide](scenario-suite.md).

Next: [Project Settings](project-management.md) covers all the variable scopes — session, your overrides, the active environment, project and Global — and [Workflows — User Guide](scenario-suite.md) walks through building and running a Workflow, step by step.
