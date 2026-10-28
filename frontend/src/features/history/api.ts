import { apiFetch } from '@/lib/api'
import type { HistoryEntryKind, JournalEntry } from '@/types/execution'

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
  /** The login the request was sent with (ADR 039 §8); `null` on older rows. */
  auth_login_name?: string | null
  /** The member who sent it; `null` on older rows and after the member's account is deleted (removal from a project keeps the name). */
  sent_by?: string | null
  sent_by_name?: string | null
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
    kind: payload.kind,
    endpointName: null,
    endpointId: payload.endpoint_id,
    method: payload.method,
    url: payload.url,
    status: payload.response_status_code,
    durationMs: payload.duration_ms,
    timestamp: payload.created_at,
    ...(payload.auth_login_name ? { loginName: payload.auth_login_name } : {}),
    ...(payload.sent_by ? { senderId: payload.sent_by, senderName: payload.sent_by_name ?? null } : {}),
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
  /** The login the request was sent with, by name (ADR 039 §8); left out when it sent none. */
  auth_login_name?: string | null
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
