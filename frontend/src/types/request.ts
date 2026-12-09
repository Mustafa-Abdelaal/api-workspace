import type { HttpMethod } from '@/types/endpoint'
import type { ResponseTimings } from '@/types/execution'

// ── Request Draft ─────────────────────────────────────────────────────────────

/**
 * A single HTTP header row in a per-tab request draft.
 * `id` is a stable UUID used as the React list key and as the mutation target
 * key for store actions — never mutate it.
 */
export interface RequestHeader {
  id: string
  key: string
  value: string
  enabled: boolean
}

/**
 * The full mutable state of a request that a developer is building in a
 * workspace tab before they hit Send. Keyed in the store by `tabId`.
 *
 * - `method`  overrides the endpoint's stored method for this execution.
 * - `url`     starts as the endpoint path but may be prefixed with a base URL.
 * - `headers` is the custom header list; only enabled rows with a non-empty key
 *   are included in the outbound fetch.
 * - `body`    is a raw string; callers are responsible for JSON validity checks.
 * - `multipart` is set only on a draft handed to `replaceDraft` that brings a Form-data body
 *   (a pasted cURL); the store moves it into the tab's rows.
 */
export interface RequestDraft {
  method: HttpMethod
  url: string
  headers: RequestHeader[]
  body: string
  multipart?: MultipartRow[]
  /** The Settings tab's "Wait up to N seconds": absent follows the saved endpoint, null is the default. */
  waitSeconds?: number | null
  /** The Binary body's row (names the file, never holds it); the tab opens in Binary. */
  binary?: MultipartRow
}

// ── Form Body Row ─────────────────────────────────────────────────────────────

/**
 * A single key-value row in the form-based body editor.
 * Rows with `enabled: false` are excluded from the serialized JSON on send.
 */
export interface FormBodyRow {
  id: string
  key: string
  value: string
  enabled: boolean
  /** Form rows only: `value` is a typed value (number, true/false, null, list or
   * object) written as text, and is sent as that type instead of as a string. */
  literal?: boolean
  /** Form rows only: the fields (Object) or items (List) of a typed row while they are
   * edited in place. `value` stays the JSON they send and is rewritten on every edit;
   * without `children` they are read from `value` (`formRowChildren`). */
  children?: FormBodyRow[]
  /** Form rows only: a source-managed endpoint's contract sample (ADR 038 §4) — the field's
   * example, default, generated sample (`sample_value`) or type placeholder, not a value the team saved. Shown muted and sent as
   * shown, but left out of a Save until someone edits the row, which clears it. */
  sample?: boolean
}

/**
 * A row of the Form-data body: a Text field (`value`) or a File field. A File row saves only its
 * `fileName` and `fileSize` for display; the file itself is picked per send and lives in
 * `lib/multipartFiles.ts` under the row's `id`, never in the store, a draft or the saved endpoint.
 */
export interface MultipartRow extends FormBodyRow {
  /** `binary` is the one file of the Binary body: kept beside the Form-data rows, with no key, so no Form-data code sends or saves it. */
  kind: 'text' | 'file' | 'binary'
  /** File rows: the name of the file last picked (or saved); empty before one was picked. */
  fileName?: string
  /** File rows: its size in bytes, known only while the file is picked in this session. */
  fileSize?: number
}

// ── Response Result ───────────────────────────────────────────────────────────

/**
 * The result of executing a request draft. Stored per-tab in the Zustand
 * store so the response persists when switching between tabs.
 *
 * When `status` is 0, the request could not be sent (network error / CORS).
 * `statusText` will hold the Error message in that case.
 */
export interface ResponseResult {
  status: number
  statusText: string
  headers: Record<string, string>
  body: string
  durationMs: number
  timings?: ResponseTimings
}
