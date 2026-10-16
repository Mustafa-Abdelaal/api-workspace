# Frontend — Tooling Quirks & Test Gotchas

Loaded automatically when working under `frontend/`. Each bullet is a real bug or wasted debugging session from this codebase — read before writing frontend code or tests. Add a new one here (not in the root `CLAUDE.md`) as **rule + fix + file pointer in 2–4 lines** — the story of how it was found belongs in the commit message, not here. Recurring defect classes also get a rule ID in `docs/rules/review-checklist.md`; once a bullet is fully covered by a checklist ID, shorten it to a pointer.

Verification: `scripts/verify.sh` from the repo root runs ESLint, `tsc -b` and the vitest tests related to your changes; `--full` runs the whole suite (~5 min).

## Base UI primitives

- **Checkbox `id` lands on the hidden native input** (`components/ui/checkbox.tsx`), not the visible `role="checkbox"` span, so `<Label htmlFor={id}>` associates with the wrong element. Use `aria-labelledby` on the `Checkbox` plus an explicit `onClick` on the `Label`.
- **Hidden native inputs (Select/Checkbox) are made `inert`** via `inputRef` + `suppressHiddenNativeInput()` (`lib/suppressHiddenNativeInput.ts`); `aria-hidden` alone isn't enough because Base UI focuses them programmatically. Don't wrap the primitive in a `<div>` to fix it — `checkbox.tsx`'s `peer` class needs the checkbox to stay a direct sibling of its `Label` (`peer-disabled:` silently stops working). Version bumps (1.6/1.7) don't fix it. Regression-test with `element.inert === true`, not `getByRole` (real Playwright already excludes the input; the MCP `browser_snapshot` shows it regardless). See `e2e/release-gate/select-checkbox-a11y.spec.ts`.
- **`Popover.Popup` steals initial focus** from any child's `ref.focus()` in an effect. Pass the ref as `initialFocus` (`PopoverContent` in `components/ui/popover.tsx` forwards it) — check for the same prop on `Dialog`/`Select` before writing a manual focus effect.
- **`autoFocus` inside a `DialogContent` breaks focus return**: it focuses the field before Base UI records the opener, so closing the dialog focuses a *previous* dialog's opener. Pass a ref as `initialFocus` instead (`DialogContent` forwards it; see `SaveAsExampleModal.tsx`) — review rule A11Y-05, regression test in `components/ui/dialog.test.tsx`.

## Testing (RTL / MSW / vitest)

- **Fan-out MSW handlers** (N concurrent requests to one route): a single closure-captured `let resolve` is overwritten per call, so only the last promise settles and `Promise.all` hangs. Push resolvers into an array and resolve all.
- **MSW string routes can't contain `{`/`}`** (`path-to-regexp` treats them as groups). For URLs with an unresolved `{{var}}`, use a `RegExp` handler.
- **Tests default `window.electronAPI` to a stub** (`test/setup.ts`), so `dispatch()` takes `dispatchDirect`, never `POST /proxy/dispatch`. Symptom: MSW warns `intercepted a request without a matching request handler` for the real target URL, then a generic network error. Mock the target URL itself; `delete window.electronAPI` only when testing the proxy branch (as `requestDispatcher.test.ts` does).
- **`DndContext` adds an always-present `role="status"`** (`DndLiveRegion`), breaking existing `getByRole('status')` queries in that tree. Use `getAllByRole('status').find((el) => el.textContent)`.
- **Form/Raw toggles all use `role="tab"` "Form"/"Raw"** — with two toggles mounted, scope by the tablist: `within(getByRole('tablist', { name: 'Body input mode' })).getByRole('tab', { name: 'Raw' })`.
- **`VariableInput` `chips` mode** (`features/request/components/VariableInput.tsx`) hides the real `<input>` at `opacity-0` while unfocused; `getByText('{{var}}')` only works with chips on and the input blurred. `getByRole('textbox')`/`getByDisplayValue` always work.
- **`useUIStore` (`lib/store.ts`) persists across tests within a file.** Any Zustand field a component reads to seed its *initial* render needs `resetUIStore()` in every describe block's `beforeEach` in files that exercise it.
- **Text split by `<mark>` highlighting** (e.g. `JsonTreeNode` search) fails plain `getByText('key:')`. Use a function matcher: `getByText((_, el) => el?.textContent === 'key:')`.
- **jsdom has no CSS, so `focus()` on a `display:none` control passes in tests and silently no-ops in the browser** — e.g. a row action inside `hidden group-focus-within:flex` (`ProjectNavItem.tsx`). Point focus-return at an always-visible control, and confirm focus changes in the live app (review rule A11Y-09).
- **`// eslint-disable-next-line` only covers the next line** — a wrapped multi-line rationale between the directive and the target disables the wrong line. Keep the directive on one line directly above the target, or use an `eslint-disable`/`eslint-enable` block.

## Async state & environments

- **Seed-once effects must gate on the last query in a dependent chain.** `BodyEditor.tsx` waits for both the DTO query and the chained `useFieldListForDTO` to settle (`isSuccess || isError` on each) before seeding.
- **`useGoverningEnvironment(projectId)` (`hooks/useGoverningEnvironment.ts`) is `null` until `useEnvironmentList` settles**, so anything keyed off it (e.g. `useUpsertEnvironmentVariable(governingEnvironmentId)`) no-ops on the first render. In tests, `await waitFor(() => expect(queryClient.getQueryData(environmentListQueryKey(projectId))).toBeDefined())` before firing the action.
- **Setting `activeEnvironmentId` without adding that environment to the mocked `GET /projects/:id/environments`** isn't a race — the membership check correctly rejects it forever and the test hangs. Add the row to the fixture; waiting longer won't help.
- **Global variables are server state** (`/api/global-variables`) plus per-project Variable Overrides (`/api/projects/:id/variable-overrides`) — ADR 024; there is no `useUIStore.globalVariables`. In tests: `setMockGlobalVariables([...])` / `setMockVariableOverrides(projectId, [...])` from `@/test/handlers`, assert via `mockGlobalVariables`/`mockVariableOverrides` in `waitFor`, set `useAuthStore.setState({ token: 'valid-token', user: mockUser })` first (handlers 401 without a Bearer), and await `globalVariableQueryKey`/`variableOverrideQueryKey(projectId)` before acting. Resolution order: Session → overrides → Environment → Project → Global; new resolvers go through `usePersonalVariableScopes(projectId)`, which applies only the governing environment's own and all-environments overrides (VAR-01) — a fixture row without `environment_id` is an all-environments one; pass `environment_id` to `setMockVariableOverrides` for a per-environment row.
- **A mutation hook bound to Zustand state is render-stale** within the handler that sets that state: `setSelectedProject(id)` then `useActivateEnvironment(selectedProjectId).mutate()` targets the *old* project. For "switch to project X and act on X", call the raw API (`activateEnvironment(id)` from `features/variables/api.ts`) and invalidate with the known project id — see `components/workspace/CommandPalette.tsx`.

## Dispatch & request execution

- **`dispatch()` never throws** — a network/proxy failure resolves with `status === 0`. MSW: `HttpResponse.error()` simulates it. Scenario runs use it to classify `run_error` vs `assertions_failed` (`lib/scenarioRunOutcome.ts`).
- **The single-request Run view does not store a `status: 0` response** — `useExecuteRequest.ts` routes it to `setError(tabId, …)` (`{status: 'error', response: null}`). Detect it with `tabs[tabId].status === 'error'`; a `response.status === 0` check there is dead code.
- **`isPrivateHost()` (`lib/urlUtils.ts`) returns `false` for unparseable URLs**, so a URL with an unresolved `{{var}}`/`{token}` always goes through the proxy. Its user-facing message is handled by `describeUnresolvedUrl()` (`lib/urlTokens.ts`), not by routing.
- **`VariableInput` suggestions always insert `{{name}}`.** Before attaching `suggestions`, decide whether the field holds a *template* (token, username, header value, URL → interpolate) or a *name* (`keyVariable`, `token_variable_key`, `variableKey` → `unwrapVariableKey()` from `lib/interpolation.ts` at the save/use boundary). `authInjector.ts`'s `api_key` branch accepts both.

## Layout & styling

- **Light-theme status text uses `-700`, not `-600`** (stock `-600` fails AA at 10–12px on this background; `dark:-400` is fine) — review rule A11Y-01.
- **A `DragOverlay`'s measured box is the collision rect** — dnd-kit computes `over` and `active.rect.current.translated` from it, and a size change after the last pointer or scroll move is never re-reported to `onDragMove`. Keep hints/badges out of its flow (`absolute`) so it stays the dragged row's size — see `FolderTreePanel.tsx`'s folder overlay and `e2e/release-gate/folders.spec.ts` "indicator follows the pointer".
- **Turning an always-open side panel into an `absolute` overlay doesn't free its space** — the flex-1 row beside it stretches underneath and gets covered (e.g. the Send button under the Variables panel). An overlay only fixes occlusion when the panel can be closed during the scenario being fixed. Verify with a Playwright `elementFromPoint` check.
