import { arrayMove } from '@dnd-kit/sortable'
import { flattenJsonPaths, type FlattenedJsonPath } from '@/lib/jsonPath'
import type { AuthConfig } from '@/lib/authInjector'
import type { EndpointAuthType, HttpMethod } from '@/types/endpoint'
import type {
  ScenarioSuite,
  StepAssertionConfig,
  VariableExtractionRule,
  VariableExtractionScope,
} from '@/types/scenario'
import type { HeaderRowDraft } from '@/features/scenarios/components/StepHeaderRows'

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

export function parseJsonField(text: string, label: string): Record<string, unknown> | null | undefined {
  if (!text.trim()) return null
  try {
    const parsed: unknown = JSON.parse(text)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new Error(`${label} must be a JSON object`)
    }
    return parsed as Record<string, unknown>
  } catch {
    return undefined
  }
}

export function statusColorClass(status: number): string {
  if (status === 0) return 'text-muted-foreground'
  if (status < 300) return 'text-green-400'
  if (status < 400) return 'text-blue-400'
  if (status < 500) return 'text-yellow-400'
  return 'text-red-400'
}

export const ASSERTIONS_ERROR_MESSAGE =
  'Invalid JSON — expected { perThread?: [...], batch?: [...] } matching the assertion rule shapes.'

export const BODY_ERROR_MESSAGE = 'Invalid JSON — body must be a JSON object.'

/** Result of sending a single step once, outside the suite's thread_count fan-out —
 * a read-only authoring aid (Finding 7). Never persisted as a ScenarioRun. */
export interface DryRunResult {
  status: 'sending' | 'done' | 'error'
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
    parsed = JSON.parse(dryRun.responseBody)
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
 * `scope` defaults to `'env'`, matching the wire shape's own documented default. */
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

/** Appends a `{ jsonPath, variableKey, scope: 'env' }` row (derived from a suggestion chip) —
 * dedupes by `jsonPath` against the existing rows. */
export function insertExtractRuleRow(rows: ExtractRowDraft[], path: string): ExtractRowDraft[] {
  const trimmedPath = path.trim()
  if (!trimmedPath) return rows
  if (rows.some((row) => row.jsonPath === trimmedPath)) return rows

  const variableKey = trimmedPath.split('.').pop() || trimmedPath
  return [...rows, { id: crypto.randomUUID(), jsonPath: trimmedPath, variableKey, scope: 'env' }]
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
  label: string
  method: HttpMethod
  url: string
  headers: HeaderRowDraft[]
  bodyText: string
  assertionsText: string
  extract: ExtractRowDraft[]
  /** Empty string inherits the suite-level thread_count/delay_ms. */
  threadCountOverride: string
  delayMsOverride: string
  /** Snapshot of the selected Endpoint's own auth at pick-time (or a manual override) —
   * `'none'` sends no auth headers. Re-picking an Endpoint refreshes this, same as
   * headers/body. Defaults to `'none'` for brand-new steps and custom-mode steps. */
  authType: EndpointAuthType
  authConfig: AuthConfig | null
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

export function newStepDraft(): StepDraft {
  return {
    key: crypto.randomUUID(),
    mode: 'endpoint',
    endpointId: null,
    label: '',
    method: 'GET',
    url: '',
    headers: [],
    bodyText: '',
    assertionsText: '',
    extract: [],
    threadCountOverride: '',
    delayMsOverride: '',
    authType: 'none',
    authConfig: null,
  }
}

export function defaultForm(suite?: ScenarioSuite): FormState {
  return {
    name: suite?.name ?? '',
    description: suite?.description ?? '',
    thread_count: String(suite?.thread_count ?? 1),
    delay_ms: String(suite?.delay_ms ?? 0),
    steps: (suite?.steps ?? []).map((step) => ({
      key: step.id,
      mode: step.endpoint_id ? 'endpoint' : 'custom',
      endpointId: step.endpoint_id,
      label: step.label,
      method: step.method,
      url: step.url,
      headers: recordToHeaderRows(step.headers),
      bodyText: step.body ? JSON.stringify(step.body, null, 2) : '',
      assertionsText: step.assertions ? JSON.stringify(step.assertions, null, 2) : '',
      extract: extractRulesToRows(step.extract),
      threadCountOverride: step.thread_count != null ? String(step.thread_count) : '',
      delayMsOverride: step.delay_ms != null ? String(step.delay_ms) : '',
      authType: step.auth_type ?? 'none',
      authConfig: step.auth_config ?? null,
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
