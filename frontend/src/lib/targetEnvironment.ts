/**
 * The rules of a send to a second environment, one that is not the selected one: what its
 * `{{variables}}` may resolve from, and which addresses it may go to. A token is only good where it
 * was issued (ADR 036 §4), so none that was stored for another environment may travel with it.
 */
import type { AuthConfig } from '@/lib/authInjector'
import { originKeyOf } from '@/lib/historySettings'
import { buildOverrideMap, unwrapVariableKey } from '@/lib/interpolation'

/** A variable, header or query parameter whose name says it holds a token (`token`, `access_token`,
 *  `apiKey`, `session_id`), and not merely something about one (`tokenUrl`). */
const TOKEN_NAME = /(token|jwt|bearer|cookie|api[_-]?key|session([_-]?id)?)$/i
const AUTHORIZATION = /^(proxy-)?authorization$/i

function referencedKeys(template: string): string[] {
  return [...template.matchAll(/\{\{([^}]+)}}/g)].map((match) => match[1].trim())
}

interface TokenKeySources {
  /** Every auth config this send or its login could use. */
  authConfigs: Array<AuthConfig | null | undefined>
  /** Each login's `token_variable_key`. */
  loginTokenKeys: Array<string | null | undefined>
  headers: Array<{ key: string; value: string }>
  url: string
  queryParams: Array<{ key: string; value: string }>
}

/** Which variable names hold a token: by name, or by what the auth, headers and query use them for. */
export function buildTokenKeyTest({ authConfigs, loginTokenKeys, headers, url, queryParams }: TokenKeySources): (key: string) => boolean {
  const keys = new Set<string>()
  const addName = (name: string | null | undefined) => {
    if (!name) return
    const refs = referencedKeys(name)
    for (const key of refs.length > 0 ? refs : [unwrapVariableKey(name)]) keys.add(key)
  }
  const addReferences = (template: string) => referencedKeys(template).forEach((key) => keys.add(key))

  for (const config of authConfigs) {
    if (!config) continue
    addReferences(config.token ?? '')
    addName(config.tokenVariable)
    addName(config.keyVariable)
    addName(config.token_variable)
  }
  loginTokenKeys.forEach(addName)
  for (const header of headers) {
    const name = header.key.trim()
    if (AUTHORIZATION.test(name) || TOKEN_NAME.test(name)) addReferences(header.value)
  }
  const query = url.split('#')[0].split('?').slice(1).join('?').split('&').map((pair) => {
    const [key, ...value] = pair.split('=')
    return { key, value: value.join('=') }
  })
  for (const param of [...query, ...queryParams]) {
    if (TOKEN_NAME.test(param.key.trim())) addReferences(param.value)
  }

  return (key) => keys.has(key) || TOKEN_NAME.test(key)
}

interface TargetScopeSources {
  session: Record<string, string>
  overrideRows: Array<{ key: string; value: string | null; environment_id?: string | null }>
  environmentId: string
  environment: Record<string, string>
  project: Record<string, string>
  global: Record<string, string>
}

const ownOverrides = (rows: TargetScopeSources['overrideRows'], environmentId: string) =>
  buildOverrideMap(rows.filter((row) => row.environment_id === environmentId), environmentId)

/**
 * The usual chain (Session → your overrides → Environment → Project → Global), except that a token
 * resolves only from the second environment's own values: its variables and your override for it. A
 * value shared across environments may have been issued by the selected one, so it is left unresolved.
 */
export function targetEnvironmentScopes(
  { session, overrideRows, environmentId, environment, project, global }: TargetScopeSources,
  isTokenKey: (key: string) => boolean,
): Array<Record<string, string>> {
  const withoutTokens = (scope: Record<string, string>) =>
    Object.fromEntries(Object.entries(scope).filter(([key]) => !isTokenKey(key)))

  return [
    withoutTokens(session),
    { ...withoutTokens(buildOverrideMap(overrideRows, environmentId)), ...ownOverrides(overrideRows, environmentId) },
    environment,
    withoutTokens(project),
    withoutTokens(global),
  ]
}

/**
 * Whether a request's address belongs to the second environment: it is on that environment's Base URL,
 * or its host is written with a variable the environment (or your override for it) gives a value. A
 * host written out in full, or taken from a shared variable, stays the same whichever environment is
 * asked, and would hand this environment's token to someone else's host. An address with no host yet is
 * left to the usual unresolved-address checks.
 */
export function addressFollowsEnvironment(
  template: string,
  finalUrl: string,
  baseUrl: string,
  { environment, overrideRows, environmentId }: Pick<TargetScopeSources, 'environment' | 'overrideRows' | 'environmentId'>,
): boolean {
  const origin = originKeyOf(finalUrl)
  if (origin === null || originKeyOf(baseUrl) === origin) return true
  const authority = template.trim().replace(/^[^/?#]*:\/\//, '').split(/[/?#]/)[0]
  const host = authority.slice(authority.lastIndexOf('@') + 1).replace(/:(\d+|\{\{[^}]*}})$/, '')
  const own = ownOverrides(overrideRows, environmentId)
  return referencedKeys(host).some((key) => Boolean(environment[key] || own[key]))
}
