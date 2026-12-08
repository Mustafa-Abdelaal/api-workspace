import { authInjectionKeys, resolveEffectiveAuthConfig, type AuthConfig } from '@/lib/authInjector'
import { REDACTED_HEADER_VALUE, looksSecretLike, normalizeHeaderKey, redactSharedRequestHeaders } from '@/lib/headerDedupe'
import type { SecretKeyTest } from '@/lib/secretVariables'
import { oauth2TokenVariable } from '@/lib/oauth2'
import type { ExecutionRequest } from '@/types/execution'
import type { EndpointAuthType } from '@/types/endpoint'
import type { ScenarioStep, ScenarioStepRun } from '@/types/scenario'

/** A secret shorter than this is still redacted where it is stored as a variable, but not searched
 *  for inside bodies, URLs and assertion messages: masking every "42" would wreck them. */
export const MIN_MASKED_VALUE_LENGTH = 6

/** JSON body fields that hold a credential whatever the variable rules say — a login response's
 *  token is masked in history even when no rule extracts it. Matched by name ignoring case, `_`
 *  and `-`, so `refresh_token`, `refreshToken` and `Refresh-Token` all match `refreshtoken`. */
const CREDENTIAL_BODY_FIELDS = new Set([
  'accesstoken',
  'refreshtoken',
  'idtoken',
  'apikey',
  'clientsecret',
  'token',
  'password',
  'secret',
  'authtoken',
  'sessiontoken',
])

function isCredentialField(key: string): boolean {
  return CREDENTIAL_BODY_FIELDS.has(key.toLowerCase().replace(/[_-]/g, ''))
}

/** A sent request body's credential fields: the response rule plus the names a change-password or
 *  signing form uses (`current_password`, `new_password_confirmation`, `pwd`, `private_key`…) — the
 *  name, ignoring case, `_` and `-`, contains `password`, `passwd` or `secret`, is `pwd`, or ends in
 *  `token`, `apikey` or `privatekey` (HIST-MASK-REQ). */
export function isRequestCredentialField(key: string): boolean {
  const name = key.toLowerCase().replace(/[_-]/g, '')
  return CREDENTIAL_BODY_FIELDS.has(name) ||
    /password|passwd|secret/.test(name) ||
    name === 'pwd' ||
    /(?:token|apikey|privatekey)$/.test(name)
}

const VARIABLE_REFERENCE_RE = /\{\{([^}]+)}}/g

function referencedKeys(template: string | undefined, into: Set<string>): void {
  if (!template) return
  for (const match of template.matchAll(VARIABLE_REFERENCE_RE)) into.add(match[1].trim())
}

/**
 * The run variables the Workflow uses as a credential (UX-workflow-secrets-in-run-history): any
 * `{{key}}` in a step's auth fields (Bearer token, Basic password, API key, OAuth 2.0 client secret
 * and token variable) or in its `Authorization` / API-key header, and any variable extracted from a
 * JSON path that looks like a credential (`data.access_token`). A key whose own name looks like a
 * credential is secret too — see `isSecretThreadVariable`.
 */
export function workflowSecretVariableKeys(
  steps: ScenarioStep[],
  /** What `inherit` resolves to for a step: the runner's active login in its area (ADR 039). */
  inheritedFor: (step: ScenarioStep) => { authType: EndpointAuthType | null | undefined; authConfig: AuthConfig | null | undefined },
): Set<string> {
  const keys = new Set<string>()
  for (const step of steps) {
    const inherited = inheritedFor(step)
    const config = resolveEffectiveAuthConfig(step.auth_type, step.auth_config, inherited.authType, inherited.authConfig)
    if (config) {
      referencedKeys(config.token, keys)
      referencedKeys(config.password, keys)
      referencedKeys(config.client_secret, keys)
      // `keyVariable` may be a bare variable name (legacy) or a `{{template}}`, like the legacy fields.
      if (config.keyVariable?.includes('{{')) referencedKeys(config.keyVariable, keys)
      else if (config.type === 'api_key') keys.add((config.keyVariable ?? 'api_key').trim())
      if (config.tokenVariable) keys.add(config.tokenVariable.trim())
      if (config.passwordVariable) keys.add(config.passwordVariable.trim())
      if (config.type === 'oauth2') keys.add(oauth2TokenVariable(config))
    }
    const credentialHeaders = new Set(
      ['authorization', ...authInjectionKeys(step.auth_type, step.auth_config, inherited.authType, inherited.authConfig).headers].map(
        normalizeHeaderKey,
      ),
    )
    for (const [name, value] of Object.entries(step.headers ?? {})) {
      if (credentialHeaders.has(normalizeHeaderKey(name))) referencedKeys(value, keys)
    }
    for (const rule of step.extract ?? []) {
      if (looksSecretLike(rule.jsonPath)) keys.add(rule.variableKey.trim())
    }
  }
  keys.delete('')
  return keys
}

/** Whether a run variable is masked in the Run view and stored as `[redacted]` in History. */
export function isSecretThreadVariable(
  key: string,
  workflowSecretKeys: Set<string>,
  /** The project's Secret switches (`useSecretKeyTest`); without it the name decides. A credential the
   *  workflow's own steps send (`workflowSecretKeys`) stays masked whatever the switch says. */
  isSecretKey: SecretKeyTest = looksSecretLike,
): boolean {
  return workflowSecretKeys.has(key) || isSecretKey(key)
}

/** The credential values a dispatched step request carried — its `Authorization` header and the
 *  effective auth's API-key header or query param — plus every header `redactSharedRequestHeaders`
 *  masks (Cookie, X-Session-Key …) — so the same values can be masked wherever a response echoes
 *  them. A `Bearer xyz` header yields both the full value and `xyz`. */
export function sentCredentialValues(request: ExecutionRequest, credentialKeys: { headers: string[]; query: string[] }): string[] {
  const values: string[] = []
  const headerNames = new Set(['authorization', ...credentialKeys.headers.map(normalizeHeaderKey)])
  for (const [name, value] of Object.entries(request.headers)) {
    if (!headerNames.has(normalizeHeaderKey(name)) || !value) continue
    values.push(value)
    const afterScheme = value.match(/^\S+\s+(\S.*)$/)?.[1]
    if (afterScheme) values.push(afterScheme)
  }
  // Every header redactSharedRequestHeaders masks (Cookie, X-Session-Key …) is a
  // credential the response may echo — collect its value the same way, so
  // redactSharedResponseBody can mask that echo. Already-collected auth headers
  // and values stored as [redacted] are skipped; order of the auth values is
  // unchanged.
  const maskedHeaders = redactSharedRequestHeaders(request.headers, credentialKeys.headers)
  for (const [name, value] of Object.entries(request.headers)) {
    if (!value || value === REDACTED_HEADER_VALUE || headerNames.has(normalizeHeaderKey(name))) continue
    if (maskedHeaders[name] !== REDACTED_HEADER_VALUE) continue
    values.push(value)
    const afterScheme = value.match(/^\S+\s+(\S.*)$/)?.[1]
    if (afterScheme) values.push(afterScheme)
  }
  if (credentialKeys.query.length > 0) {
    try {
      const params = new URL(request.url).searchParams
      for (const key of credentialKeys.query) {
        const value = params.get(key)
        if (value) values.push(value)
      }
    } catch {
      // A relative or malformed URL carries no parseable credential param.
    }
  }
  return values
}

function maskPlain(text: string, values: string[]): string {
  let masked = text
  for (const value of values) masked = masked.split(value).join(REDACTED_HEADER_VALUE)
  return masked
}

// Unrolled (`[^"\\]*(?:\\.[^"\\]*)*`) so V8 doesn't recurse once per character: a literal of
// several MB must not throw.
const JSON_STRING_LITERAL_RE = /"[^"\\]*(?:\\.[^"\\]*)*"/g
const CREDENTIAL_FIELD_RE = /"([^"\\]*(?:\\.[^"\\]*)*)"\s*:\s*("[^"\\]*(?:\\.[^"\\]*)*")/g

function decodeLiteral(literal: string): string | null {
  try {
    const decoded: unknown = JSON.parse(literal)
    return typeof decoded === 'string' ? decoded : null
  } catch {
    return null
  }
}

/** The string values of credential fields (`isCredentialField`) anywhere in a body, found by
 *  scanning its `"key": "value"` pairs — so a body cut off at the size cap, NDJSON or one with a
 *  BOM, which `JSON.parse` rejects, is covered too. */
export function credentialFieldValues(body: string, isCredential: (key: string) => boolean = isCredentialField): string[] {
  const values: string[] = []
  try {
    for (const match of body.matchAll(CREDENTIAL_FIELD_RE)) {
      const key = decodeLiteral(`"${match[1]}"`)
      const value = decodeLiteral(match[2])
      if (key !== null && value !== null && isCredential(key)) values.push(value)
    }
  } catch {
    // A body the scan can't handle contributes no field values; its known secrets are still masked.
  }
  return values
}

function isJson(body: string): boolean {
  try {
    JSON.parse(body)
    return true
  } catch {
    return false
  }
}

/** Masks secrets in a body one JSON string literal at a time: each literal is decoded, so any
 *  escaping the server chose (`\/`, `\u002b`) is matched, and only a literal holding a secret is
 *  re-encoded. In valid JSON, numbers and every other byte stay as received; any other body (cut
 *  off, NDJSON, plain text) also gets a plain-text pass. A failure falls back to the plain pass, so
 *  masking never stops a run from rendering or being saved. */
function maskBody(body: string, values: string[]): string {
  try {
    const scanned = body.replace(JSON_STRING_LITERAL_RE, (literal: string, offset: number) => {
      // A key is never masked: renaming one (`"created_at"` → `"[redacted]"`) would merge keys.
      if (/^\s*:/.test(body.slice(offset + literal.length, offset + literal.length + 64))) return literal
      const decoded = decodeLiteral(literal)
      if (decoded === null) return literal
      const masked = maskPlain(decoded, values)
      return masked === decoded ? literal : JSON.stringify(masked)
    })
    return isJson(body) ? scanned : maskPlain(scanned, values)
  } catch {
    return maskPlain(body, values)
  }
}

/** A URL holds a secret as typed or percent-encoded (`+` as `%2B`). */
export function maskUrl(url: string, values: string[]): string {
  return maskPlain(url, values.flatMap((value) => [...new Set([value, encodeURIComponent(value)])]))
}

/**
 * A sent URL as it may be stored where every project member can read it: endpoint History
 * (HIST-MASK-URL-SECRETS). `secretValues` — the values its Secret variables were sent as
 * (`urlSecretValues`) and the credentials the request sent — become `[redacted]` wherever the URL
 * holds them, typed or percent-encoded, longest first so a value holding a shorter secret is masked
 * whole. A value shorter than `MIN_MASKED_VALUE_LENGTH` stays, as everywhere else.
 */
export function redactSharedUrl(url: string, secretValues: Iterable<string>): string {
  const values = [...new Set(secretValues)]
    .filter((value) => value.length >= MIN_MASKED_VALUE_LENGTH)
    .sort((a, b) => b.length - a.length)
  return values.length === 0 ? url : maskUrl(url, values)
}

/**
 * A History tab's sent URL with each path segment its recording held as `[redacted]` (a Secret
 * variable's value, masked by `redactSharedUrl`) masked again by position, whatever the user typed
 * over it and however short, as `maskRetypedBodyFields` does for the body. Only a path with the same
 * number of segments is compared; the query and fragment are left as they are.
 */
export function maskRetypedUrlSegments(recordedUrl: string | null, sentUrl: string): string {
  if (!recordedUrl || !recordedUrl.includes(REDACTED_HEADER_VALUE)) return sentUrl
  const pathEnd = (url: string) => url.search(/[?#]/) === -1 ? url.length : url.search(/[?#]/)
  const recorded = recordedUrl.slice(0, pathEnd(recordedUrl)).split('/')
  const sentEnd = pathEnd(sentUrl)
  const sent = sentUrl.slice(0, sentEnd).split('/')
  if (recorded.length !== sent.length) return sentUrl
  const masked = sent.map((segment, i) =>
    recorded[i].includes(REDACTED_HEADER_VALUE) && segment !== recorded[i] ? REDACTED_HEADER_VALUE : segment,
  )
  return masked.join('/') + sentUrl.slice(sentEnd)
}

/**
 * A response body as it may be stored where every project member can read it: endpoint History and
 * a saved Example (HIST-MASK). Masked like a Workflow run's History copy: the value of every
 * credential field in it (`access_token`, `password`…) and every credential the request sent
 * (`sentValues`, from `sentCredentialValues`) wherever the body echoes it.
 */
export function redactSharedResponseBody(body: string, sentValues: Iterable<string>): string {
  const values = [...new Set([...sentValues, ...credentialFieldValues(body)])]
    .filter((value) => value.length >= MIN_MASKED_VALUE_LENGTH)
    .sort((a, b) => b.length - a.length)
  return values.length === 0 ? body : maskBody(body, values)
}

/** A response body with only the credentials the request sent (`sentValues`, from `sentCredentialValues`) masked
 *  wherever it echoes them: the quick request's log in this browser (UX-scratchpad-auth-mask), where a token
 *  the response itself returns stays readable, unlike `redactSharedResponseBody`'s copy for the team. */
export function maskSentCredentialEchoes(body: string, sentValues: Iterable<string>): string {
  const values = [...new Set(sentValues)]
    .filter((value) => value.length >= MIN_MASKED_VALUE_LENGTH)
    .sort((a, b) => b.length - a.length)
  return values.length === 0 ? body : maskBody(body, values)
}

/** The value of every `{{key}}` in `templates` whose name is a secret (the Secret switch, else `looksSecretLike`:
 *  `{{password}}`, `{{apiKey}}`), as `lookup` resolves it — what a request body sent in their place,
 *  so the shared copy can mask it (HIST-MASK-REQ). An unresolved or empty one contributes nothing. */
export function secretVariableValues(
  templates: Iterable<string>,
  lookup: (key: string) => string | null,
  isSecretKey: SecretKeyTest = looksSecretLike,
): string[] {
  const keys = new Set<string>()
  for (const template of templates) referencedKeys(template, keys)
  const values: string[] = []
  for (const key of keys) {
    if (!isSecretKey(key)) continue
    const value = lookup(key)
    if (value) values.push(value)
  }
  return values
}

/** Every `{{key}}` in `templates` with the non-empty value `lookup` resolves it to, by name — what a
 *  request sent in their place, kept so a variable switched to Secret later can still be masked
 *  wherever that request is shown (SEC-03). */
export function referencedVariableValues(
  templates: Iterable<string>,
  lookup: (key: string) => string | null,
): Record<string, string> {
  const keys = new Set<string>()
  for (const template of templates) referencedKeys(template, keys)
  const values: Record<string, string> = {}
  for (const key of keys) {
    const value = lookup(key)
    if (value) values[key] = value
  }
  return values
}

/** Whether a body that isn't JSON reads as `a=b&c=d` pairs. */
function looksUrlencoded(body: string): boolean {
  return !/^\s*[[{]/.test(body) && /^[^=&\s]+=[^&]*(?:&[^=&\s]+=[^&]*)*&?$/.test(body.trim())
}

/** Every credential field's string value (`isCredentialField`) replaced by `[redacted]` where it
 *  stands, whatever its length — a 4-character password is still a password. */
function maskCredentialFields(body: string): string {
  if (!isJson(body) && looksUrlencoded(body)) {
    return body
      .split('&')
      .map((pair) => {
        const eq = pair.indexOf('=')
        if (eq === -1 || eq === pair.length - 1) return pair
        let key = pair.slice(0, eq)
        try { key = decodeURIComponent(key.replace(/\+/g, ' ')) } catch { /* keep the raw key */ }
        return isRequestCredentialField(key) ? `${pair.slice(0, eq)}=${REDACTED_HEADER_VALUE}` : pair
      })
      .join('&')
  }
  try {
    return body.replace(CREDENTIAL_FIELD_RE, (pair, rawKey: string, literal: string) => {
      const key = decodeLiteral(`"${rawKey}"`)
      const value = decodeLiteral(literal)
      if (key === null || !value || !isRequestCredentialField(key)) return pair
      return pair.slice(0, pair.length - literal.length) + JSON.stringify(REDACTED_HEADER_VALUE)
    })
  } catch {
    return body
  }
}

/**
 * A sent request body as it may be stored where every project member can read it: endpoint History
 * and a saved Example, which a Postman export also writes out (HIST-MASK-REQ). The value of every
 * credential field (`password`, `client_secret`, `token`…, JSON or form-encoded) becomes `[redacted]`
 * where it stands, and `secretValues` — the values of the credential-named variables the body used
 * (`secretVariableValues`) and the credentials the request sent (`sentCredentialValues`) — are masked
 * wherever the body holds them. The dispatched request keeps the real values; History's Load into
 * Run and an Example's Open put the tab's or endpoint's own value (its `{{password}}`) back.
 */
export function redactSharedRequestBody(body: string | null, secretValues: Iterable<string>): string | null {
  if (!body) return body
  const fieldsMasked = maskCredentialFields(body)
  const values = [...new Set([...secretValues, ...credentialFieldValues(body)])]
    .filter((value) => value.length >= MIN_MASKED_VALUE_LENGTH)
    .sort((a, b) => b.length - a.length)
  if (values.length === 0) return fieldsMasked
  if (!isJson(body) && looksUrlencoded(body)) return maskUrl(fieldsMasked, values)
  return maskBody(fieldsMasked, values)
}

type JsonPath = Array<string | number>

/** The path of every string leaf in `value` that holds the `[redacted]` placeholder. */
function maskedLeafPaths(value: unknown, path: JsonPath = [], out: JsonPath[] = []): JsonPath[] {
  if (typeof value === 'string') {
    if (value.includes(REDACTED_HEADER_VALUE)) out.push(path)
  } else if (Array.isArray(value)) {
    value.forEach((item, i) => maskedLeafPaths(item, [...path, i], out))
  } else if (value !== null && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) maskedLeafPaths(item, [...path, key], out)
  }
  return out
}

const JSON_SPACE = new Set([' ', '\t', '\n', '\r'])

/**
 * The text span (`[start, end)`) of each value in valid JSON `text` that `select` picks, by its path and
 * raw text, without re-encoding anything — so a body rewritten from these spans keeps its numbers,
 * duplicate keys and layout exactly as written. Only called on text `JSON.parse` accepted.
 */
function jsonValueSpans(text: string, select: (path: JsonPath, raw: string) => boolean): Array<[number, number]> {
  const spans: Array<[number, number]> = []
  let i = 0
  const skipSpace = () => {
    while (i < text.length && JSON_SPACE.has(text[i])) i++
  }
  const skipString = () => {
    i++
    while (i < text.length && text[i] !== '"') i += text[i] === '\\' ? 2 : 1
    i++
  }
  const value = (path: JsonPath): void => {
    skipSpace()
    const start = i
    const open = text[i]
    if (open === '{' || open === '[') {
      i++
      skipSpace()
      const close = open === '{' ? '}' : ']'
      let index = 0
      while (text[i] !== close) {
        skipSpace()
        let key: string | number = index++
        if (open === '{') {
          const keyStart = i
          skipString()
          key = JSON.parse(text.slice(keyStart, i)) as string
          skipSpace()
          i++ // the colon
        }
        value([...path, key])
        skipSpace()
        if (text[i] === ',') i++
      }
      i++
    } else if (open === '"') {
      skipString()
    } else {
      while (i < text.length && !JSON_SPACE.has(text[i]) && text[i] !== ',' && text[i] !== ']' && text[i] !== '}') i++
    }
    if (select(path, text.slice(start, i))) spans.push([start, i])
  }
  value([])
  return spans
}

/** `text` with each span replaced by the `"[redacted]"` literal. Spans never overlap; built in one pass
 *  (document order), so a body with many matches is copied once, not once per match. */
function replaceSpans(text: string, spans: Array<[number, number]>): string {
  const placeholder = JSON.stringify(REDACTED_HEADER_VALUE)
  const pieces: string[] = []
  let prev = 0
  for (const [start, end] of [...spans].sort((a, b) => a[0] - b[0])) {
    pieces.push(text.slice(prev, start), placeholder)
    prev = end
  }
  pieces.push(text.slice(prev))
  return pieces.join('')
}

/** A JSON value's raw text as the value it holds: a string decoded, anything else as written (`4821`). */
function rawJsonValue(raw: string): string {
  return raw.startsWith('"') ? decodeLiteral(raw) ?? raw : raw
}

/** The raw JSON literals: never a secret, so never a value to look for in a response. */
const JSON_LITERALS = new Set(['null', 'true', 'false'])

function decodeFormKey(key: string): string {
  try {
    return decodeURIComponent(key.replace(/\+/g, ' '))
  } catch {
    return key
  }
}

/** Where `sent` holds `parts` in order with any text between them (the first at its start, the last at
 *  its end), the text between each pair — found forward with `indexOf`, so a body that doesn't fit
 *  costs linear time, never backtracking. `null` when it doesn't fit.
 *  Limit: the first possible match of each part wins, so a typed value that itself contains the recorded
 *  text following its placeholder is cut short there; the saved body is still masked correctly, only the
 *  values searched for in the response echo (`replaced`) are affected. */
function textBetweenParts(parts: string[], sent: string): string[] | null {
  const first = parts[0]
  const last = parts[parts.length - 1]
  if (!sent.startsWith(first)) return null
  const end = sent.length - last.length
  if (end < first.length || !sent.endsWith(last)) return null
  const between: string[] = []
  let cursor = first.length
  for (const part of parts.slice(1, -1)) {
    const at = sent.indexOf(part, cursor)
    if (at === -1 || at + part.length > end) return null
    between.push(sent.slice(cursor, at))
    cursor = at + part.length
  }
  between.push(sent.slice(cursor, end))
  return between
}

export interface RetypedBody {
  /** The sent body with each field the recording masked masked again. */
  body: string | null
  /** The values the user typed over those placeholders, as sent (already-masked ones left out): the
   *  shared copies mask them wherever they appear (`redactSharedRequestBody`, `redactSharedResponseBody`,
   *  `maskEchoedValues`). */
  replaced: string[]
}

/**
 * A History tab's sent body with every field its recording held as `[redacted]` masked again, so the
 * real value the user typed over a placeholder is not stored readable in a shared copy — the History
 * row or a saved Example (SEC-03): History masked those values because they were credentials, whatever
 * their field is called now. JSON bodies (objects, lists, nested) are matched field by field along the
 * same path and masked where they stand, so the rest of the body keeps its exact text; form-encoded
 * bodies are matched by field name, and any other text by the recorded text around each placeholder
 * (when the rest of the text is unchanged). The fields are masked whatever their length: a 4-digit PIN
 * is still secret.
 */
export function maskRetypedBodyFields(recordedBody: string | null, sentBody: string | null): RetypedBody {
  const unchanged: RetypedBody = { body: sentBody, replaced: [] }
  if (!recordedBody || !sentBody || !recordedBody.includes(REDACTED_HEADER_VALUE)) return unchanged
  const replaced: string[] = []
  const keep = (value: string) => {
    if (value && value !== REDACTED_HEADER_VALUE) replaced.push(value)
  }
  if (isJson(recordedBody) && isJson(sentBody)) {
    const targets = new Set(maskedLeafPaths(JSON.parse(recordedBody)).map((path) => JSON.stringify(path)))
    try {
      const spans = jsonValueSpans(sentBody, (path, raw) => {
        if (!targets.has(JSON.stringify(path)) || raw === JSON.stringify(REDACTED_HEADER_VALUE)) return false
        keep(raw.startsWith('"') || !JSON_LITERALS.has(raw) ? rawJsonValue(raw) : '')
        return true
      })
      return spans.length === 0 ? unchanged : { body: replaceSpans(sentBody, spans), replaced }
    } catch {
      // Unreachable for text `JSON.parse` accepted; never let masking stop a Send from being recorded.
      return { body: JSON.stringify(REDACTED_HEADER_VALUE), replaced }
    }
  }
  if (looksUrlencoded(recordedBody) && looksUrlencoded(sentBody)) {
    const maskedKeys = new Set(
      recordedBody.split('&').filter((pair) => pair.slice(pair.indexOf('=') + 1).includes(REDACTED_HEADER_VALUE))
        .map((pair) => decodeFormKey(pair.slice(0, pair.indexOf('=')))),
    )
    const body = sentBody
      .split('&')
      .map((pair) => {
        const eq = pair.indexOf('=')
        if (eq === -1 || !maskedKeys.has(decodeFormKey(pair.slice(0, eq)))) return pair
        keep(decodeFormKey(pair.slice(eq + 1)))
        return `${pair.slice(0, eq)}=${REDACTED_HEADER_VALUE}`
      })
      .join('&')
    return { body, replaced }
  }
  const parts = recordedBody.split(REDACTED_HEADER_VALUE)
  const between = textBetweenParts(parts, sentBody)
  if (!between) return unchanged
  between.forEach(keep)
  return { body: parts.join(REDACTED_HEADER_VALUE), replaced }
}

/** Retyped values shorter than this are not masked where a response echoes them (`maskEchoedValues`):
 *  matching "42" as a whole value would hide ordinary counts and ids. */
const MIN_ECHOED_VALUE_LENGTH = 3

/**
 * A JSON response body with every string or number value that equals one of `values` replaced by
 * `[redacted]` — for the values a History tab's Send typed over masked fields (`RetypedBody.replaced`),
 * which `redactSharedResponseBody` only searches for from 6 characters on. Only whole values match, so a
 * 4-digit PIN echoed back as `"pin": "4821"` is masked while `48210` or `"order 4821"` is not; values
 * under 3 characters, keys and non-JSON bodies are left as they are.
 */
export function maskEchoedValues(body: string, values: Iterable<string>): string {
  const wanted = new Set([...values].filter((value) => value.length >= MIN_ECHOED_VALUE_LENGTH && !JSON_LITERALS.has(value)))
  if (wanted.size === 0 || !isJson(body)) return body
  try {
    const spans = jsonValueSpans(body, (_path, raw) => !raw.startsWith('{') && !raw.startsWith('[') && wanted.has(rawJsonValue(raw)))
    return spans.length === 0 ? body : replaceSpans(body, spans)
  } catch {
    return body
  }
}

/** Whether a stored value (a string, or anything nested) holds a masked `[redacted]` placeholder. */
export function holdsMaskedValue(value: unknown): boolean {
  if (typeof value === 'string') return value.includes(REDACTED_HEADER_VALUE)
  if (value === null || typeof value !== 'object') return false
  try {
    return JSON.stringify(value).includes(REDACTED_HEADER_VALUE)
  } catch {
    return false
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/**
 * A stored request body with each field that holds a masked value (`holdsMaskedValue`) taken back
 * from `source` — the endpoint's own saved body — when it has that field, so an Example's Open or a
 * Workflow step seeded from it sends `{{password}}` again instead of `[redacted]` (HIST-MASK-REQ).
 * Nested objects are walked so only the masked leaves are replaced, never their siblings. Fields
 * `source` lacks keep the placeholder, for the user to fill in.
 */
export function restoreMaskedBodyFields(
  stored: Record<string, unknown>,
  source: Record<string, unknown> | null,
): Record<string, unknown> {
  if (!source) return stored
  let changed = false
  const restored: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(stored)) {
    const hasSource = Object.prototype.hasOwnProperty.call(source, key)
    let next = value
    if (hasSource && holdsMaskedValue(value)) {
      const sourceValue = source[key]
      next = isPlainRecord(value) && isPlainRecord(sourceValue) ? restoreMaskedBodyFields(value, sourceValue) : sourceValue
    }
    if (next !== value) changed = true
    restored[key] = next
  }
  return changed ? restored : stored
}

/**
 * The copy of a finished run that is saved to History, which every project member can read
 * (UX-workflow-secrets-in-run-history). A secret run variable (`isSecretThreadVariable`) is stored
 * as `[redacted]`, and its value — with every credential the steps sent (`sentValues`) and every
 * credential field found in a JSON response — is masked inside each response body, request URL,
 * assertion message and other variable. The live Run view shows the same copy; the store keeps the
 * real values.
 */
/** Lets the live Run view rebuild its masked copy cheaply on every store update: steps are reused
 *  by identity (the run store replaces only the step that changed), and masked steps are dropped
 *  whenever the set of secrets changes. */
export interface RunRedactionCache {
  fieldValues: WeakMap<ScenarioStepRun, string[]>
  signature: string
  masked: WeakMap<ScenarioStepRun, ScenarioStepRun>
}

export function createRunRedactionCache(): RunRedactionCache {
  return { fieldValues: new WeakMap(), signature: '', masked: new WeakMap() }
}

function stepCredentialFieldValues(step: ScenarioStepRun): string[] {
  return step.threads.flatMap((thread) => (thread.responseBody ? credentialFieldValues(thread.responseBody) : []))
}

function maskStep(step: ScenarioStepRun, values: string[]): ScenarioStepRun {
  if (values.length === 0) return step
  return {
    ...step,
    ...(step.request ? { request: { ...step.request, url: maskUrl(step.request.url, values) } } : {}),
    threads: step.threads.map((thread) => ({
      ...thread,
      responseBody: thread.responseBody === null ? null : maskBody(thread.responseBody, values),
    })),
    ...(step.assertionResults
      ? {
          assertionResults: {
            perThread: step.assertionResults.perThread.map((results) =>
              results.map((result) => ({ ...result, label: maskPlain(result.label, values) })),
            ),
            batch: step.assertionResults.batch.map((result) => ({ ...result, label: maskPlain(result.label, values) })),
          },
        }
      : {}),
  }
}

/**
 * The copy of a finished run that is saved to History, which every project member can read
 * (UX-workflow-secrets-in-run-history). A secret run variable (`isSecretThreadVariable`) is stored
 * as `[redacted]`, and its value — with every credential the steps sent (`sentValues`) and every
 * credential field found in a response — is masked inside each response body, request URL,
 * assertion message and other variable. The live Run view shows the same copy (passing a `cache`);
 * the store keeps the real values.
 */
export function redactRunForHistory(
  steps: ScenarioStepRun[],
  threadVariables: Record<string, string>,
  workflowSecretKeys: Set<string>,
  sentValues: Iterable<string>,
  cache?: RunRedactionCache,
  isSecretKey?: SecretKeyTest,
): { steps: ScenarioStepRun[]; threadVariables: Record<string, string> } {
  const secrets = new Set<string>(sentValues)
  for (const [key, value] of Object.entries(threadVariables)) {
    if (isSecretThreadVariable(key, workflowSecretKeys, isSecretKey)) secrets.add(value)
  }
  for (const step of steps) {
    let fieldValues = cache?.fieldValues.get(step)
    if (!fieldValues) {
      fieldValues = stepCredentialFieldValues(step)
      cache?.fieldValues.set(step, fieldValues)
    }
    for (const value of fieldValues) secrets.add(value)
  }
  // Longest first, so a value that contains a shorter secret is masked whole.
  const values = [...secrets].filter((value) => value.length >= MIN_MASKED_VALUE_LENGTH).sort((a, b) => b.length - a.length)
  if (cache) {
    const signature = values.join('\u0000')
    if (cache.signature !== signature) {
      cache.signature = signature
      cache.masked = new WeakMap()
    }
  }

  return {
    threadVariables: Object.fromEntries(
      Object.entries(threadVariables).map(([key, value]) => [
        key,
        isSecretThreadVariable(key, workflowSecretKeys, isSecretKey) ? REDACTED_HEADER_VALUE : maskPlain(value, values),
      ]),
    ),
    steps: steps.map((step) => {
      const cached = cache?.masked.get(step)
      if (cached) return cached
      const masked = maskStep(step, values)
      cache?.masked.set(step, masked)
      return masked
    }),
  }
}
