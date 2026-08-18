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

/** Which field is actually driving the resolved base URL, for UI display. */
export type BaseUrlSource = 'project' | 'environment-override' | 'none'

/**
 * Resolves the base URL a request should be sent to, and which field is
 * authoritative for it — the two are computed together so the UI can never
 * show a resolved value whose "edit this to change it" pointer is wrong.
 *
 * Two independent ways an environment's `baseUrl` variable can drive the base URL,
 * disambiguated by whether `projectBaseUrl` itself references `{{baseUrl}}`:
 *  - Templated ('project'): `projectBaseUrl` is e.g. `https://{{baseUrl}}/isupply-staging/`
 *    — the variable fills in just its placeholder, same as any other `{{var}}` in the
 *    template, leaving the surrounding scheme/path intact. Project Settings is where
 *    to edit the shape of the URL.
 *  - Full override ('environment-override'): `projectBaseUrl` is a plain URL with no
 *    `{{baseUrl}}` placeholder (or unset) — an environment's `baseUrl` variable
 *    replaces it wholesale, so switching environments can swap a project's base URL
 *    without editing it. The environment variable is where to edit it.
 */
function resolveBaseUrl(
  projectBaseUrl: string,
  scopes: Array<Record<string, string>>,
): { value: string; source: BaseUrlSource } {
  const envBaseUrl = lookupVariable('baseUrl', scopes)
  const referencesBaseUrlVar = /\{\{\s*baseUrl\s*}}/.test(projectBaseUrl)
  if (envBaseUrl && !referencesBaseUrlVar) {
    return { value: interpolate(envBaseUrl, scopes), source: 'environment-override' }
  }
  if (projectBaseUrl) {
    return { value: interpolate(projectBaseUrl, scopes), source: 'project' }
  }
  if (envBaseUrl) {
    return { value: interpolate(envBaseUrl, scopes), source: 'environment-override' }
  }
  return { value: '', source: 'none' }
}

export function resolveEffectiveBaseUrl(
  projectBaseUrl: string,
  scopes: Array<Record<string, string>>,
): string {
  return resolveBaseUrl(projectBaseUrl, scopes).value
}

/** Which field is authoritative for the resolved base URL — see `resolveBaseUrl`. */
export function resolveBaseUrlSource(
  projectBaseUrl: string,
  scopes: Array<Record<string, string>>,
): BaseUrlSource {
  return resolveBaseUrl(projectBaseUrl, scopes).source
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
