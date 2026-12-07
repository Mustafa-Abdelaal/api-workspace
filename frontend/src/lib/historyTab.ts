import { HTTP_METHODS } from '@/lib/constants'
import { rawQueryPairs } from '@/lib/historyRestore'
import { defaultBodyMode, parseJsonBodyToFormRows } from '@/lib/serializeBody'
import { parseFormBody } from '@/lib/parseCurl'
import type { RequestSnapshot } from '@/lib/requestChanges'
import { newBinaryRow, parseMultipartRows, partsToMultipartRows, serializeBinaryBody, serializeMultipartRows } from '@/lib/multipartBody'
import type { DraftSeedDefaults } from '@/lib/store'
import type { FormBodyRow, MultipartRow, RequestHeader } from '@/types/request'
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
  const parts = entry.request.multipart
  const binary = entry.request.binary
  const bodyMode = binary ? 'binary' : parts ? 'multipart' : contentType.includes('x-www-form-urlencoded') ? 'urlencoded' : defaultBodyMode(entry.request.body ?? '')

  const method = entry.method.toUpperCase()
  const validMethod = HTTP_METHODS.includes(method as HttpMethod) ? (method as HttpMethod) : 'GET'

  return {
    method: validMethod,
    url: path + (query ? `?${query}` : ''),
    headers: recordedHeaders,
    queryParams,
    pathParams: {},
    // An empty Bearer: it sends nothing until a token is typed, and is what the Auth tab's "My own token"
    // form opens on, so that choice never falls back to the endpoint's own auth.
    authType: 'bearer',
    authConfig: { type: 'bearer' },
    // A Form-data send opens as Form-data rows and a Binary send as the Binary body naming its file (the seed
    // reads its saved body as the rows).
    body: binary
      ? serializeBinaryBody([{ ...newBinaryRow(binary.fileName) }])
      : parts ? serializeMultipartRows(partsToMultipartRows(parts)) : entry.request.body ?? '',
    bodyMode,
    chainRules: [],
  }
}

/** The request parts a What changed comparison reads — a History tab's live state, or the recording. The
 *  parameters are read from the address (what Send appends), not from the Params rows, which only follow
 *  the address while the Params tab is open. */
export function requestSnapshotOf(parts: {
  method: string | null
  url: string
  pathParams: Record<string, string>
  headers: RequestHeader[]
  bodyMode: RequestSnapshot['bodyMode']
  body: string
  formRows: FormBodyRow[]
  urlencodedRows: FormBodyRow[]
  multipartRows: MultipartRow[]
}): RequestSnapshot {
  const { query } = splitUrl(parts.url)
  return {
    ...parts,
    queryParams: rawQueryPairs(query).filter((p) => p.key).map((p) => ({ key: p.key, value: p.value, enabled: true })),
  }
}

/** The recording as a What changed baseline: what `initDraft` holds for the tab on opening. */
export function buildHistoryBaseline(entry: JournalEntry): RequestSnapshot {
  const seed = buildHistoryDraftSeed(entry)
  const bodyMode = seed.bodyMode ?? 'form'
  const body = seed.body ?? ''
  return requestSnapshotOf({
    method: seed.method,
    url: seed.url,
    pathParams: {},
    headers: seed.headers ?? [],
    bodyMode,
    body,
    formRows: bodyMode === 'form' ? parseJsonBodyToFormRows(body) ?? [] : [],
    urlencodedRows: bodyMode === 'urlencoded' && body.trim()
      ? parseFormBody(body).filter((p) => p.key).map((p) => ({ id: crypto.randomUUID(), key: p.key, value: p.value, enabled: true }))
      : [],
    multipartRows: bodyMode === 'multipart' ? parseMultipartRows(body) ?? [] : [],
  })
}

/** The tab's own Send, as the strip tells it. */
export interface SentAgain {
  /** ISO time the request went out. */
  at: string
  sending: boolean
  /** The Send got no response. */
  failed: boolean
  /** What became of its History row; `null` while that is not known. */
  saved: 'pending' | 'saved' | 'failed' | null
  /** What it went out with: as recorded, or the current settings swapped in. */
  settings: 'recorded' | 'current'
}

function clockTime(date: Date): string {
  return date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false })
}

/** The facts about a recording, short: `10 Nov, 14:02 · Ana · Seller` (when, who sent it when a teammate has,
 *  and the login it was sent with). Nothing about whether it was sent again: that is `sentAgainOf`. */
export function recordedFacts(entry: JournalEntry): string {
  const date = new Date(entry.timestamp)
  const dayMonth = date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
  const parts = [`${dayMonth}, ${clockTime(date)}`]
  if (entry.senderName) parts.push(entry.senderName)
  if (entry.loginName) parts.push(entry.loginName)
  return parts.join(' · ')
}

/** What the tab's own Send came to, for the header's small chip: the chip's `label`, and the whole sentence
 *  (shown on hover and read by screen readers). `problem` is set when it got no response or its History row
 *  could not be saved. */
export function sentAgainOf(again: SentAgain): { label: string; detail: string; problem: boolean } {
  if (again.sending) return { label: 'Sending', detail: 'Sending again…', problem: false }
  const time = clockTime(new Date(again.at))
  const withSettings = again.settings === 'current' ? ' to the current environment' : ' as recorded'
  const saved = again.saved === 'saved' ? ' · saved to History' : again.saved === 'failed' ? ' · could not be saved to History' : ''
  const detail = `Sent again at ${time}${withSettings}${again.failed ? ', no response' : ''}${saved}`
  return { label: `Sent ${time}`, detail, problem: again.failed || again.saved === 'failed' }
}

function splitUrl(url: string): { path: string; query: string } {
  const hashIndex = url.indexOf('#')
  const withoutHash = hashIndex === -1 ? url : url.slice(0, hashIndex)
  const queryIndex = withoutHash.indexOf('?')
  return queryIndex === -1
    ? { path: withoutHash, query: '' }
    : { path: withoutHash.slice(0, queryIndex), query: withoutHash.slice(queryIndex + 1) }
}
