import type { HttpMethod } from '@/types/endpoint'

export type ExecutionStatus = 'idle' | 'loading' | 'success' | 'error'

/** One field of a Form-data send. A file part names the file and its size; the bytes are never part of
 * the request (so History and drafts can't hold them) and are read from `lib/multipartFiles.ts` under
 * `fileId` when the request is dispatched. */
export type ExecutionPart =
  | { name: string; kind: 'text'; value: string }
  | { name: string; kind: 'file'; fileId: string; fileName: string; size: number }

export interface ExecutionRequest {
  method: HttpMethod | string
  url: string
  headers: Record<string, string>
  body: string | null
  /** A Form-data send's fields, in order; `body` is `null` then and the sender sets the Content-Type with its boundary. */
  multipart?: ExecutionPart[]
  /** A Binary send's one file, named like a file part; `body` is `null` then. */
  binary?: ExecutionFile
}

/** The file of a Binary send; its bytes stay in `lib/multipartFiles.ts` under `fileId`. */
export interface ExecutionFile {
  fileId: string
  fileName: string
  size: number
}

/** Each phase's own share of the response time. `tls` is null for plain HTTP. */
export interface ResponseTimings {
  /** Time spent on the earlier hops of a followed redirect; absent on rows saved before it was reported, 0 without a redirect. */
  redirects?: number
  dns: number
  connect: number
  tls: number | null
  wait: number
  download: number
  /** A direct send's time outside the phases above, such as a CORS preflight; absent when they cover the response time. */
  other?: number
  /** Set on a breakdown read from the browser's own timing data (a direct send), not the Postboy server's. */
  direct?: true
}

export interface ExecutionResponse {
  status: number
  statusText: string
  headers: Record<string, string>
  body: string
  /** The response's own bytes, base64, for an image, PDF or other non-text body; `body` then holds a short note. Held in memory for Save only: never stored in history or an Example. */
  bodyBase64?: string
  durationMs: number
  /** Where the time went, in milliseconds; absent on rows saved before, on a direct send whose phases the browser hides, and on a saved Example. */
  timings?: ResponseTimings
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
