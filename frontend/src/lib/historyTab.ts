import { HTTP_METHODS } from '@/lib/constants'
import { rawQueryPairs } from '@/lib/historyRestore'
import { defaultBodyMode } from '@/lib/serializeBody'
import type { DraftSeedDefaults } from '@/lib/store'
import type { RequestHeader } from '@/types/request'
import type { HttpMethod, QueryParamRow } from '@/types/endpoint'
import type { JournalEntry } from '@/types/execution'

/** Tab id for a History row's own tab — distinct from the endpoint's tab, so
 *  opening a History row never touches the endpoint tab's draft. */
export function historyTabId(entryId: string): string {
  return `history:${entryId}`
}

/** Builds the draft seed for a History tab from a recorded entry — the request
 *  exactly as it was sent (absolute URL, all headers, auth None), and the
 *  recorded response will be set separately via executionStore. */
export function buildHistoryDraftSeed(entry: JournalEntry): DraftSeedDefaults {
  const recordedHeaders: RequestHeader[] = Object.entries(entry.request.headers).map(([key, value]) => ({
    id: crypto.randomUUID(),
    key,
    value,
    enabled: true,
  }))

  const { path, query } = splitUrl(entry.request.url)

  const queryParams: QueryParamRow[] = rawQueryPairs(query)
    .filter((p) => p.key)
    .map((p) => ({ key: p.key, value: p.value, enabled: true }))

  const contentType = recordedHeaders.find((h) => h.key.toLowerCase() === 'content-type')?.value ?? ''
  const bodyMode = contentType.includes('x-www-form-urlencoded') ? 'urlencoded' : defaultBodyMode(entry.request.body ?? '')

  const method = entry.method.toUpperCase()
  const validMethod = HTTP_METHODS.includes(method as HttpMethod) ? (method as HttpMethod) : 'GET'

  return {
    method: validMethod,
    url: path + (query ? `?${query}` : ''),
    headers: recordedHeaders,
    queryParams,
    pathParams: {},
    authType: 'none',
    authConfig: null,
    body: entry.request.body ?? '',
    bodyMode,
    chainRules: [],
  }
}

/** The caption strip text for the History tab header. */
export function recordedStripText(entry: JournalEntry): string {
  const date = new Date(entry.timestamp)
  const dayMonth = date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
  const time = date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false })
  const parts = [`Recorded ${dayMonth}, ${time}`]
  if (entry.senderName) parts.push(`sent by ${entry.senderName}`)
  if (entry.loginName) parts.push(`login ${entry.loginName}`)
  parts.push('not sent again')
  return parts.join(' · ')
}

function splitUrl(url: string): { path: string; query: string } {
  const hashIndex = url.indexOf('#')
  const withoutHash = hashIndex === -1 ? url : url.slice(0, hashIndex)
  const queryIndex = withoutHash.indexOf('?')
  return queryIndex === -1
    ? { path: withoutHash, query: '' }
    : { path: withoutHash.slice(0, queryIndex), query: withoutHash.slice(queryIndex + 1) }
}
