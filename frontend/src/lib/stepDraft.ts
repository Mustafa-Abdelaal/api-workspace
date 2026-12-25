import { arrayMove } from '@dnd-kit/sortable'
import { flattenJsonPaths, type FlattenedJsonPath } from '@/lib/jsonPath'
import { combineBaseAndPath } from '@/lib/urlUtils'
import { interpolate, resolveEffectiveBaseUrl } from '@/lib/interpolation'
import { pickPathParams } from '@/lib/urlTokens'
import { defaultBodyMode, formRowsToObject, parseJsonBodyToFormRows, serializeFormRowsToJson } from '@/lib/serializeBody'
import {
  binaryRowOf,
  newBinaryRow,
  parseBinaryBody,
  parseMultipartRows,
  serializeBinaryBody,
  serializeMultipartRows,
  textRowsFromFormRows,
} from '@/lib/multipartBody'
import { savedStepFileRows } from '@/lib/stepFileRows'
import type { AuthConfig } from '@/lib/authInjector'
import type { Endpoint, EndpointAuthType, HttpMethod } from '@/types/endpoint'
import type {
  FieldAssertion,
  PerThreadAssertion,
  ScenarioStepBody,
  ScenarioStepBodyMode,
  ScenarioStepPayload,
  ScenarioSuite,
  StatusDistributionRule,
  StepAssertionConfig,
  VariableExtractionRule,
  VariableExtractionScope,
} from '@/types/scenario'
import type { HeaderRowDraft } from '@/features/scenarios/components/StepHeaderRows'
import type { FormBodyRow, MultipartRow } from '@/types/request'
import type { VariableSuggestion } from '@/hooks/useAllVariableSuggestions'
import type { Field } from '@/types/field'
import { parseJsonExact } from '@/lib/parseJsonExact'

const PER_THREAD_ASSERTION_TYPES = new Set(['status', 'field', 'arrayLength', 'schema'])
const COUNT_OPERATORS = new Set(['eq', 'lte', 'gte'])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Structural-only shape check (type/operator enums, required sub-fields) — matches
 * `HasScenarioStepRules::scenarioStepAssertionRules()` on the backend so an invalid
 * shape is caught here instead of round-tripping a 422. No expression evaluation. */
export function parseAssertionsField(text: string): StepAssertionConfig | null | undefined {
  if (!text.trim()) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return undefined
  }
  if (!isRecord(parsed)) return undefined

  if (parsed.perThread !== undefined) {
    if (!Array.isArray(parsed.perThread)) return undefined
    for (const item of parsed.perThread) {
      if (!isRecord(item) || typeof item.type !== 'string' || !PER_THREAD_ASSERTION_TYPES.has(item.type)) {
        return undefined
      }
    }
  }

  if (parsed.batch !== undefined) {
    if (!Array.isArray(parsed.batch)) return undefined
    for (const item of parsed.batch) {
      if (!isRecord(item) || item.type !== 'statusDistribution') return undefined
      if (item.rules === undefined) continue
      if (!Array.isArray(item.rules)) return undefined
      for (const rule of item.rules) {
        if (!isRecord(rule) || typeof rule.status !== 'number' || !isRecord(rule.count)) return undefined
        if (typeof rule.count.operator !== 'string' || !COUNT_OPERATORS.has(rule.count.operator)) return undefined
        if (typeof rule.count.expected !== 'number') return undefined
      }
    }
  }

  return parsed as StepAssertionConfig
}

// ── Assertions row editor (Form mode, default — Raw/JSON is the secondary, opt-in mode) ──
// See docs/rules/postman-ui.md "Form-First Input Principle".

export type PerThreadAssertionType = 'status' | 'field' | 'arrayLength' | 'schema'

/** One per-thread assertion row. Every field is a raw string (row-editor state) —
 * only the fields relevant to `type` are rendered/used; the rest stay blank. */
export interface PerThreadRowDraft {
  id: string
  type: PerThreadAssertionType
  operator: string
  path: string
  expected: string
  resourceId: string
}

/** One batch "status distribution" rule row. */
export interface BatchRuleRowDraft {
  id: string
  status: string
  operator: 'eq' | 'lte' | 'gte'
  expected: string
}

export function newPerThreadRow(): PerThreadRowDraft {
  return { id: crypto.randomUUID(), type: 'status', operator: 'eq', path: '', expected: '', resourceId: '' }
}

export function newBatchRuleRow(): BatchRuleRowDraft {
  return { id: crypto.randomUUID(), status: '', operator: 'eq', expected: '' }
}

/** `field` assertions accept an arbitrary JSON `expected` value — try to parse the
 * typed text as JSON (so `true`/`42`/`"foo"` round-trip as their real types), falling
 * back to the raw string for plain unquoted text like `active`. */
function coerceExpectedValue(text: string): unknown {
  const trimmed = text.trim()
  try {
    return JSON.parse(trimmed)
  } catch {
    return trimmed
  }
}

/** Inverse of `coerceExpectedValue`, and it has to be exactly that: a string whose bare
 * text would re-parse as JSON (`"42"`, `"true"`, `"null"`, `"[1]"`) must be emitted
 * *quoted*, or a round trip through the form editor silently retypes it — stored `"42"`
 * came back as text `42` and re-saved as the number `42`, which `evaluatePerThreadAssertions`
 * then compares with strict `===` and fails forever (2026-08-17 audit F-O2). Plain text like
 * `active` is unambiguous and stays unquoted, so the row editor doesn't sprout quotes. */
function expectedValueToText(value: unknown): string {
  if (value === undefined) return ''
  if (typeof value !== 'string') return JSON.stringify(value)
  // The empty string has to be quoted too, or `assertionRowsToConfig`'s blank-row guard
  // drops the whole `expected` and the assertion silently starts comparing against
  // `undefined` — `eq ""` is a legitimate assertion.
  if (value === '') return '""'
  // Emit the bare string only when `coerceExpectedValue` gives it back unchanged;
  // otherwise quote it, which always round-trips (JSON.parse of a quoted string).
  return coerceExpectedValue(value) === value ? value : JSON.stringify(value)
}

/** Row drafts → `StepAssertionConfig`, dropping incomplete rows silently (a fixed-option
 * row editor can't produce a malformed shape, so there's no error path to surface here —
 * matches `extractRowsToRules`'s blank-row-drop precedent). `null` when nothing usable. */
export function assertionRowsToConfig(
  perThreadRows: PerThreadRowDraft[],
  batchRows: BatchRuleRowDraft[],
): StepAssertionConfig | null {
  const perThread: PerThreadAssertion[] = []
  for (const row of perThreadRows) {
    if (row.type === 'status') {
      const expected = Number(row.expected)
      if (!row.operator || row.expected.trim() === '' || Number.isNaN(expected)) continue
      perThread.push({ type: 'status', operator: row.operator as 'eq' | 'neq', expected })
    } else if (row.type === 'field') {
      const path = row.path.trim()
      if (!path || !row.operator) continue
      const assertion: FieldAssertion = { type: 'field', path, operator: row.operator as FieldAssertion['operator'] }
      if (row.operator !== 'exists' && row.expected.trim() !== '') {
        assertion.expected = coerceExpectedValue(row.expected)
      }
      perThread.push(assertion)
    } else if (row.type === 'arrayLength') {
      const path = row.path.trim()
      const expected = Number(row.expected)
      if (!path || !row.operator || row.expected.trim() === '' || Number.isNaN(expected)) continue
      perThread.push({ type: 'arrayLength', path, operator: row.operator as 'eq' | 'lte' | 'gte', expected })
    } else if (row.type === 'schema') {
      if (!row.resourceId) continue
      perThread.push({ type: 'schema', resourceId: row.resourceId })
    }
  }

  const rules: StatusDistributionRule[] = []
  for (const row of batchRows) {
    const status = Number(row.status)
    const expected = Number(row.expected)
    if (row.status.trim() === '' || row.expected.trim() === '' || Number.isNaN(status) || Number.isNaN(expected)) continue
    rules.push({ status, count: { operator: row.operator, expected } })
  }

  const config: StepAssertionConfig = {}
  if (perThread.length > 0) config.perThread = perThread
  if (rules.length > 0) config.batch = [{ type: 'statusDistribution', rules }]
  return Object.keys(config).length > 0 ? config : null
}

/** `StepAssertionConfig` → row drafts, for seeding the form editor from a loaded suite
 * or from a Raw→Form mode switch. Unrecognized shapes yield empty rows rather than
 * throwing — the Raw textarea remains the fallback for anything this can't represent. */
export function assertionsConfigToRows(config: StepAssertionConfig | null | undefined): {
  perThread: PerThreadRowDraft[]
  batch: BatchRuleRowDraft[]
} {
  const perThread = (config?.perThread ?? []).map((assertion): PerThreadRowDraft => {
    const base = { id: crypto.randomUUID(), type: assertion.type, operator: '', path: '', expected: '', resourceId: '' }
    switch (assertion.type) {
      case 'status':
        return { ...base, operator: assertion.operator, expected: String(assertion.expected) }
      case 'field':
        return { ...base, operator: assertion.operator, path: assertion.path, expected: expectedValueToText(assertion.expected) }
      case 'arrayLength':
        return { ...base, operator: assertion.operator, path: assertion.path, expected: String(assertion.expected) }
      case 'schema':
        return { ...base, resourceId: assertion.resourceId }
    }
  })

  const batch = (config?.batch?.[0]?.rules ?? []).map((rule): BatchRuleRowDraft => ({
    id: crypto.randomUUID(),
    status: String(rule.status),
    operator: rule.count.operator,
    expected: String(rule.count.expected),
  }))

  return { perThread, batch }
}

/** Raw JSON assertions text → row drafts, best-effort — mirrors `bodyTextToRows`.
 * Structurally invalid or unparseable text yields empty rows (Raw stays the fallback). */
export function assertionsTextToRows(text: string): { perThread: PerThreadRowDraft[]; batch: BatchRuleRowDraft[] } {
  const parsed = parseAssertionsField(text)
  if (!parsed) return { perThread: [], batch: [] }
  return assertionsConfigToRows(parsed)
}

/** Row drafts → pretty-printed JSON assertions text (or `''` when nothing usable). */
export function assertionRowsToText(perThreadRows: PerThreadRowDraft[], batchRows: BatchRuleRowDraft[]): string {
  const config = assertionRowsToConfig(perThreadRows, batchRows)
  return config ? JSON.stringify(config, null, 2) : ''
}

// ── Body row editor (Form mode, default — Raw/JSON is the secondary, opt-in mode) ──
// See docs/rules/postman-ui.md "Form-First Input Principle": no authoring surface
// in this app requires hand-typed JSON by default, scenario steps included.

/** The same row the request builder's Form editor uses, so a typed value (number, true/false,
 * list, object) is kept — see `FormBodyRow.literal`. */
export type StepBodyRowDraft = FormBodyRow

/** Raw JSON body text → row drafts, best-effort (an object's keys only — mirrors the main
 * request builder's FormBodyEditor/`setBodyMode` seeding behavior). */
export function bodyTextToRows(bodyText: string): StepBodyRowDraft[] {
  return parseJsonBodyToFormRows(bodyText) ?? []
}

/** Row drafts → pretty-printed JSON body text. Disabled/blank-key rows are dropped,
 * mirroring `headerRowsToRecord`. Empty when there's nothing enabled to serialize. */
export function bodyRowsToText(rows: StepBodyRowDraft[]): string {
  return serializeFormRowsToJson(rows)
}

/** The rows a step body shows when its Form tab is selected. Coming back from Raw, the text
 * wins when it was edited there (Form → Raw wrote the rows' own JSON, so unchanged text means
 * the rows are still right); text that isn't a JSON object, or rows that serialized to nothing,
 * leave the rows alone. Mirrors `setBodyMode` in the request builder. */
export function bodyRowsForForm(
  bodyMode: ScenarioStepBodyMode,
  bodyText: string,
  rows: StepBodyRowDraft[],
): StepBodyRowDraft[] {
  if (rows.length === 0) return bodyTextToRows(bodyText)
  const rowsJson = bodyRowsToText(rows)
  const editedInRaw = bodyMode === 'raw' && rowsJson !== '' && bodyText !== rowsJson
  return editedInRaw ? (parseJsonBodyToFormRows(bodyText) ?? rows) : rows
}

/** Accepts a JSON object *or* a JSON array (2026-08-17 audit F-O4 — a bulk endpoint's body is
 * legitimately `[{…},{…}]`, and there was previously no way to author that as a Workflow step).
 * The Form rows hold an object's keys, typed values included (`bodyTextToRows` returns `[]` for
 * an array body) — an array body is authored in Raw mode only. */
export function parseJsonField(text: string, label: string): ScenarioStepBody | null | undefined {
  if (!text.trim()) return null
  try {
    const parsed: unknown = JSON.parse(text)
    if (typeof parsed !== 'object' || parsed === null) {
      throw new Error(`${label} must be a JSON object or array`)
    }
    return parsed as ScenarioStepBody
  } catch {
    return undefined
  }
}

/** Whether a step's body is Form-data or Binary: rows with files, not JSON. */
export function isFileBodyMode(mode: ScenarioStepBodyMode): mode is 'multipart' | 'binary' {
  return mode === 'multipart' || mode === 'binary'
}

/** The draft change that switches a step to Form-data or Binary. Raw edits are read into the Fields
 * rows first; the Raw text itself is left alone, and is what Raw shows on the way back. A Form-data
 * list with no rows of its own starts with the Fields as Text rows, like the request builder's,
 * unless Raw holds a body the rows can't hold (they would carry a changed value). */
export function stepFileModePatch(
  step: Pick<StepDraft, 'bodyMode' | 'bodyRows' | 'bodyText' | 'multipartRows'>,
  mode: 'multipart' | 'binary',
): Partial<StepDraft> {
  const fromRaw = step.bodyMode === 'raw'
  const bodyRows = fromRaw ? bodyRowsForForm('raw', step.bodyText, step.bodyRows) : step.bodyRows
  const patch: Partial<StepDraft> = { bodyMode: mode, ...(fromRaw ? { bodyRows } : {}) }
  if (mode === 'binary') {
    if (!binaryRowOf(step.multipartRows)) patch.multipartRows = [...step.multipartRows, newBinaryRow()]
  } else if (!step.multipartRows.some((row) => row.kind !== 'binary') && !(step.bodyMode !== 'form' && bodyTextNeedsRaw(step.bodyText))) {
    patch.multipartRows = [...textRowsFromFormRows(bodyRows), ...step.multipartRows]
  }
  return patch
}

/** What picking an endpoint with a Form-data or Binary body copies into a step: its rows with their file
 * names (the file itself is chosen on the step), in place of any JSON body. `null` for any other body. */
export function endpointFileBodyPatch(
  endpoint: Pick<Endpoint, 'body' | 'body_mode'>,
): Pick<StepDraft, 'bodyMode' | 'bodyRows' | 'bodyText' | 'multipartRows'> | null {
  if (endpoint.body_mode !== 'multipart' && endpoint.body_mode !== 'binary') return null
  return {
    bodyMode: endpoint.body_mode,
    bodyRows: [],
    bodyText: '',
    multipartRows: endpoint.body_mode === 'multipart' ? (parseMultipartRows(endpoint.body) ?? []) : [parseBinaryBody(endpoint.body)],
  }
}

/** The body a step saves. In Form the rows are the body (no enabled, keyed row sends none),
 * so what the rows show is what Send, Save and the Run use, whatever the Raw text last held;
 * in Raw it is the text, `undefined` when that isn't a JSON object or array. A Form-data or
 * Binary body is its rows with file names only, never a file. */
export function stepRequestBody(
  step: Pick<StepDraft, 'bodyMode' | 'bodyRows' | 'bodyText' | 'multipartRows'>,
): ScenarioStepBody | null | undefined {
  if (isFileBodyMode(step.bodyMode)) {
    const saved = step.bodyMode === 'multipart' ? serializeMultipartRows(step.multipartRows) : serializeBinaryBody(step.multipartRows)
    return saved ? (JSON.parse(saved) as ScenarioStepBody) : null
  }
  if (step.bodyMode === 'form') {
    const object = formRowsToObject(step.bodyRows)
    return Object.keys(object).length > 0 ? object : null
  }
  return parseJsonField(step.bodyText, 'Body')
}

/** Whether Raw text is a body the Form rows can't hold exactly (a top-level list, `{}`, a value
 * the rows would round): valid JSON that `defaultBodyMode` keeps in Raw. Switching such a body
 * to Form would show no rows and send nothing, so it stays in Raw. Text that isn't valid JSON
 * yet returns `false` — the rows keep what they last held. */
export function bodyTextNeedsRaw(bodyText: string): boolean {
  if (!bodyText.trim()) return false
  try {
    JSON.parse(bodyText)
  } catch {
    return false
  }
  return defaultBodyMode(bodyText) === 'raw'
}

/** The request DTO's required fields a step's body leaves out or empty (`null`, blank text or
 * an empty list) — Laravel's `required` rule rejects each of these with a 422, so the step's
 * Send waits until they're filled. Only an object body (or none) is checked; a list has no fields. */
export function emptyRequiredBodyFields(
  body: ScenarioStepBody | null | undefined,
  fields: Pick<Field, 'name' | 'required'>[] | undefined,
): string[] {
  // Raw text that isn't JSON yet gets its own "must be valid JSON" message on Send.
  if (!fields || body === undefined || Array.isArray(body)) return []
  const object = body ?? {}
  return fields
    .filter((field) => field.required)
    .map((field) => field.name)
    .filter((name) => {
      const value = object[name]
      if (value === undefined || value === null) return true
      if (typeof value === 'string') return value.trim() === ''
      return Array.isArray(value) && value.length === 0
    })
}

// ── Query params (rows under the URL, like the request builder's Params tab) ──

/** A step URL's query string as rows, and the URL without it. No decoding, so a `{{variable}}`
 * survives the round trip (same rule as `ParamsEditor`). A URL with a `#fragment` is left whole. */
export function splitStepUrl(url: string): { url: string; queryRows: HeaderRowDraft[] } {
  const qIdx = url.indexOf('?')
  if (qIdx === -1 || url.includes('#')) return { url, queryRows: [] }
  const queryRows = url
    .slice(qIdx + 1)
    .split('&')
    .filter(Boolean)
    .map((pair) => {
      const eqIdx = pair.indexOf('=')
      return {
        id: crypto.randomUUID(),
        key: eqIdx === -1 ? pair : pair.slice(0, eqIdx),
        value: eqIdx === -1 ? '' : pair.slice(eqIdx + 1),
      }
    })
  return { url: url.slice(0, qIdx), queryRows }
}

/** The URL a step sends and saves: its URL with its keyed query rows appended (no encoding,
 * so `{{variable}}` tokens reach interpolation intact). */
export function stepRequestUrl(step: Pick<StepDraft, 'url' | 'queryRows'>): string {
  const url = step.url.trim()
  const qs = step.queryRows
    .filter((row) => row.key.trim())
    // A bare `?flag` (no `=`) stays bare, so a saved URL round-trips unchanged.
    .map((row) => (row.value === '' ? row.key.trim() : `${row.key.trim()}=${row.value}`))
    .join('&')
  if (!qs) return url
  return `${url}${url.includes('?') ? '&' : '?'}${qs}`
}

export function statusColorClass(status: number): string {
  if (status === 0) return 'text-muted-foreground'
  if (status < 300) return 'text-green-700 dark:text-green-400'
  if (status < 400) return 'text-blue-700 dark:text-blue-400'
  if (status < 500) return 'text-yellow-700 dark:text-yellow-400'
  return 'text-red-700 dark:text-red-400'
}

export const ASSERTIONS_ERROR_MESSAGE =
  'Invalid JSON — expected { perThread?: [...], batch?: [...] } matching the assertion rule shapes.'

export const BODY_ERROR_MESSAGE = 'Invalid JSON — body must be a JSON object.'

/** Result of sending a single step once, outside the suite's thread_count fan-out —
 * a read-only authoring aid (Finding 7). Never persisted as a ScenarioRun. */
export interface DryRunResult {
  status: 'sending' | 'done' | 'error'
  /** The fully-resolved URL actually dispatched (base URL combined + variables interpolated) —
   * shown alongside the result so an error can't be mistaken for one from a different endpoint,
   * and so a same-origin routing bug (a scheme-less path silently resolving against the app's
   * own dev server, e.g. Laravel's own 404 JSON) is visibly distinguishable from a real
   * response from the intended host. */
  requestUrl?: string
  responseStatus?: number
  durationMs?: number
  bodyPreview?: string
  /** Full, untruncated response body — sibling to `bodyPreview` (display-truncated to 200 chars).
   * Powers "insert from last run" jsonPath suggestions for the Extract Variables field (Finding 6). */
  responseBody?: string
  error?: string
}

/** Flattened jsonPath suggestions from a step's last dry run (Finding 7), for the Extract
 * Variables "insert from last run" chips (Finding 6) — static autocomplete is impossible
 * before a response shape exists, so this is the earliest point one's available. */
export function extractSuggestions(dryRun: DryRunResult | undefined): FlattenedJsonPath[] {
  if (!dryRun || dryRun.status !== 'done' || !dryRun.responseBody) return []
  let parsed: unknown
  try {
    parsed = parseJsonExact(dryRun.responseBody)
  } catch {
    return []
  }
  return flattenJsonPaths(parsed)
}

/** One row in the Extract Variables row editor (Finding 2/6 follow-up — replaces the raw-JSON
 * textarea `VariableExtractionRule[]` was previously hand-typed into). */
export interface ExtractRowDraft {
  id: string
  jsonPath: string
  variableKey: string
  scope: VariableExtractionScope
}

/** `VariableExtractionRule[]` (as persisted/loaded) → row-editor drafts. Missing/undefined
 * `scope` defaults to `'env'`, matching the wire shape's own documented default — a rule saved
 * before WF-06 keeps writing where it always did. */
export function extractRulesToRows(rules: VariableExtractionRule[] | null | undefined): ExtractRowDraft[] {
  if (!rules) return []
  return rules.map((rule) => ({
    id: crypto.randomUUID(),
    jsonPath: rule.jsonPath,
    variableKey: rule.variableKey,
    scope: rule.scope ?? 'env',
  }))
}

/** Row-editor drafts → `VariableExtractionRule[]` for the submit payload. Rows with a blank
 * `jsonPath` or `variableKey` are dropped silently (mirrors `headerRowsToRecord`'s blank-key
 * drop) — a row editor can't produce malformed JSON, so there's no error path to surface here. */
export function extractRowsToRules(rows: ExtractRowDraft[]): VariableExtractionRule[] | null {
  const rules: VariableExtractionRule[] = []
  for (const row of rows) {
    const jsonPath = row.jsonPath.trim()
    const variableKey = row.variableKey.trim()
    if (!jsonPath || !variableKey) continue
    rules.push({ jsonPath, variableKey, scope: row.scope })
  }
  return rules.length > 0 ? rules : null
}

/** Appends a `{ jsonPath, variableKey, scope: 'workflow' }` row (derived from a suggestion chip) —
 * dedupes by `jsonPath` against the existing rows. A typed-in name is workflow-local (WF-06). */
export function insertExtractRuleRow(rows: ExtractRowDraft[], path: string): ExtractRowDraft[] {
  const trimmedPath = path.trim()
  if (!trimmedPath) return rows
  if (rows.some((row) => row.jsonPath === trimmedPath)) return rows

  const variableKey = trimmedPath.split('.').pop() || trimmedPath
  return [...rows, { id: crypto.randomUUID(), jsonPath: trimmedPath, variableKey, scope: 'workflow' }]
}

/** The names `steps` extract into workflow scope (WF-06), in step order, without repeats. */
export function workflowVariableNames(steps: Array<{ extract: ExtractRowDraft[] }>): string[] {
  const names = new Set<string>()
  for (const step of steps) {
    for (const row of step.extract) {
      const key = row.variableKey.trim()
      if (key && row.scope === 'workflow') names.add(key)
    }
  }
  return [...names]
}

/** The `{{variable}}` suggestions step `index`'s fields offer (autocomplete and chips): the
 * workflow-local names *earlier* steps extract — matching the Run's pre-flight, where a later
 * step's extraction can't satisfy an earlier reference — ahead of `base`. Each carries the latest
 * value this workflow extracted (`workflowValues`), or '' until a step has run. A same-named
 * `base` entry is dropped: inside its workflow, a workflow-local value wins (WF-06). */
export function stepVariableSuggestions(
  steps: Array<{ extract: ExtractRowDraft[] }>,
  index: number,
  workflowValues: Record<string, string>,
  base: VariableSuggestion[],
): VariableSuggestion[] {
  const names = workflowVariableNames(steps.slice(0, index))
  if (names.length === 0) return base
  const local = new Set(names)
  return [
    ...names.map((key) => {
      if (key in workflowValues) return { key, value: workflowValues[key], scope: 'workflow' as const }
      // No Send or Run has produced it yet: the chip says which step sets it.
      const pendingStep = steps.findIndex((step) => step.extract.some((row) => row.scope === 'workflow' && row.variableKey.trim() === key)) + 1
      return { key, value: '', scope: 'workflow' as const, pendingStep }
    }),
    ...base.filter((suggestion) => !local.has(suggestion.key)),
  ]
}

/** Which raw-JSON fields the user has blurred at least once (Finding 3) — gates when an
 * inline validation error is shown, so a field doesn't flag invalid mid-keystroke on a
 * JSON object the user hasn't finished typing yet. Submit-time `stepParseError` stays the
 * safety net regardless of touched state. Extract is no longer raw JSON (Finding 2/6
 * follow-up row editor), so it has nothing to touch-validate. Body joined this set in the
 * Concurrency Regression Audit follow-up (Finding 12) — it previously only validated on submit. */
export interface StepFieldTouched {
  assertions: boolean
  body: boolean
}

export interface StepDraft {
  key: string
  /** 'endpoint' (default, primary path) shows the EndpointPicker; 'custom' (secondary, explicit
   * opt-in) keeps the freeform URL input for cases with no saved Endpoint. */
  mode: 'endpoint' | 'custom'
  endpointId: string | null
  /** The member whose local-only endpoint the saved step is bound to (ADR 037 §6.3); cleared when
   *  the step is re-bound or switched to a custom request. */
  endpointPrivateTo: string | null
  /** `METHOD /path` of the endpoint sync deleted while the saved step was bound to it, and who
   *  dismissed the note about it, when (ADR 037 §6.4). Cleared when the step is bound again. */
  detachedFrom: string | null
  detachedDismissedBy: string | null
  detachedDismissedAt: string | null
  label: string
  method: HttpMethod
  url: string
  headers: HeaderRowDraft[]
  /** The URL's query params as rows (`url` holds the URL without them); joined back by
   * `stepRequestUrl` for Send, Save and the Run. */
  queryRows: HeaderRowDraft[]
  /** Values for the url's `:name` path params, keyed by name. Keys no longer in the url are
   * dropped on save (`pickPathParams`). */
  pathParams: Record<string, string>
  /** 'form' (default, primary path) shows the key/value row editor; 'raw' (secondary,
   * explicit opt-in) keeps the freeform JSON textarea for power users; 'multipart' and
   * 'binary' are Form-data and Binary, whose rows are `multipartRows`. */
  bodyMode: ScenarioStepBodyMode
  bodyRows: StepBodyRowDraft[]
  bodyText: string
  /** The Form-data rows and the one Binary row, as an endpoint tab holds them. A picked file is
   * found under its row's id (`lib/multipartFiles.ts`). */
  multipartRows: MultipartRow[]
  /** 'form' (default, primary path) shows the per-thread/batch rule row editor; 'raw'
   * (secondary, explicit opt-in) keeps the freeform JSON textarea for power users. */
  assertionsMode: 'form' | 'raw'
  perThreadRows: PerThreadRowDraft[]
  batchRows: BatchRuleRowDraft[]
  assertionsText: string
  extract: ExtractRowDraft[]
  /** Empty string inherits the suite-level thread_count/delay_ms. */
  threadCountOverride: string
  delayMsOverride: string
  /** When `false`, this step's failure doesn't fail the run or block downstream steps
   * (Phase 6.2 P1-11). Defaults to `true`. */
  blocking: boolean
  /** `false` skips this step in runs (UX-workflow-postman-runner-parity). Defaults to `true`. */
  enabled: boolean
  /** Snapshot of the selected Endpoint's own auth at pick-time (or a manual override) —
   * `'none'` sends no auth headers. Re-picking an Endpoint refreshes this, same as
   * headers/body. Defaults to `'none'` for brand-new steps and custom-mode steps. */
  authType: EndpointAuthType
  authConfig: AuthConfig | null
  /** "Run as" (ADR 039 §7): the login `Inherit` sends for this step; `null` follows the runner's active
   * login in the step's area. Only saved while `authType` is `inherit`. */
  authLoginId: string | null
}

export interface FormState {
  name: string
  description: string
  thread_count: string
  delay_ms: string
  steps: StepDraft[]
}

export function recordToHeaderRows(headers: Record<string, string> | null | undefined): HeaderRowDraft[] {
  if (!headers) return []
  return Object.entries(headers).map(([key, value]) => ({ id: crypto.randomUUID(), key, value }))
}

export function headerRowsToRecord(rows: HeaderRowDraft[]): Record<string, string> {
  const record: Record<string, string> = {}
  for (const row of rows) {
    const key = row.key.trim()
    if (!key) continue
    record[key] = row.value
  }
  return record
}

/** A brand-new step. Its Body and Assertions start in Form (CLAUDE.md Rule 14); Raw is the
 * user's switch to make on that step. */
export function newStepDraft(): StepDraft {
  return {
    key: crypto.randomUUID(),
    mode: 'endpoint',
    endpointId: null,
    endpointPrivateTo: null,
    detachedFrom: null,
    detachedDismissedBy: null,
    detachedDismissedAt: null,
    label: '',
    method: 'GET',
    url: '',
    headers: [],
    queryRows: [],
    pathParams: {},
    bodyMode: 'form',
    bodyRows: [],
    bodyText: '',
    multipartRows: [],
    assertionsMode: 'form',
    perThreadRows: [],
    batchRows: [],
    assertionsText: '',
    extract: [],
    threadCountOverride: '',
    delayMsOverride: '',
    blocking: true,
    enabled: true,
    authType: 'none',
    authConfig: null,
    authLoginId: null,
  }
}

/** A saved step's body as the draft holds it. A JSON body the Form rows can't hold (an array, a
 * value they'd round) would be dropped or changed on the next save in Form mode, so it opens in
 * Raw; every other JSON body opens in Form, whatever mode was stored. */
function savedStepBodyDraft(
  step: ScenarioSuite['steps'][number],
): Pick<StepDraft, 'bodyMode' | 'bodyRows' | 'bodyText' | 'multipartRows'> {
  if (step.body_mode === 'multipart' || step.body_mode === 'binary') {
    return { bodyMode: step.body_mode, bodyRows: [], bodyText: '', multipartRows: savedStepFileRows(step) }
  }
  const text = step.body ? JSON.stringify(step.body) : ''
  return {
    bodyMode: defaultBodyMode(text),
    bodyRows: bodyTextToRows(text),
    bodyText: step.body ? JSON.stringify(step.body, null, 2) : '',
    multipartRows: [],
  }
}

export function defaultForm(suite?: ScenarioSuite): FormState {
  return {
    name: suite?.name ?? '',
    description: suite?.description ?? '',
    thread_count: String(suite?.thread_count ?? 1),
    delay_ms: String(suite?.delay_ms ?? 0),
    steps: (suite?.steps ?? []).map((step) => ({
      ...savedStepBodyDraft(step),
      key: step.id,
      mode: step.endpoint_id ? 'endpoint' : 'custom',
      endpointId: step.endpoint_id,
      endpointPrivateTo: step.endpoint_private_to,
      detachedFrom: step.detached_from ?? null,
      detachedDismissedBy: step.detached_dismissed_by_name ?? null,
      detachedDismissedAt: step.detached_dismissed_at ?? null,
      label: step.label,
      method: step.method,
      ...splitStepUrl(step.url),
      headers: recordToHeaderRows(step.headers),
      pathParams: pickPathParams(step.url, step.path_params) ?? {},
      assertionsMode: 'form',
      perThreadRows: assertionsConfigToRows(step.assertions).perThread,
      batchRows: assertionsConfigToRows(step.assertions).batch,
      assertionsText: step.assertions ? JSON.stringify(step.assertions, null, 2) : '',
      extract: extractRulesToRows(step.extract),
      threadCountOverride: step.thread_count != null ? String(step.thread_count) : '',
      delayMsOverride: step.delay_ms != null ? String(step.delay_ms) : '',
      blocking: step.blocking,
      enabled: step.enabled ?? true,
      authType: step.auth_type ?? 'none',
      authConfig: step.auth_config ?? null,
      authLoginId: step.auth_login_id ?? null,
    })),
  }
}

/** Pure reorder used by the step list's `DndContext.onDragEnd` (Finding 4). No-ops when
 * either key is unknown or the drop target is the dragged item itself. */
export function reorderSteps(steps: StepDraft[], activeKey: string, overKey: string): StepDraft[] {
  if (activeKey === overKey) return steps
  const oldIndex = steps.findIndex((s) => s.key === activeKey)
  const newIndex = steps.findIndex((s) => s.key === overKey)
  if (oldIndex === -1 || newIndex === -1) return steps
  return arrayMove(steps, oldIndex, newIndex)
}

export type ScenarioSuiteTemplateKey = 'race-single-endpoint' | 'login-setup-race'

export interface ScenarioSuiteTemplate {
  key: ScenarioSuiteTemplateKey
  label: string
  /** Shorter button text for the sidebar's empty Workflows state. */
  shortLabel: string
  description: string
}

/** §19/§21 Feature Opportunity Matrix "starter Workflow templates" — a new suite is never a
 * blank page. Templates can only pre-seed *structure* (step count, labels, thread-count
 * presets), never a real Endpoint binding, since no endpoint can be assumed to exist in an
 * arbitrary project — every seeded step stays in the default `'endpoint'` mode so the
 * EndpointPicker is the very next thing the user interacts with. */
export const SCENARIO_SUITE_TEMPLATES: ScenarioSuiteTemplate[] = [
  {
    key: 'race-single-endpoint',
    label: 'Race a single endpoint',
    shortLabel: 'Race one endpoint',
    description: 'One step at a high thread count — pick the endpoint you want to hammer.',
  },
  {
    key: 'login-setup-race',
    label: 'Login → setup → race',
    shortLabel: 'Login → setup → race',
    description: 'A 1-thread setup step, then a high-thread-count step to race.',
  },
]

/** Seeds a brand-new suite's name/thread_count/steps from a starter template. Only meaningful
 * in create mode — applied on top of whatever `defaultForm()` already produced. */
export function applyScenarioSuiteTemplate(
  form: FormState,
  templateKey: ScenarioSuiteTemplateKey,
): FormState {
  if (templateKey === 'race-single-endpoint') {
    const raceStep = newStepDraft()
    raceStep.label = 'Race target'
    return { ...form, name: form.name || 'Race a single endpoint', thread_count: '20', steps: [raceStep] }
  }

  const setupStep = newStepDraft()
  setupStep.label = 'Setup: Login'
  setupStep.threadCountOverride = '1'
  const raceStep = newStepDraft()
  raceStep.label = 'Race: target endpoint'
  raceStep.threadCountOverride = '20'
  return { ...form, name: form.name || 'Login → setup → race', thread_count: '1', steps: [setupStep, raceStep] }
}

/** A step stores a one-time snapshot of its bound Endpoint's method/path/auth (taken at pick
 * time, `handleEndpointSelect`) — this deliberately never auto-syncs (Finding 12/P2-11's own
 * DOD: informational only, no re-pick, no auto-sync). This compares that snapshot against the
 * endpoint's *current* live state, so a since-changed endpoint can be flagged without altering
 * the step. An endpoint step stores the endpoint's path, never a host: the Base URL is resolved
 * at run time from the run's environment (UX-workflow-step-host-frozen), so a step picked before
 * that, with a host baked in, reads as a URL divergence (see `frozenStepHost`). Custom-mode steps
 * (no live `endpoint` reference) never diverge — there's nothing to compare against. */
export function stepEndpointDivergence(step: StepDraft, endpoint: Endpoint | undefined): string[] {
  if (!endpoint) return []
  const diverged: string[] = []
  if (step.method !== endpoint.method) diverged.push('method')
  // The query string lives in the step's Query Params rows, so only the URL before it compares.
  if (step.url !== splitStepUrl(endpoint.path).url) diverged.push('URL')
  if (step.authType !== endpoint.auth_type) diverged.push('auth')
  return diverged
}

/** What a step URL is resolved against: the project's Base URL and the run's scope list
 * (`useWorkflowUrlContext`). */
export interface StepUrlContext {
  projectBaseUrl: string
  scopes: Array<Record<string, string>>
}

/** What a step's URL resolves to — what the step card and the Run plan show. Decides the host
 * exactly as `buildExecutionRequest` does: a URL that is absolute *after* variable substitution
 * (`{{apiHost}}/users`) keeps its own host, anything else gets the Base URL resolved from the
 * same scopes in front. The path keeps its `{{variables}}` as written, so no value is shown. */
export function resolvedStepUrl(url: string, context: StepUrlContext): string {
  if (!url || /^https?:\/\//.test(interpolate(url, context.scopes))) return url
  const base = resolveEffectiveBaseUrl(context.projectBaseUrl, context.scopes)
  return base ? combineBaseAndPath(base, url) : url
}

/** The environment Base URL baked into the front of an endpoint step's URL — a step picked
 * before endpoint steps stored their path. `bases` are the Base URLs resolved for the project's
 * environments (`useEnvironmentBaseUrls`, no trailing slash); the longest match wins. `null`
 * when the step isn't bound, its endpoint's own path is absolute, or no base matches. */
export function frozenStepHost(step: StepDraft, endpoint: Endpoint | undefined, bases: string[]): string | null {
  if (step.mode !== 'endpoint' || !endpoint || /^https?:\/\//i.test(endpoint.path)) return null
  let match: string | null = null
  for (const base of bases) {
    if ((step.url === base || step.url.startsWith(`${base}/`)) && (match === null || base.length > match.length)) {
      match = base
    }
  }
  return match
}

/** The URL a step with a frozen `host` stores once the host is taken off: the endpoint's own
 * path when the step was picked from it under that host, else the rest of the URL after it. */
export function unfreezeStepUrl(stepUrl: string, host: string, endpoint: Endpoint): string {
  const endpointUrl = splitStepUrl(endpoint.path).url
  if (splitStepUrl(combineBaseAndPath(host, endpoint.path)).url === stepUrl) return endpointUrl
  const rest = stepUrl.slice(host.length)
  return rest.startsWith('/') ? rest : `/${rest}`
}

export interface SuitePayload {
  name: string
  description: string | null
  thread_count: number
  delay_ms: number
  steps: ScenarioStepPayload[]
}

/** The request body a save sends for `form`, or the reason it can't be built yet (a step body
 * or assertions that aren't valid JSON). The one place that turns the editor's draft into the
 * saved shape: Save uses it, and so does the unsaved-changes check (comparing the draft's
 * payload with the saved workflow's, so row ids and view state never count as edits). */
export function buildSuitePayload(form: FormState): { payload: SuitePayload } | { error: string; stepKey: string } {
  const steps: ScenarioStepPayload[] = []
  for (const [index, step] of form.steps.entries()) {
    const headers = headerRowsToRecord(step.headers)
    const body = stepRequestBody(step)
    if (body === undefined) {
      return { error: `Step ${index + 1} ("${step.label || 'untitled'}"): body must be valid JSON.`, stepKey: step.key }
    }
    // A Form-mode rule row with its value left empty would be dropped silently, so Save stops here.
    if (
      step.assertionsMode === 'form' &&
      (step.perThreadRows.some((row) => assertionRowsToConfig([row], []) === null) ||
        step.batchRows.some((row) => assertionRowsToConfig([], [row]) === null))
    ) {
      return { error: `Step ${index + 1} ("${step.label || 'untitled'}"): fill in or remove the empty rule.`, stepKey: step.key }
    }
    const assertions = parseAssertionsField(step.assertionsText)
    if (assertions === undefined) {
      return {
        error: `Step ${index + 1} ("${step.label || 'untitled'}"): assertions must be valid JSON matching the perThread/batch shape.`,
        stepKey: step.key,
      }
    }
    steps.push({
      // A detached step names the saved step it was, so the server keeps its marker (ADR 037 §6.4).
      ...(step.detachedFrom ? { id: step.key } : {}),
      endpoint_id: step.mode === 'endpoint' ? step.endpointId : null,
      label: step.label.trim(),
      method: step.method,
      url: stepRequestUrl(step),
      path_params: pickPathParams(step.url, step.pathParams),
      headers,
      body,
      // Only a file body names its mode: a JSON body's Fields/Raw switch lasts for the open tab.
      ...(isFileBodyMode(step.bodyMode) ? { body_mode: step.bodyMode } : {}),
      assertions,
      extract: extractRowsToRules(step.extract),
      thread_count: step.threadCountOverride.trim() ? Number(step.threadCountOverride) : null,
      delay_ms: step.delayMsOverride.trim() ? Number(step.delayMsOverride) : null,
      blocking: step.blocking,
      enabled: step.enabled,
      auth_type: step.authType,
      auth_config:
        step.authType === 'none' || step.authType === 'inherit'
          ? null
          : { ...step.authConfig, type: step.authType as AuthConfig['type'] },
      // Only `Inherit` reads a login; any other auth is the step's own.
      auth_login_id: step.authType === 'inherit' ? step.authLoginId : null,
      sort_order: index,
    })
  }
  return {
    payload: {
      name: form.name.trim(),
      description: form.description.trim() || null,
      thread_count: Number(form.thread_count) || 1,
      delay_ms: Number(form.delay_ms) || 0,
      steps,
    },
  }
}

/** JSON with object keys sorted at every level (array order kept). The saved workflow comes
 * back from MySQL `json` columns with its object keys reordered, so a plain stringify would
 * call a clean save "changed". */
function stableStringify(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v,
  )
}

/** `form` with every saved File row and Binary body showing its saved file name. Such a row keeps its id,
 * and a picked file is held under that id, so a Run of the saved workflow already sends the newly picked
 * file: the name alone is not a change the Run misses. A new row has a new id and is left as it is. */
export function withSavedFileNames(form: FormState, suite: ScenarioSuite): FormState {
  const saved = new Map(defaultForm(suite).steps.flatMap((s) => s.multipartRows).map((row) => [row.id, row.fileName]))
  return {
    ...form,
    steps: form.steps.map((step) => ({
      ...step,
      multipartRows: step.multipartRows.map((row) => (saved.has(row.id) ? { ...row, fileName: saved.get(row.id) } : row)),
    })),
  }
}

/** True when `form` differs from what is saved (`suite`, or an empty new workflow when
 * undefined). A draft that cannot even be built (invalid JSON in a step) counts as changed. */
export function hasUnsavedSuiteChanges(form: FormState, suite: ScenarioSuite | undefined): boolean {
  const draft = buildSuitePayload(form)
  if ('error' in draft) return true
  const saved = buildSuitePayload(defaultForm(suite))
  if ('error' in saved) return true
  return stableStringify(draft.payload) !== stableStringify(saved.payload)
}

/** True when `form` (a new, never-saved workflow's draft) still equals what opening it fresh
 * gives: blank, or seeded from `template`. Lets "New workflow" reuse an untouched tab. */
export function isUntouchedNewSuite(form: FormState, template?: ScenarioSuiteTemplateKey): boolean {
  const fresh = template ? applyScenarioSuiteTemplate(defaultForm(undefined), template) : defaultForm(undefined)
  const draft = buildSuitePayload(form)
  const seed = buildSuitePayload(fresh)
  if ('error' in draft || 'error' in seed) return false
  return stableStringify(draft.payload) === stableStringify(seed.payload)
}
