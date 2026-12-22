import { redactSharedRequest, redactSharedResponseHeaders, REDACTED_HEADER_VALUE } from '@/lib/headerDedupe'
import { isRequestCredentialField, redactSharedRequestBody,redactSharedResponseBody, sentCredentialValues } from '@/lib/scenarioRunRedaction'
import type { ImportPlanExample } from '@/lib/importPostman'
import type { CreateExamplePayload } from '@/types/example'

export function parseObject(text: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(text)
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null
  } catch {
    return null
  }
}

/** A masked example body parsed back. Unlike `parseObject` it keeps a top-level list: a stored example
 *  (Save as Example, the example form) may hold one, and the export masks stored examples too. */
function parseMaskedBody(text: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(text)
    return parsed !== null && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null
  } catch {
    return null
  }
}

/** A `{{variable}}` reference with at most a scheme word before it (`{{token}}`, `Bearer {{token}}`):
 *  it holds no secret, only where one lives, so the import keeps it as written. */
const isReferenceOnly = (value: string) => value.includes('{{') && /^(?:[A-Za-z][A-Za-z0-9_-]*\s+)?$/.test(value.replace(/\{\{[^{}]*\}\}/g, ''))

/** `masked` with every `[redacted]` leaf that was a variable reference in `original` put back. */
function keepReferences<T>(original: T, masked: T): T {
  if (typeof original === 'string' && typeof masked === 'string') {
    return (masked.includes(REDACTED_HEADER_VALUE) && isReferenceOnly(original) ? original : masked) as T
  }
  if (Array.isArray(original) && Array.isArray(masked)) {
    return masked.map((item, i) => keepReferences(original[i], item)) as T
  }
  if (original !== null && masked !== null && typeof original === 'object' && typeof masked === 'object') {
    const source = original as Record<string, unknown>
    return Object.fromEntries(Object.entries(masked).map(([key, value]) => [key, keepReferences(source[key], value)])) as T
  }
  return masked
}

/** `masked` URL with each query value that was only a `{{variable}}` reference in `original` put back. */
function keepUrlReferences(original: string | null, masked: string): string {
  const [originalHead, originalQuery] = (original ?? '').split('?', 2) as [string, string | undefined]
  const [maskedHead, maskedQuery] = masked.split('?', 2) as [string, string | undefined]
  if (originalQuery === undefined || maskedQuery === undefined || originalHead !== maskedHead) return masked
  const originalPairs = originalQuery.split('&')
  const maskedPairs = maskedQuery.split('&')
  if (originalPairs.length !== maskedPairs.length) return masked
  const restored = maskedPairs.map((pair, i) => {
    const value = originalPairs[i].slice(originalPairs[i].indexOf('=') + 1)
    return pair.includes(REDACTED_HEADER_VALUE) && originalPairs[i].includes('=') && isReferenceOnly(value) ? originalPairs[i] : pair
  })
  return `${maskedHead}?${restored.join('&')}`
}

/** The query-string pairs of a URL (which may be relative or start with a `{{variable}}`). */
function queryPairs(url: string | null): Array<[string, string]> {
  const query = url?.split('?')[1]?.replace(/#.*$/, '')
  if (!query) return []
  return query.split('&').filter(Boolean).map((pair) => {
    const eq = pair.indexOf('=')
    return eq === -1 ? [pair, ''] : [pair.slice(0, eq), pair.slice(eq + 1)]
  })
}

/** Whether a query param's name says it holds a credential: a credential field's name (`api_key`,
 *  `access_token`, `password`…) or one of the query-only names (`key`, `auth`, `…access_key`). Narrower
 *  than `looksSecretLike`, so `keyword` and `author` stay. Every bracket part is judged too
 *  (`filter[token]`, `token[]`, `key[0]`). */
function isCredentialQueryParam(rawName: string): boolean {
  let name = rawName
  try { name = decodeURIComponent(rawName) } catch { /* keep raw name */ }
  return [name, ...name.split(/[[\]]/).filter(Boolean)].some((part) =>
    isRequestCredentialField(part) ||
    /^(?:key|auth|authorization)$|(?:accesskey|subscriptionkey|sessionkey|authkey|appkey|applicationkey|consumerkey|signingkey|clientkey|credentials?)$/.test(part.toLowerCase().replace(/[_-]/g, '')))
}

/** Keys of a URL's query string that name a credential, for `redactSharedRequest`. */
function credentialQueryKeys(url: string | null, isSecret: (name: string) => boolean): string[] {
  return queryPairs(url).map(([key]) => key).filter((key) => key && isSecret(key))
}

/** The values of those params, so a response that echoes one is masked too. */
function credentialQueryValues(url: string | null, isSecret: (name: string) => boolean): string[] {
  return queryPairs(url).filter(([key, value]) => value && isSecret(key)).map(([, value]) => value)
}

/** An example from the Postman file as it may be stored where every project member can read it: masked
 *  with the rules Save as Example uses (credential headers, credential body fields, credential query
 *  params and response headers), which an export would otherwise write out again. `authParams` are the
 *  query params the request's own auth writes, secret whatever their name. */
function maskExample(example: ImportPlanExample, authParams: string[]): { payload: CreateExamplePayload; masked: boolean } {
  const isSecret = (name: string) => authParams.includes(name) || isCredentialQueryParam(name)
  // The credentials the example's request sent, so a response that echoes one (a `next` link with the key) is masked too.
  const credentialKeys = { headers: [] as string[], query: credentialQueryKeys(example.requestUrl, isSecret) }
  const shared = redactSharedRequest(
    { url: example.requestUrl ?? '', headers: example.requestHeaders ?? {} },
    credentialKeys,
  )
  const secrets = [
    ...sentCredentialValues({ method: example.requestMethod ?? 'GET', url: example.requestUrl ?? '', headers: example.requestHeaders ?? {}, body: null }, credentialKeys),
    ...credentialQueryValues(example.requestUrl, isSecret),
    ...Object.entries(example.requestQueryParams ?? {}).filter(([key, value]) => value && isSecret(key)).map(([, value]) => value),
  ]
  const requestBody = example.requestBody ? redactSharedRequestBody(JSON.stringify(example.requestBody), secrets) : null
  const responseBody = example.responseBody ? redactSharedResponseBody(JSON.stringify(example.responseBody), secrets) : null
  const responseText = example.responseBodyText ? redactSharedResponseBody(example.responseBodyText, secrets) : null
  const queryParams = example.requestQueryParams
    ? keepReferences(example.requestQueryParams, Object.fromEntries(Object.entries(example.requestQueryParams).map(([key, value]) => [key, isSecret(key) ? REDACTED_HEADER_VALUE : value])))
    : null
  const requestHeaders = example.requestHeaders ? keepReferences(example.requestHeaders, shared.headers) : null
  const responseHeaders = example.responseHeaders ? keepReferences(example.responseHeaders, redactSharedResponseHeaders(example.responseHeaders, [])) : null
  const requestBodyObject = requestBody ? parseMaskedBody(requestBody) : null
  const responseBodyObject = responseBody ? parseMaskedBody(responseBody) : null

  const payload: CreateExamplePayload = {
    name: example.name,
    response_status_code: example.statusCode,
    request_method: example.requestMethod,
    request_url: example.requestUrl === null ? null : keepUrlReferences(example.requestUrl, shared.url),
    request_headers: requestHeaders,
    request_query_params: queryParams,
    request_body: requestBodyObject && example.requestBody ? keepReferences(example.requestBody, requestBodyObject) : requestBodyObject,
    response_headers: responseHeaders,
    response_body: responseBodyObject && example.responseBody ? keepReferences(example.responseBody, responseBodyObject) : responseBodyObject,
    response_body_text: responseText,
  }
  const masked =
    JSON.stringify([requestHeaders, queryParams, payload.request_body, responseHeaders, payload.response_body, responseText, payload.request_url]).includes(REDACTED_HEADER_VALUE)
    && !JSON.stringify([example.requestHeaders, example.requestQueryParams, example.requestBody, example.responseHeaders, example.responseBody, example.responseBodyText, example.requestUrl]).includes(REDACTED_HEADER_VALUE)
  return { payload, masked }
}

export function maskImportedExample(example: ImportPlanExample, authParams: string[] = []): CreateExamplePayload & { masked: boolean } {
  const { payload, masked } = maskExample(example, authParams)
  return { ...payload, masked }
}

/** The same example as a payload to store, without the flag. */
export function maskedExamplePayload(example: ImportPlanExample, authParams: string[] = []): CreateExamplePayload {
  return maskExample(example, authParams).payload
}
