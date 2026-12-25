import { generateDynamicValue } from './dynamicVariables'

/**
 * Replaces `{{key}}` markers in `template` using first-match resolution across
 * the provided scopes (index 0 = highest priority). The four built-in dynamic
 * variables (`{{$guid}}`, …) are answered first and get a new value per marker.
 *
 * Unresolved markers are left in place so developers can see which variables
 * are missing rather than silently sending an empty string.
 *
 * Keys are trimmed before lookup so `{{ base_url }}` and `{{base_url}}` both
 * resolve to the same variable.
 */
export function interpolate(
  template: string,
  scopes: Array<Record<string, string>>,
): string {
  return template.replace(/\{\{([^}]+)}}/g, (match, rawKey: string) => {
    const key = rawKey.trim()
    // Built-in dynamic variables are reserved: a fresh value each time, before any scope.
    const dynamic = generateDynamicValue(key)
    if (dynamic !== null) return dynamic
    for (const scope of scopes) {
      if (Object.prototype.hasOwnProperty.call(scope, key)) {
        return scope[key]
      }
    }
    return match
  })
}

function lookupVariable(key: string, scopes: Array<Record<string, string>>): string | null {
  for (const scope of scopes) {
    if (Object.prototype.hasOwnProperty.call(scope, key)) return scope[key]
  }
  return null
}

/** Which field is actually driving the resolved base URL, for UI display.
 *
 * A project has exactly one Base URL — `project.base_url` (the `'project'` source
 * below), edited in Project Settings. Neither a Project- nor an Environment-scope
 * variable named `baseUrl` is a second, independently overriding value — both are
 * reserved (see `isReservedBaseUrlKey`) and never surface as variables at all, so
 * "Local has one host, Staging has another" is not something a variable can express
 * anymore; it isn't a supported concept. (This was a deliberate product decision,
 * not an oversight — see the 2026-09-12 request to stop `project.base_url` and the
 * Variables panel's "Base URL" field from ever being able to show two different
 * values for what a user reasonably expects to be the same thing.)
 *
 * Only a Session override (ephemeral, in-memory, cleared on reload — set via a
 * `{{baseUrl}}` chip's own inline hover input, never persisted) or a Global variable
 * (a deliberate, cross-project personal override) can still replace/template it. */
export type BaseUrlSource = 'project' | 'session' | 'global' | 'none'

/**
 * Resolves the base URL a request should be sent to. Two independent ways a `baseUrl`
 * variable can drive it, disambiguated by whether `projectBaseUrl` itself references
 * `{{baseUrl}}`:
 *  - Templated: `projectBaseUrl` is e.g. `https://{{baseUrl}}/isupply-staging/` — the
 *    variable fills in just its placeholder, same as any other `{{var}}` in the template,
 *    leaving the surrounding scheme/path intact. Project Settings is where to edit the
 *    shape of the URL.
 *  - Full override: `projectBaseUrl` is a plain URL with no `{{baseUrl}}` placeholder (or
 *    unset) — a `baseUrl` variable replaces it wholesale.
 *
 * `scopes` should never contain a Project- or Environment-scope `baseUrl` entry —
 * `useProjectVariableList`/`useEnvironmentVariableList` filter it out at the source (see
 * `isReservedBaseUrlKey`), so a variable win here always genuinely comes from a Session
 * override or a Global variable.
 */
export function resolveEffectiveBaseUrl(
  projectBaseUrl: string,
  scopes: Array<Record<string, string>>,
): string {
  const template = effectiveBaseUrlTemplate(projectBaseUrl, scopes)
  return template ? interpolate(template, scopes) : ''
}

/** The un-interpolated template `resolveEffectiveBaseUrl` resolves: the project Base URL, or a
 *  `baseUrl` variable that replaces it (`''` when there is neither). */
export function effectiveBaseUrlTemplate(
  projectBaseUrl: string,
  scopes: Array<Record<string, string>>,
): string {
  const envBaseUrl = lookupVariable('baseUrl', scopes)
  const referencesBaseUrlVar = /\{\{\s*baseUrl\s*}}/.test(projectBaseUrl)
  if (envBaseUrl && !referencesBaseUrlVar) return envBaseUrl
  if (projectBaseUrl) return projectBaseUrl
  if (envBaseUrl) return envBaseUrl
  return ''
}

/** The canonical session → global priority chain (`docs/rules/frontend.md` Variable
 * Resolver Priority, minus Project and Environment — see `BaseUrlSource`), named so
 * `resolveBaseUrlSource` can report which scope actually won instead of a single
 * catch-all label. */
export interface NamedVariableScopes {
  session: Record<string, string>
  global: Record<string, string>
}

const SCOPE_PRIORITY = ['session', 'global'] as const

/** Which field is authoritative for the resolved base URL, for UI display — computed
 * against named scopes (unlike `resolveEffectiveBaseUrl`'s bare priority-ordered array)
 * so a variable win can be attributed to the scope it actually came from. */
export function resolveBaseUrlSource(
  projectBaseUrl: string,
  scopes: NamedVariableScopes,
): BaseUrlSource {
  const referencesBaseUrlVar = /\{\{\s*baseUrl\s*}}/.test(projectBaseUrl)
  const winningScope = SCOPE_PRIORITY.find((name) =>
    Object.prototype.hasOwnProperty.call(scopes[name], 'baseUrl'),
  )
  if (winningScope && !referencesBaseUrlVar) return winningScope
  if (projectBaseUrl) return 'project'
  if (winningScope) return winningScope
  return 'none'
}

/**
 * True for an environment variable key that's *almost* `baseUrl` — different casing
 * or separator (`base_url`, `baseURL`, `Base_Url`) — the exact mistake a developer
 * makes by naming it after the API's own `base_url` field. Such a key is a normal,
 * inert variable; it does not feed `resolveBaseUrl` at all, so the UI flags it.
 */
export function isBaseUrlNearMiss(key: string): boolean {
  return key !== 'baseUrl' && key.toLowerCase().replace(/[_-]/g, '') === 'baseurl'
}

/**
 * True for the one variable name reserved at both Project and Environment scope. A
 * project has exactly one Base URL — `project.base_url`, edited in Project Settings —
 * not a second, independently stored "variable" (at either scope) that could quietly
 * diverge from it, and not a per-environment override either (2026-09-12: Local and
 * Staging pointing at different hosts via a `baseUrl` variable was a deliberately
 * removed feature, not an oversight — it's what made the two fields look independent
 * in the first place).
 *
 * Any write aimed at `baseUrl` in Project or Environment scope (a chain-rule
 * extraction, "Use as variable", the Variables panel's own pinned Base URL field) is
 * redirected to `project.base_url` directly instead of creating a `project_variables`/
 * `environment_variables` row (see `useUpsertProjectVariable`/
 * `useUpsertEnvironmentVariable`), and any such row is never read back as a variable
 * (see `useProjectVariableList`/`useEnvironmentVariableList`'s `select`) — so this name
 * can never surface as a second, competing "base URL" at either scope.
 */
export function isReservedBaseUrlKey(key: string): boolean {
  return key.trim() === 'baseUrl'
}

/**
 * Strips a `{{…}}` wrapper off a value that is meant to be a variable *name*, not a
 * template. Any field typed as a bare key but rendered as a `VariableInput` with
 * suggestions attached hands back `{{token}}` when the user picks from its own dropdown
 * (audit F-A2) — for a write target like Login Token Automation's Token Variable that
 * would create a variable literally named `{{token}}`. Returns the trimmed input
 * unchanged when it isn't a single wrapped reference.
 */
export function unwrapVariableKey(value: string): string {
  const match = value.trim().match(/^\{\{\s*([^{}]+?)\s*\}\}$/)
  return match ? match[1] : value.trim()
}

/** Converts a `GlobalVariableRow[]` from the store into a plain lookup map. */
export function buildVariableMap(
  rows: Array<{ key: string; value: string }>,
): Record<string, string> {
  const map: Record<string, string> = {}
  for (const row of rows) {
    const k = row.key.trim()
    if (k) map[k] = row.value
  }
  return map
}

/**
 * True when an environment variable's value is "not set here" and the project defines the same
 * key, so the project variable is the value that applies. Environments mirror each other's keys
 * (adding a key to one adds it, empty, to its siblings), so an empty environment value means
 * "use the default", never "resolve to an empty string". With no project variable of that key an
 * empty value stays what it is. This is the one place that decides it — Send (via
 * `buildEnvironmentScope`), the suggestions and the override picker all call it.
 */
export function usesProjectDefault(
  key: string,
  envValue: string | null | undefined,
  projectKeys: ReadonlySet<string>,
): boolean {
  return !envValue && projectKeys.has(key.trim())
}

/**
 * Builds the Active-environment scope from an environment's rows: like `buildVariableMap`, but a
 * row for which `usesProjectDefault` is true is left out, so the project scope below it supplies
 * the value. Use it for every environment scope; project and global scopes keep using
 * `buildVariableMap`.
 */
export function buildEnvironmentScope(
  envRows: Array<{ key: string; value: string | null }>,
  projectRows: Array<{ key: string; value: string | null }>,
): Record<string, string> {
  const projectKeys = new Set<string>()
  for (const row of projectRows) {
    const k = row.key.trim()
    if (k) projectKeys.add(k)
  }
  return buildVariableMap(
    envRows
      .filter((v) => !usesProjectDefault(v.key, v.value, projectKeys))
      .map((v) => ({ key: v.key, value: v.value ?? '' })),
  )
}

/** The user's Variable Overrides that apply in `environmentId` (`null` = no environment
 *  selected), in priority order: that environment's own overrides first, then the
 *  all-environments ones (`environment_id` null or absent). Overrides of other
 *  environments are dropped. Read the first entry with a value per key (VAR-01). */
export function applicableOverrides<T extends { environment_id?: string | null }>(
  rows: T[],
  environmentId: string | null,
): T[] {
  const own = environmentId == null ? [] : rows.filter((r) => r.environment_id === environmentId)
  return [...own, ...rows.filter((r) => r.environment_id == null)]
}

/** Converts the user's Variable Overrides into a lookup map for `environmentId` — an
 *  environment's own override beats an all-environments one (see `applicableOverrides`).
 *  An override with no value yet is skipped rather than resolving to an empty string, so a
 *  freshly-created (still blank) override keeps falling through — to the all-environments
 *  override, then to the shared value — until one is typed in. */
export function buildOverrideMap(
  rows: Array<{ key: string; value: string | null; environment_id?: string | null }>,
  environmentId: string | null,
): Record<string, string> {
  const map: Record<string, string> = {}
  const seen = new Set<string>()
  for (const row of applicableOverrides(rows, environmentId)) {
    const k = row.key.trim()
    if (!k || !row.value || seen.has(k)) continue
    seen.add(k)
    map[k] = row.value
  }
  return map
}
