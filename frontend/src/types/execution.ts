import type { HttpMethod } from '@/types/endpoint'

export type ExecutionStatus = 'idle' | 'loading' | 'success' | 'error'

export interface ExecutionRequest {
  method: HttpMethod | string
  url: string
  headers: Record<string, string>
  body: string | null
}

export interface ExecutionResponse {
  status: number
  statusText: string
  headers: Record<string, string>
  body: string
  durationMs: number
  /** An Example's saved response, shown before any Send: its time was never measured, so none is shown. */
  saved?: boolean
}

/** `oauth2_token` marks an OAuth2 token request recorded beside the request that needed it (ADR 026 §7). */
export type HistoryEntryKind = 'request' | 'oauth2_token'

export interface JournalEntry {
  id: string
  /** Absent on entries recorded before ADR 026 — read as `'request'`. */
  kind?: HistoryEntryKind
  endpointName: string | null
  endpointId: string | null
  method: string
  url: string
  status: number
  durationMs: number
  timestamp: string
  /** The login the request was sent with (ADR 039 §8); missing on rows saved before, and when it sent none. */
  loginName?: string | null
  /** Who sent it (UX-history-no-sender): the member's id and name; missing on rows saved before, and after the member's account is deleted (removal from a project keeps the name). */
  senderId?: string | null
  senderName?: string | null
  request: ExecutionRequest
  response: ExecutionResponse
}
