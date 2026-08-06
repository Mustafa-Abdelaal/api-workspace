import { arrayMove } from '@dnd-kit/sortable'
import { flattenJsonPaths, type FlattenedJsonPath } from '@/lib/jsonPath'
import type { HttpMethod } from '@/types/endpoint'
import type { ScenarioSuite, StepAssertionConfig, VariableExtractionRule } from '@/types/scenario'
import type { HeaderRowDraft } from '@/features/scenarios/components/StepHeaderRows'

const PER_THREAD_ASSERTION_TYPES = new Set(['status', 'field', 'arrayLength', 'schema'])
const COUNT_OPERATORS = new Set(['eq', 'lte', 'gte'])
const EXTRACT_SCOPES = new Set(['env', 'project', 'global'])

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

/** Structural-only shape check — matches `HasScenarioStepRules::scenarioStepExtractRules()`
 * on the backend. Each rule reads a JSON path out of the thread's response body into the
 * run's Shared Thread Variables pool (see `lib/scenarioVariables.ts`). */
export function parseExtractField(text: string): VariableExtractionRule[] | null | undefined {
  if (!text.trim()) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return undefined
  }
  if (!Array.isArray(parsed)) return undefined

  for (const item of parsed) {
    if (!isRecord(item) || typeof item.jsonPath !== 'string' || typeof item.variableKey !== 'string') {
      return undefined
    }
    if (item.scope !== undefined && (typeof item.scope !== 'string' || !EXTRACT_SCOPES.has(item.scope))) {
      return undefined
    }
  }

  return parsed as VariableExtractionRule[]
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
export const EXTRACT_ERROR_MESSAGE =
  'Invalid JSON — expected an array of { jsonPath, variableKey, scope? } rules (scope: env/project/global).'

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

/** Appends a `{ jsonPath, variableKey, scope: 'env' }` rule (derived from a suggestion chip)
 * into the Extract Variables textarea's JSON array — parses the current text (or starts a new
 * array), dedupes by `jsonPath`, and re-serializes pretty-printed to match `defaultForm`'s
 * existing `JSON.stringify(..., null, 2)` convention. */
export function insertExtractRule(extractText: string, path: string): string {
  const trimmedPath = path.trim()
  if (!trimmedPath) return extractText

  const existing = parseExtractField(extractText)
  const rules = Array.isArray(existing) ? existing : []
  if (rules.some((rule) => rule.jsonPath === trimmedPath)) return extractText

  const variableKey = trimmedPath.split('.').pop() || trimmedPath
  const next: VariableExtractionRule[] = [...rules, { jsonPath: trimmedPath, variableKey, scope: 'env' }]
  return JSON.stringify(next, null, 2)
}

/** Which raw-JSON fields the user has blurred at least once (Finding 3) — gates when an
 * inline validation error is shown, so a field doesn't flag invalid mid-keystroke on a
 * JSON object the user hasn't finished typing yet. Submit-time `stepParseError` stays the
 * safety net regardless of touched state. */
export interface StepFieldTouched {
  assertions: boolean
  extract: boolean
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
  extractText: string
  /** Empty string inherits the suite-level thread_count/delay_ms. */
  threadCountOverride: string
  delayMsOverride: string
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
    extractText: '',
    threadCountOverride: '',
    delayMsOverride: '',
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
      extractText: step.extract ? JSON.stringify(step.extract, null, 2) : '',
      threadCountOverride: step.thread_count != null ? String(step.thread_count) : '',
      delayMsOverride: step.delay_ms != null ? String(step.delay_ms) : '',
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
