import { apiFetch } from '@/lib/api'
import type { JournalEntry } from '@/types/execution'

/** `oauth2_token` marks an OAuth2 token request recorded beside the request that needed it (ADR 026 §7). */
export type HistoryEntryKind = 'request' | 'oauth2_token'

interface RequestHistoryEntryPayload {
  id: string
  endpoint_id: string
  kind: HistoryEntryKind
  method: string
  url: string
  request_headers: Record<string, string> | null
  request_body: string | null
  response_status_code: number
  response_headers: Record<string, string> | null
  response_body: string | null
  duration_ms: number
  created_at: string
}

interface RequestHistoryEntryResponse {
  data: RequestHistoryEntryPayload
}

interface RequestHistoryEntryListResponse {
  data: RequestHistoryEntryPayload[]
}

function toJournalEntry(payload: RequestHistoryEntryPayload): JournalEntry {
  return {
    id: payload.id,
    endpointName: null,
    endpointId: payload.endpoint_id,
    method: payload.method,
    url: payload.url,
    status: payload.response_status_code,
    durationMs: payload.duration_ms,
    timestamp: payload.created_at,
    request: {
      method: payload.method,
      url: payload.url,
      headers: payload.request_headers ?? {},
      body: payload.request_body,
    },
    response: {
      status: payload.response_status_code,
      statusText: '',
      headers: payload.response_headers ?? {},
      body: payload.response_body ?? '',
      durationMs: payload.duration_ms,
    },
  }
}

export async function listRequestHistory(endpointId: string): Promise<JournalEntry[]> {
  const res = await apiFetch<RequestHistoryEntryListResponse>(`/endpoints/${endpointId}/history`)
  return res.data.map(toJournalEntry)
}

export interface CreateRequestHistoryEntryPayload {
  kind?: HistoryEntryKind
  method: string
  url: string
  request_headers: Record<string, string> | null
  request_body: string | null
  response_status_code: number
  response_headers: Record<string, string> | null
  response_body: string | null
  duration_ms: number
}

export async function createRequestHistoryEntry(
  endpointId: string,
  payload: CreateRequestHistoryEntryPayload,
): Promise<JournalEntry> {
  const res = await apiFetch<RequestHistoryEntryResponse>(`/endpoints/${endpointId}/history`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  return toJournalEntry(res.data)
}

export async function clearRequestHistory(endpointId: string): Promise<void> {
  await apiFetch<void>(`/endpoints/${endpointId}/history`, { method: 'DELETE' })
}
