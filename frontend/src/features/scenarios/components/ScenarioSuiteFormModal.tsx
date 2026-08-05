import { useEffect, useMemo, useState } from 'react'
import { Plus, Trash2, Send, Loader2 } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { ApiError } from '@/lib/api'
import { cn } from '@/lib/utils'
import { combineBaseAndPath } from '@/lib/urlUtils'
import { EndpointPicker } from '@/features/scenarios/components/EndpointPicker'
import { StepHeaderRows, type HeaderRowDraft } from '@/features/scenarios/components/StepHeaderRows'
import { JsonBodyEditor } from '@/features/request/components/JsonBodyEditor'
import { useProjectList } from '@/features/projects/queries/useProjectList'
import { listExamples } from '@/features/examples/api'
import { exampleListQueryKey } from '@/features/examples/queries/useExampleMutations'
import { dispatch } from '@/lib/requestDispatcher'
import { interpolate, buildVariableMap } from '@/lib/interpolation'
import { useUIStore } from '@/lib/store'
import { useEnvironmentVariableList } from '@/features/variables/queries/useEnvironments'
import { useProjectVariableList } from '@/features/variables/queries/useProjectVariables'
import type { VariableSuggestion } from '@/hooks/useAllVariableSuggestions'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { HTTP_METHODS, BODY_METHODS } from '@/lib/constants'
import {
  useCreateScenarioSuite,
  useUpdateScenarioSuite,
} from '@/features/scenarios/queries/useScenarioSuiteMutations'
import type { Endpoint, HttpMethod } from '@/types/endpoint'
import type {
  ScenarioSuite,
  ScenarioStepPayload,
  StepAssertionConfig,
  VariableExtractionRule,
} from '@/types/scenario'

const PER_THREAD_ASSERTION_TYPES = new Set(['status', 'field', 'arrayLength', 'schema'])
const COUNT_OPERATORS = new Set(['eq', 'lte', 'gte'])
const EXTRACT_SCOPES = new Set(['env', 'project', 'global'])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Structural-only shape check (type/operator enums, required sub-fields) — matches
 * `HasScenarioStepRules::scenarioStepAssertionRules()` on the backend so an invalid
 * shape is caught here instead of round-tripping a 422. No expression evaluation. */
function parseAssertionsField(text: string): StepAssertionConfig | null | undefined {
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
function parseExtractField(text: string): VariableExtractionRule[] | null | undefined {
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

function statusColorClass(status: number): string {
  if (status === 0) return 'text-muted-foreground'
  if (status < 300) return 'text-green-400'
  if (status < 400) return 'text-blue-400'
  if (status < 500) return 'text-yellow-400'
  return 'text-red-400'
}

/** Result of sending a single step once, outside the suite's thread_count fan-out —
 * a read-only authoring aid (Finding 7). Never persisted as a ScenarioRun. */
interface DryRunResult {
  status: 'sending' | 'done' | 'error'
  responseStatus?: number
  durationMs?: number
  bodyPreview?: string
  error?: string
}

/** Which raw-JSON fields the user has blurred at least once (Finding 3) — gates when an
 * inline validation error is shown, so a field doesn't flag invalid mid-keystroke on a
 * JSON object the user hasn't finished typing yet. Submit-time `stepParseError` stays the
 * safety net regardless of touched state. */
interface StepFieldTouched {
  assertions: boolean
  extract: boolean
}

const ASSERTIONS_ERROR_MESSAGE =
  'Invalid JSON — expected { perThread?: [...], batch?: [...] } matching the assertion rule shapes.'
const EXTRACT_ERROR_MESSAGE =
  'Invalid JSON — expected an array of { jsonPath, variableKey, scope? } rules (scope: env/project/global).'

interface ScenarioSuiteFormModalProps {
  projectId: string
  /** Undefined = create mode; provided = edit mode. */
  suite?: ScenarioSuite
  open: boolean
  onOpenChange: (open: boolean) => void
}

interface StepDraft {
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

interface FormState {
  name: string
  description: string
  thread_count: string
  delay_ms: string
  steps: StepDraft[]
}

function recordToHeaderRows(headers: Record<string, string> | null | undefined): HeaderRowDraft[] {
  if (!headers) return []
  return Object.entries(headers).map(([key, value]) => ({ id: crypto.randomUUID(), key, value }))
}

function headerRowsToRecord(rows: HeaderRowDraft[]): Record<string, string> {
  const record: Record<string, string> = {}
  for (const row of rows) {
    const key = row.key.trim()
    if (!key) continue
    record[key] = row.value
  }
  return record
}

function newStepDraft(): StepDraft {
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

function defaultForm(suite?: ScenarioSuite): FormState {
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

export function ScenarioSuiteFormModal({
  projectId,
  suite,
  open,
  onOpenChange,
}: ScenarioSuiteFormModalProps) {
  const isEditMode = !!suite
  const [form, setForm] = useState<FormState>(() => defaultForm(suite))
  const [stepParseError, setStepParseError] = useState<string | null>(null)
  const [dryRunResults, setDryRunResults] = useState<Record<string, DryRunResult>>({})
  const [fieldTouched, setFieldTouched] = useState<Record<string, StepFieldTouched>>({})

  const createSuite = useCreateScenarioSuite(projectId)
  const updateSuite = useUpdateScenarioSuite(projectId)
  const queryClient = useQueryClient()
  const { data: projects } = useProjectList()
  const project = projects?.find((p) => p.id === projectId)

  const activeEnvironmentId = useUIStore((s) => s.activeEnvironmentId)
  const globalVariables = useUIStore((s) => s.globalVariables)
  const { data: envVarRows = [] } = useEnvironmentVariableList(activeEnvironmentId)
  const { data: projectVarRows = [] } = useProjectVariableList(projectId)

  // Built from this suite's own project/environment fetches above, not `useAllVariableSuggestions()` —
  // that hook reads `useUIStore.selectedProjectId` (the open tab's project), which can differ from this
  // suite's fixed `projectId` (the same mismatch Finding 8's persistence fix deliberately avoided).
  const headerSuggestions = useMemo<VariableSuggestion[]>(() => {
    const seen = new Set<string>()
    const suggestions: VariableSuggestion[] = []
    for (const v of envVarRows) {
      const key = v.key.trim()
      if (!key || seen.has(key)) continue
      seen.add(key)
      suggestions.push({ key, value: v.value ?? '', scope: 'env' })
    }
    for (const v of projectVarRows) {
      const key = v.key.trim()
      if (!key || seen.has(key)) continue
      seen.add(key)
      suggestions.push({ key, value: v.value ?? '', scope: 'project' })
    }
    for (const v of globalVariables) {
      const key = v.key.trim()
      if (!key || seen.has(key)) continue
      seen.add(key)
      suggestions.push({ key, value: v.value, scope: 'global' })
    }
    return suggestions
  }, [envVarRows, projectVarRows, globalVariables])

  useEffect(() => {
    if (open) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setForm(defaultForm(suite))
      setStepParseError(null)
      setDryRunResults({})
      setFieldTouched({})
      createSuite.reset()
      updateSuite.reset()
    }
    // stable mutation refs — safe to omit
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, suite])

  const mutation = isEditMode ? updateSuite : createSuite

  const errorMessage = mutation.isError
    ? mutation.error instanceof ApiError
      ? (mutation.error.payload.errors?.name?.[0] ?? mutation.error.payload.message)
      : 'An unexpected error occurred'
    : null

  function updateStep(key: string, patch: Partial<StepDraft>) {
    setForm((s) => ({ ...s, steps: s.steps.map((step) => (step.key === key ? { ...step, ...patch } : step)) }))
  }

  function addStep() {
    setForm((s) => ({ ...s, steps: [...s.steps, newStepDraft()] }))
  }

  function removeStep(key: string) {
    setForm((s) => ({ ...s, steps: s.steps.filter((step) => step.key !== key) }))
  }

  function toggleStepMode(key: string) {
    setForm((s) => ({
      ...s,
      steps: s.steps.map((step) =>
        step.key === key
          ? { ...step, mode: step.mode === 'endpoint' ? 'custom' : 'endpoint', endpointId: null }
          : step,
      ),
    }))
  }

  function touchField(key: string, field: keyof StepFieldTouched) {
    setFieldTouched((t) => {
      const current: StepFieldTouched = t[key] ?? { assertions: false, extract: false }
      return { ...t, [key]: { ...current, [field]: true } }
    })
  }

  async function handleEndpointSelect(key: string, endpoint: Endpoint) {
    const url = combineBaseAndPath(project?.base_url ?? '', endpoint.path)
    updateStep(key, {
      endpointId: endpoint.id,
      method: endpoint.method,
      url,
      label: form.steps.find((s) => s.key === key)?.label.trim() || endpoint.name || endpoint.path,
    })

    try {
      const examples = await queryClient.fetchQuery({
        queryKey: exampleListQueryKey(endpoint.id),
        queryFn: () => listExamples(endpoint.id),
      })
      const defaultExample = [...examples].sort((a, b) => a.order - b.order)[0]
      if (defaultExample) {
        updateStep(key, {
          headers: recordToHeaderRows(defaultExample.request_headers),
          bodyText: defaultExample.request_body ? JSON.stringify(defaultExample.request_body, null, 2) : '',
        })
      }
    } catch {
      // Best-effort prefill — the picked endpoint/url/method above are already applied either way.
    }
  }

  async function handleDryRun(step: StepDraft) {
    const headers = headerRowsToRecord(step.headers)
    const body = parseJsonField(step.bodyText, 'Body')
    if (body === undefined) {
      setDryRunResults((r) => ({ ...r, [step.key]: { status: 'error', error: 'Body must be valid JSON.' } }))
      return
    }

    setDryRunResults((r) => ({ ...r, [step.key]: { status: 'sending' } }))

    // Same scope set useRunScenarioSuite.ts builds per-step — no Shared Thread Variables
    // pool here, since nothing in this suite has run yet.
    const envScope = buildVariableMap(envVarRows.map((v) => ({ key: v.key, value: v.value ?? '' })))
    const projectScope = buildVariableMap(projectVarRows.map((v) => ({ key: v.key, value: v.value ?? '' })))
    const globalScope = buildVariableMap(globalVariables)
    const scopes = [envScope, projectScope, globalScope]

    const headersOut: Record<string, string> = {}
    for (const [key, value] of Object.entries(headers)) {
      headersOut[key] = interpolate(value, scopes)
    }
    const rawBody = BODY_METHODS.has(step.method) && body ? JSON.stringify(body) : null
    const bodyOut = rawBody ? interpolate(rawBody, scopes) : null
    if (bodyOut) {
      headersOut['Content-Type'] = 'application/json'
    }
    const url = interpolate(step.url.trim(), scopes)

    const result = await dispatch({ method: step.method, url, headers: headersOut, body: bodyOut })

    setDryRunResults((r) => ({
      ...r,
      [step.key]:
        result.response.status === 0
          ? { status: 'error', error: result.response.statusText }
          : {
              status: 'done',
              responseStatus: result.response.status,
              durationMs: result.response.durationMs,
              bodyPreview:
                result.response.body.length > 200
                  ? `${result.response.body.slice(0, 200)}…`
                  : result.response.body,
            },
    }))
  }

  function parseJsonField(text: string, label: string): Record<string, unknown> | null | undefined {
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

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setStepParseError(null)
    const trimmedName = form.name.trim()
    if (!trimmedName) return

    const steps: ScenarioStepPayload[] = []
    for (const [index, step] of form.steps.entries()) {
      const headers = headerRowsToRecord(step.headers)
      const body = parseJsonField(step.bodyText, 'Body')
      if (body === undefined) {
        setStepParseError(`Step ${index + 1} ("${step.label || 'untitled'}"): body must be valid JSON.`)
        return
      }
      const assertions = parseAssertionsField(step.assertionsText)
      if (assertions === undefined) {
        setStepParseError(
          `Step ${index + 1} ("${step.label || 'untitled'}"): assertions must be valid JSON matching the perThread/batch shape.`,
        )
        return
      }
      const extract = parseExtractField(step.extractText)
      if (extract === undefined) {
        setStepParseError(
          `Step ${index + 1} ("${step.label || 'untitled'}"): extract must be a JSON array of { jsonPath, variableKey, scope? } rules, with scope one of env/project/global.`,
        )
        return
      }
      steps.push({
        endpoint_id: step.mode === 'endpoint' ? step.endpointId : null,
        label: step.label.trim(),
        method: step.method,
        url: step.url.trim(),
        headers,
        body,
        assertions,
        extract,
        thread_count: step.threadCountOverride.trim() ? Number(step.threadCountOverride) : null,
        delay_ms: step.delayMsOverride.trim() ? Number(step.delayMsOverride) : null,
        sort_order: index,
      })
    }

    const payload = {
      name: trimmedName,
      description: form.description.trim() || null,
      thread_count: Number(form.thread_count) || 1,
      delay_ms: Number(form.delay_ms) || 0,
      steps,
    }

    if (isEditMode && suite) {
      updateSuite.mutate({ id: suite.id, payload }, { onSuccess: () => onOpenChange(false) })
    } else {
      createSuite.mutate(payload, { onSuccess: () => onOpenChange(false) })
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-sm font-medium">
            {isEditMode ? 'Edit Scenario Suite' : 'New Scenario Suite'}
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4 pt-1">
          <div className="flex gap-2 items-end">
            <div className="flex flex-col gap-1.5 flex-1">
              <Label htmlFor="suite-name" className="text-xs text-muted-foreground">
                Suite name
              </Label>
              <Input
                id="suite-name"
                className="h-8 text-xs"
                placeholder="Coupon Race"
                value={form.name}
                onChange={(e) => setForm((s) => ({ ...s, name: e.target.value }))}
                disabled={mutation.isPending}
              />
            </div>
            <div className="flex flex-col gap-1.5 flex-1">
              <Label htmlFor="suite-description" className="text-xs text-muted-foreground">
                Description <span className="text-muted-foreground/60">(optional)</span>
              </Label>
              <Input
                id="suite-description"
                className="h-8 text-xs"
                placeholder="Tests duplicate coupon redemption"
                value={form.description}
                onChange={(e) => setForm((s) => ({ ...s, description: e.target.value }))}
                disabled={mutation.isPending}
              />
            </div>
          </div>

          <div className="flex gap-2">
            <div className="flex flex-col gap-1.5 w-32">
              <Label htmlFor="suite-thread-count" className="text-xs text-muted-foreground">
                Thread count
              </Label>
              <Input
                id="suite-thread-count"
                type="number"
                min={1}
                max={50}
                className="h-8 text-xs"
                value={form.thread_count}
                onChange={(e) => setForm((s) => ({ ...s, thread_count: e.target.value }))}
                disabled={mutation.isPending}
              />
            </div>
            <div className="flex flex-col gap-1.5 w-32">
              <Label htmlFor="suite-delay-ms" className="text-xs text-muted-foreground">
                Delay (ms)
              </Label>
              <Input
                id="suite-delay-ms"
                type="number"
                min={0}
                className="h-8 text-xs"
                value={form.delay_ms}
                onChange={(e) => setForm((s) => ({ ...s, delay_ms: e.target.value }))}
                disabled={mutation.isPending}
              />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide">
                Steps
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs"
                onClick={addStep}
                disabled={mutation.isPending}
              >
                <Plus size={12} className="mr-1" />
                Add step
              </Button>
            </div>

            {form.steps.length === 0 && (
              <p className="text-xs text-muted-foreground/60">No steps yet — add at least one request to run.</p>
            )}

            {form.steps.map((step, index) => {
              const dryRun = dryRunResults[step.key]
              const touched = fieldTouched[step.key]
              const assertionsInvalid =
                step.assertionsText.trim() !== '' && parseAssertionsField(step.assertionsText) === undefined
              const extractInvalid =
                step.extractText.trim() !== '' && parseExtractField(step.extractText) === undefined
              return (
              <div key={step.key} className="flex flex-col gap-2 p-2 rounded-sm border border-border/50">
                <div className="flex gap-2 items-center">
                  <span className="text-[10px] text-muted-foreground/60 w-4 shrink-0">{index + 1}</span>
                  <Input
                    className="h-7 text-xs flex-1"
                    placeholder="Label"
                    value={step.label}
                    onChange={(e) => updateStep(step.key, { label: e.target.value })}
                    disabled={mutation.isPending}
                  />
                  {step.mode === 'endpoint' ? (
                    <EndpointPicker
                      projectId={projectId}
                      value={step.endpointId}
                      onSelect={(endpoint) => void handleEndpointSelect(step.key, endpoint)}
                      disabled={mutation.isPending}
                    />
                  ) : (
                    <>
                      <Select
                        value={step.method}
                        onValueChange={(v) => updateStep(step.key, { method: v as HttpMethod })}
                      >
                        <SelectTrigger size="sm" className="h-7 w-24 text-xs font-mono" aria-label={`Step ${index + 1} method`}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {HTTP_METHODS.map((m) => (
                            <SelectItem key={m} value={m} className="text-xs font-mono">
                              {m}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Input
                        className="h-7 text-xs font-mono flex-[2]"
                        placeholder="https://api.example.com/path"
                        value={step.url}
                        onChange={(e) => updateStep(step.key, { url: e.target.value })}
                        disabled={mutation.isPending}
                      />
                    </>
                  )}
                  <button
                    type="button"
                    className="text-muted-foreground hover:text-foreground p-0.5 rounded-sm shrink-0 disabled:opacity-40"
                    onClick={() => void handleDryRun(step)}
                    aria-label={`Send step ${index + 1}`}
                    disabled={mutation.isPending || dryRun?.status === 'sending' || !step.url.trim()}
                  >
                    {dryRun?.status === 'sending' ? (
                      <Loader2 size={12} className="animate-spin" />
                    ) : (
                      <Send size={12} />
                    )}
                  </button>
                  <button
                    type="button"
                    className="text-muted-foreground hover:text-red-400 p-0.5 rounded-sm shrink-0"
                    onClick={() => removeStep(step.key)}
                    aria-label={`Remove step ${index + 1}`}
                    disabled={mutation.isPending}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
                <div className="flex gap-2 items-center">
                  <span className="text-[10px] text-muted-foreground/60 w-4 shrink-0" />
                  <button
                    type="button"
                    className="text-[10px] text-muted-foreground/60 hover:text-foreground underline underline-offset-2 shrink-0"
                    onClick={() => toggleStepMode(step.key)}
                    disabled={mutation.isPending}
                  >
                    {step.mode === 'endpoint' ? 'Use custom URL instead' : 'Pick an existing endpoint instead'}
                  </button>
                  {step.mode === 'endpoint' && step.url && (
                    <span className="text-[10px] font-mono text-muted-foreground/50 truncate">
                      {step.method} {step.url}
                    </span>
                  )}
                </div>
                <div className="flex gap-2 items-center">
                  <span className="text-[10px] text-muted-foreground/60 w-4 shrink-0" />
                  <div className="flex flex-col gap-1 w-28">
                    <Label
                      htmlFor={`step-${step.key}-thread-count`}
                      className="text-[10px] text-muted-foreground/60"
                    >
                      Threads (opt.)
                    </Label>
                    <Input
                      id={`step-${step.key}-thread-count`}
                      type="number"
                      min={1}
                      max={50}
                      className="h-6 text-[11px]"
                      placeholder={`suite: ${form.thread_count}`}
                      value={step.threadCountOverride}
                      onChange={(e) => updateStep(step.key, { threadCountOverride: e.target.value })}
                      disabled={mutation.isPending}
                    />
                  </div>
                  <div className="flex flex-col gap-1 w-28">
                    <Label
                      htmlFor={`step-${step.key}-delay-ms`}
                      className="text-[10px] text-muted-foreground/60"
                    >
                      Delay ms (opt.)
                    </Label>
                    <Input
                      id={`step-${step.key}-delay-ms`}
                      type="number"
                      min={0}
                      className="h-6 text-[11px]"
                      placeholder={`suite: ${form.delay_ms}`}
                      value={step.delayMsOverride}
                      onChange={(e) => updateStep(step.key, { delayMsOverride: e.target.value })}
                      disabled={mutation.isPending}
                    />
                  </div>
                  <p className="text-[10px] text-muted-foreground/50 leading-tight">
                    Overrides the suite-wide thread count/delay for just this step — use to run setup steps once
                    and race only this one.
                  </p>
                </div>
                <div className="flex gap-2">
                  <div className="flex flex-col gap-1 flex-1">
                    <Label className="text-[10px] text-muted-foreground/60">Headers (optional)</Label>
                    <StepHeaderRows
                      headers={step.headers}
                      onChange={(headers) => updateStep(step.key, { headers })}
                      suggestions={headerSuggestions}
                      disabled={mutation.isPending}
                    />
                  </div>
                  <div className="flex flex-col gap-1 flex-1">
                    <Label className="text-[10px] text-muted-foreground/60">Body (JSON, optional)</Label>
                    <JsonBodyEditor
                      value={step.bodyText}
                      onChange={(value) => updateStep(step.key, { bodyText: value })}
                      isInvalid={parseJsonField(step.bodyText, 'Body') === undefined}
                      placeholder={'{ "code": "SAVE10" }'}
                    />
                  </div>
                </div>
                <div className="flex flex-col gap-1">
                  <Label className="text-[10px] text-muted-foreground/60">Assertions (JSON, optional)</Label>
                  <Textarea
                    className={cn(
                      'h-20 text-xs font-mono resize-none',
                      touched?.assertions &&
                        assertionsInvalid &&
                        'border-amber-400/50 focus-visible:border-amber-400/50 focus-visible:ring-amber-400/50',
                    )}
                    placeholder={
                      '{ "perThread": [{ "type": "status", "operator": "eq", "expected": 201 }],\n  "batch": [{ "type": "statusDistribution", "rules": [\n    { "status": 201, "count": { "operator": "eq", "expected": 1 } },\n    { "status": 422, "count": { "operator": "eq", "expected": 49 } }\n  ]}] }'
                    }
                    value={step.assertionsText}
                    onChange={(e) => updateStep(step.key, { assertionsText: e.target.value })}
                    onBlur={() => touchField(step.key, 'assertions')}
                    disabled={mutation.isPending}
                  />
                  {touched?.assertions && assertionsInvalid && (
                    <p className="text-[10px] text-amber-500 leading-tight">{ASSERTIONS_ERROR_MESSAGE}</p>
                  )}
                </div>
                <div className="flex flex-col gap-1">
                  <Label className="text-[10px] text-muted-foreground/60">
                    Extract Variables (JSON, optional) — <code>scope</code> is <code>env</code>/<code>project</code>/
                    <code>global</code>, defaults to <code>env</code>
                  </Label>
                  <Textarea
                    className={cn(
                      'h-14 text-xs font-mono resize-none',
                      touched?.extract &&
                        extractInvalid &&
                        'border-amber-400/50 focus-visible:border-amber-400/50 focus-visible:ring-amber-400/50',
                    )}
                    placeholder={
                      '[{ "jsonPath": "data.token", "variableKey": "couponToken", "scope": "env" }]'
                    }
                    value={step.extractText}
                    onChange={(e) => updateStep(step.key, { extractText: e.target.value })}
                    onBlur={() => touchField(step.key, 'extract')}
                    disabled={mutation.isPending}
                  />
                  {touched?.extract && extractInvalid && (
                    <p className="text-[10px] text-amber-500 leading-tight">{EXTRACT_ERROR_MESSAGE}</p>
                  )}
                </div>
                {dryRun && (
                  <div className="flex items-start gap-2 text-[10px] font-mono" role="status">
                    {dryRun.status === 'sending' ? (
                      <span className="text-muted-foreground">Sending…</span>
                    ) : dryRun.status === 'error' ? (
                      <span className="text-red-400">{dryRun.error}</span>
                    ) : (
                      <>
                        <span className={statusColorClass(dryRun.responseStatus ?? 0)}>
                          {dryRun.responseStatus}
                        </span>
                        <span className="text-muted-foreground shrink-0">{dryRun.durationMs}ms</span>
                        <span className="text-muted-foreground/70 truncate">{dryRun.bodyPreview}</span>
                      </>
                    )}
                  </div>
                )}
              </div>
              )
            })}
          </div>

          {stepParseError && (
            <p className="text-xs text-red-600 dark:text-red-400 leading-tight" role="alert">
              {stepParseError}
            </p>
          )}
          {errorMessage && (
            <p className="text-xs text-red-600 dark:text-red-400 leading-tight" role="alert">
              {errorMessage}
            </p>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 text-xs"
              onClick={() => onOpenChange(false)}
              disabled={mutation.isPending}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              className="h-7 text-xs"
              disabled={mutation.isPending || !form.name.trim()}
            >
              {mutation.isPending ? 'Saving…' : isEditMode ? 'Save' : 'Create'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
