/**
 * Replaces `{{key}}` markers in `template` using first-match resolution across
 * the provided scopes (index 0 = highest priority).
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

/** Which field is actually driving the resolved base URL, for UI display. A variable win
 * names the scope it actually came from (audit F-B2) instead of collapsing every
 * variable-scope win into one `'environment-override'` label — the prior 3-value type
 * couldn't distinguish a session override, a project variable, or a global variable from
 * an actual environment variable, so the chip's tooltip/CTA blamed "this environment"
 * even when no environment was active at all. */
export type BaseUrlSource = 'project' | 'session' | 'environment' | 'project-variable' | 'global' | 'none'

/**
 * Resolves the base URL a request should be sent to. Two independent ways a `baseUrl`
 * variable can drive it, disambiguated by whether `projectBaseUrl` itself references
 * `{{baseUrl}}`:
 *  - Templated: `projectBaseUrl` is e.g. `https://{{baseUrl}}/isupply-staging/` — the
 *    variable fills in just its placeholder, same as any other `{{var}}` in the template,
 *    leaving the surrounding scheme/path intact. Project Settings is where to edit the
 *    shape of the URL.
 *  - Full override: `projectBaseUrl` is a plain URL with no `{{baseUrl}}` placeholder (or
 *    unset) — a `baseUrl` variable replaces it wholesale, so switching scopes can swap a
 *    project's base URL without editing it.
 */
export function resolveEffectiveBaseUrl(
  projectBaseUrl: string,
  scopes: Array<Record<string, string>>,
): string {
  const envBaseUrl = lookupVariable('baseUrl', scopes)
  const referencesBaseUrlVar = /\{\{\s*baseUrl\s*}}/.test(projectBaseUrl)
  if (envBaseUrl && !referencesBaseUrlVar) return interpolate(envBaseUrl, scopes)
  if (projectBaseUrl) return interpolate(projectBaseUrl, scopes)
  if (envBaseUrl) return interpolate(envBaseUrl, scopes)
  return ''
}

/** The canonical session → environment → project → global priority chain
 * (`docs/rules/frontend.md` Variable Resolver Priority), named so
 * `resolveBaseUrlSource` can report which scope actually won instead of a single
 * catch-all label. */
export interface NamedVariableScopes {
  session: Record<string, string>
  environment: Record<string, string>
  project: Record<string, string>
  global: Record<string, string>
}

const SCOPE_PRIORITY = ['session', 'environment', 'project', 'global'] as const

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
  const winningSource: BaseUrlSource | undefined =
    winningScope === 'project' ? 'project-variable' : winningScope
  if (winningSource && !referencesBaseUrlVar) return winningSource
  if (projectBaseUrl) return 'project'
  if (winningSource) return winningSource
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
