import type { ParsedCurl } from '@/lib/parseCurl'
import type { HttpMethod } from '@/types/endpoint'
import type { ExecutionRequest } from '@/types/execution'
import type { RequestDraft } from '@/types/request'

/**
 * The draft an Apply from Edit as cURL writes into a request tab (endpoint or Scratchpad).
 * parseCurl derives `-u user:pass` into authType/authConfig only — unlike an explicit
 * `-H "Authorization: ..."` header, it never lands in `parsed.headers` (F-A9). This is a
 * request-preview surface, not the Auth tab, so the literal header curl would send is added
 * rather than changing any saved auth config.
 */
export function draftFromParsedCurl(parsed: ParsedCurl): RequestDraft {
  const headers = Object.entries(parsed.headers).map(
    ([key, value]) => ({ id: crypto.randomUUID(), key, value, enabled: true }),
  )
  if (parsed.authType === 'basic' && parsed.authConfig &&
      !Object.keys(parsed.headers).some((key) => key.toLowerCase() === 'authorization')) {
    const { username = '', password = '' } = parsed.authConfig
    headers.push({
      id: crypto.randomUUID(),
      key: 'Authorization',
      value: `Basic ${btoa(`${username}:${password}`)}`,
      enabled: true,
    })
  }
  return {
    method: parsed.method as HttpMethod,
    url: parsed.url,
    headers,
    body: parsed.body ?? '',
    ...(parsed.multipart && { multipart: parsed.multipart }),
    ...(parsed.binary && { binary: parsed.binary }),
  }
}

/**
 * What Copy, Show preview and Edit as cURL build from: the request Send would fire
 * (`buildRequestPreview`), or — only before the tab's draft exists — a bare request with the
 * given method and URL.
 */
export function curlSourceRequest(built: ExecutionRequest | undefined, method: HttpMethod, url: string): ExecutionRequest {
  return built ?? { method, url, headers: {}, body: null }
}
