import { useEffect, useMemo, useRef, useState } from 'react'
import { Plus } from 'lucide-react'
import {
  DndContext,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { useQueryClient } from '@tanstack/react-query'
import { ApiError } from '@/lib/api'
import { combineBaseAndPath, appendQueryParams } from '@/lib/urlUtils'
import { ScenarioStepCard } from '@/features/scenarios/components/ScenarioStepCard'
import { useProjectList } from '@/features/projects/queries/useProjectList'
import { useProjectDefaultHeaders } from '@/features/projects/queries/useProjectDefaultHeaders'
import { listExamples } from '@/features/examples/api'
import { exampleListQueryKey } from '@/features/examples/queries/useExampleMutations'
import { getDTOForEndpoint } from '@/features/dtos/api'
import { dtoQueryKey } from '@/features/dtos/queries/useDTOQuery'
import { listFieldsForDTO } from '@/features/fields/api'
import { fieldListForDTOQueryKey } from '@/features/fields/queries/useFieldList'
import { dispatch } from '@/lib/requestDispatcher'
import { interpolate, buildVariableMap, resolveEffectiveBaseUrl } from '@/lib/interpolation'
import { resolveRequestAuthHeaders, resolveRequestAuthQueryParams } from '@/lib/authInjector'
import type { AuthConfig } from '@/lib/authInjector'
import { dedupeProjectDefaultHeaders, setHeader, normalizeHeaderKey } from '@/lib/headerDedupe'
import { useUIStore } from '@/lib/store'
import { useGoverningEnvironment } from '@/hooks/useGoverningEnvironment'
import { useEnvironmentVariableList, useUpsertEnvironmentVariable } from '@/features/variables/queries/useEnvironments'
import { useProjectVariableList, useUpsertProjectVariable } from '@/features/variables/queries/useProjectVariables'
import { extractVariables } from '@/lib/scenarioVariables'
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
import { BODY_METHODS } from '@/lib/constants'
import {
  useCreateScenarioSuite,
  useUpdateScenarioSuite,
} from '@/features/scenarios/queries/useScenarioSuiteMutations'
import {
  type StepDraft,
  type StepFieldTouched,
  type DryRunResult,
  parseAssertionsField,
  extractRowsToRules,
  parseJsonField,
  recordToHeaderRows,
  headerRowsToRecord,
  bodyTextToRows,
  bodyRowsToText,
  newStepDraft,
  defaultForm,
  reorderSteps,
} from '@/lib/stepDraft'
import type { Endpoint } from '@/types/endpoint'
import type { ScenarioSuite, ScenarioStepPayload } from '@/types/scenario'

interface ScenarioSuiteFormModalProps {
  projectId: string
  /** Undefined = create mode; provided = edit mode. */
  suite?: ScenarioSuite
  open: boolean
  onOpenChange: (open: boolean) => void
  /** P1-14 — "Add to Workflow" cross-link from an Endpoint's Contract tab. Create mode only:
   * seeds one step bound to this Endpoint via the same `handleEndpointSelect` path the manual
   * EndpointPicker already uses, so prefill (method/URL/auth/headers/body) is identical. */
  initialEndpoint?: Endpoint
}

export function ScenarioSuiteFormModal({
  projectId,
  suite,
  open,
  onOpenChange,
  initialEndpoint,
}: ScenarioSuiteFormModalProps) {
  const isEditMode = !!suite
  const [form, setForm] = useState(() => defaultForm(suite))
  const [stepParseError, setStepParseError] = useState<string | null>(null)
  const [dryRunResults, setDryRunResults] = useState<Record<string, DryRunResult>>({})
  const [fieldTouched, setFieldTouched] = useState<Record<string, StepFieldTouched>>({})
  const [collapsedKeys, setCollapsedKeys] = useState<Set<string>>(new Set())
  const [noExampleHint, setNoExampleHint] = useState<Record<string, boolean>>({})

  const createSuite = useCreateScenarioSuite(projectId)
  const updateSuite = useUpdateScenarioSuite(projectId)
  const queryClient = useQueryClient()
  const { data: projects } = useProjectList()
  const project = projects?.find((p) => p.id === projectId)
  const { data: projectDefaultHeaders = [] } = useProjectDefaultHeaders(projectId)

  // Resolved against this suite's own fixed `projectId`, not the raw global
  // `activeEnvironmentId` — the same fix already applied to the real run in
  // useRunScenarioSuite.ts (F-V3); the dry-run preview was the one path still on the
  // raw store value, so it could resolve variables against whatever project happened
  // to be focused in the sidebar rather than the suite's own project.
  const { environmentId: activeEnvironmentId } = useGoverningEnvironment(projectId)
  const globalVariables = useUIStore((s) => s.globalVariables)
  const upsertGlobalVariable = useUIStore((s) => s.upsertGlobalVariable)
  const defaultStepBodyMode = useUIStore((s) => s.defaultStepBodyMode)
  const defaultStepAssertionsMode = useUIStore((s) => s.defaultStepAssertionsMode)
  const setDefaultStepBodyMode = useUIStore((s) => s.setDefaultStepBodyMode)
  const setDefaultStepAssertionsMode = useUIStore((s) => s.setDefaultStepAssertionsMode)
  const { data: envVarRows = [] } = useEnvironmentVariableList(activeEnvironmentId)
  const { data: projectVarRows = [] } = useProjectVariableList(projectId)
  const upsertEnvVariable = useUpsertEnvironmentVariable(activeEnvironmentId)
  const upsertProjectVariable = useUpsertProjectVariable(projectId)

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))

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

  // Base URL resolution mirrors useExecuteRequest.ts — project.base_url is interpolated
  // like any other template, so an active environment's `baseUrl` variable fills in its
  // embedded `{{baseUrl}}` placeholder rather than replacing the whole template. Lifted
  // out of `handleEndpointSelect` so P2-11's staleness check can reuse the exact same
  // resolution without duplicating it per step render.
  const effectiveBase = useMemo(() => {
    const envScope = buildVariableMap(envVarRows.map((v) => ({ key: v.key, value: v.value ?? '' })))
    const projectScope = buildVariableMap(projectVarRows.map((v) => ({ key: v.key, value: v.value ?? '' })))
    const globalScope = buildVariableMap(globalVariables)
    return resolveEffectiveBaseUrl(project?.base_url ?? '', [envScope, projectScope, globalScope])
  }, [envVarRows, projectVarRows, globalVariables, project])

  useEffect(() => {
    if (open) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setForm(defaultForm(suite))
      setStepParseError(null)
      setDryRunResults({})
      setFieldTouched({})
      setCollapsedKeys(new Set())
      setNoExampleHint({})
      createSuite.reset()
      updateSuite.reset()
    }
    // stable mutation refs — safe to omit
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, suite])

  // P1-14 — seed-once guard for `initialEndpoint`; reset whenever the dialog closes. The effect
  // that actually seeds is declared below, after `handleEndpointSelect`'s own declaration.
  const seededInitialEndpointRef = useRef(false)
  useEffect(() => {
    if (!open) {
      seededInitialEndpointRef.current = false
    }
  }, [open])

  const mutation = isEditMode ? updateSuite : createSuite

  const errorMessage = mutation.isError
    ? mutation.error instanceof ApiError
      ? (mutation.error.payload.errors?.name?.[0] ?? mutation.error.payload.message)
      : 'An unexpected error occurred'
    : null

  function updateStep(key: string, patch: Partial<StepDraft>) {
    setForm((s) => ({ ...s, steps: s.steps.map((step) => (step.key === key ? { ...step, ...patch } : step)) }))
    // Finding F-04 — remember the user's last-chosen Form/Raw mode so the next new step
    // (in this or any other suite, same session) seeds from it instead of always 'form'.
    if (patch.bodyMode) setDefaultStepBodyMode(patch.bodyMode)
    if (patch.assertionsMode) setDefaultStepAssertionsMode(patch.assertionsMode)
  }

  function addStep() {
    setForm((s) => ({ ...s, steps: [...s.steps, newStepDraft(defaultStepBodyMode, defaultStepAssertionsMode)] }))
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
      const current: StepFieldTouched = t[key] ?? { assertions: false, body: false }
      return { ...t, [key]: { ...current, [field]: true } }
    })
  }

  function toggleCollapsed(key: string) {
    setCollapsedKeys((prev) => {
      const next = new Set(prev)
      if (next.has(key)) {
        next.delete(key)
      } else {
        next.add(key)
      }
      return next
    })
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event
    if (!over) return
    setForm((s) => ({ ...s, steps: reorderSteps(s.steps, active.id as string, over.id as string) }))
  }

  async function handleEndpointSelect(key: string, endpoint: Endpoint) {
    // Endpoints authored with a full absolute URL (no project base URL needed) must not
    // get the project's base URL prepended too — mirrors the same absolute-URL guard
    // useExecuteRequest.ts/useRefreshAuthToken.ts already apply before combineBaseAndPath.
    const url = /^https?:\/\//i.test(endpoint.path)
      ? endpoint.path
      : combineBaseAndPath(effectiveBase, endpoint.path)
    updateStep(key, {
      endpointId: endpoint.id,
      method: endpoint.method,
      url,
      label: form.steps.find((s) => s.key === key)?.label.trim() || endpoint.name || endpoint.path,
      // Finding 11 — snapshot the endpoint's own auth at selection time, same as method/url/headers/body.
      authType: endpoint.auth_type,
      authConfig: endpoint.auth_config,
    })

    let defaultExample: Awaited<ReturnType<typeof listExamples>>[number] | undefined
    try {
      const examples = await queryClient.fetchQuery({
        queryKey: exampleListQueryKey(endpoint.id),
        queryFn: () => listExamples(endpoint.id),
      })
      defaultExample = [...examples].sort((a, b) => a.order - b.order)[0]
      if (defaultExample) {
        const bodyText = defaultExample.request_body ? JSON.stringify(defaultExample.request_body, null, 2) : ''
        updateStep(key, {
          headers: recordToHeaderRows(defaultExample.request_headers),
          ...(defaultExample.request_body
            ? { bodyMode: 'form', bodyRows: bodyTextToRows(bodyText), bodyText }
            : {}),
        })
      }
    } catch {
      // Best-effort prefill — the picked endpoint/url/method above are already applied either way.
    }

    // P0-7 — no saved Example (or one with no request body) to prefill from: fall back to
    // the endpoint's linked Request DTO fields, mirroring BodyEditor.tsx's DTO-seed fallback
    // (store.ts:819-827) so a DTO-backed endpoint's step never renders a permanently-empty Body form.
    if (!defaultExample?.request_body) {
      try {
        const dto = await queryClient.fetchQuery({
          queryKey: dtoQueryKey(endpoint.id),
          queryFn: () => getDTOForEndpoint(endpoint.id),
        })
        if (dto) {
          const dtoFields = await queryClient.fetchQuery({
            queryKey: fieldListForDTOQueryKey(dto.id),
            queryFn: () => listFieldsForDTO(dto.id),
          })
          if (dtoFields.length > 0) {
            const bodyRows = dtoFields.map((f) => ({
              id: crypto.randomUUID(),
              key: f.name,
              value: f.default_value ?? '',
              enabled: true,
            }))
            updateStep(key, { bodyMode: 'form', bodyRows, bodyText: bodyRowsToText(bodyRows) })
          }
        }
      } catch {
        // Best-effort prefill — the picked endpoint/url/method above are already applied either way.
      }
    }

    // Finding 15 — surface *why* Headers/Body stayed empty (no saved Example to prefill
    // from) instead of silently reading as a broken prefill feature.
    setNoExampleHint((h) => ({ ...h, [key]: !defaultExample }))
  }

  // P1-14 — "Add to Workflow" cross-link. Create mode only: seed one step bound to
  // `initialEndpoint` exactly once per open, reusing `handleEndpointSelect` verbatim so prefill
  // (method/URL/auth/headers/body) matches the manual EndpointPicker path exactly.
  useEffect(() => {
    if (open && !isEditMode && initialEndpoint && !seededInitialEndpointRef.current) {
      seededInitialEndpointRef.current = true
      const draft = newStepDraft(defaultStepBodyMode, defaultStepAssertionsMode)
      setForm((s) => ({ ...s, steps: [draft] }))
      void handleEndpointSelect(draft.key, initialEndpoint)
    }
    // handleEndpointSelect/defaultStepBodyMode/defaultStepAssertionsMode are stable enough for
    // this one-shot seed — re-running on their identity churn would fight the seeded-once guard.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, isEditMode, initialEndpoint])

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

    // Finding 11 — a dry run must reflect the same auth the real run would send, not just
    // the step's manually-typed headers (Headers alone silently 401 for an auth-required
    // endpoint's step whose auth was only ever stored in `authType`/`authConfig`). Injected
    // first, same relative order as `useExecuteRequest.ts`/`useRunScenarioSuite.ts`, so the
    // step's own headers below can still override it.
    const hasExplicitAuthHeader = step.headers.some((h) => normalizeHeaderKey(h.key) === 'authorization')
    const flatVariableMap = { ...globalScope, ...projectScope, ...envScope }
    const authHeaders = resolveRequestAuthHeaders(
      step.authType,
      step.authConfig,
      project?.default_auth_type,
      project?.default_auth_config as AuthConfig | null,
      hasExplicitAuthHeader,
      flatVariableMap,
    )
    for (const [key, value] of Object.entries(authHeaders)) {
      setHeader(headersOut, key, value)
    }
    // Keys the injected auth header(s) already claimed — a project default of the same key
    // must not silently overwrite them below; auth wins, matching the real-run builder
    // (2026-08-17 audit F-A4).
    const authHeaderKeys = new Set(Object.keys(authHeaders).map((k) => normalizeHeaderKey(k)))

    // Content-Type default is set before the step's own headers/project defaults are
    // applied — same relative order as the other two builders — so an explicit step
    // header of the same name (any case) always overrides it below instead of getting
    // silently overwritten by this default (audit F-H2).
    const rawBody = BODY_METHODS.has(step.method) && body ? JSON.stringify(body) : null
    const bodyOut = rawBody ? interpolate(rawBody, scopes) : null
    if (bodyOut) {
      setHeader(headersOut, 'Content-Type', 'application/json')
    }

    // Same project-defaults merge useRunScenarioSuite.ts applies to a real run — a dry
    // run should preview exactly what will actually be sent, including inherited headers.
    const stepHeaderKeys = new Set(Object.keys(headers).map((k) => normalizeHeaderKey(k)))
    for (const ph of dedupeProjectDefaultHeaders(projectDefaultHeaders)) {
      const key = ph.key.trim()
      const normalizedKey = normalizeHeaderKey(key)
      if (key && !stepHeaderKeys.has(normalizedKey) && !authHeaderKeys.has(normalizedKey)) {
        setHeader(headersOut, key, interpolate(ph.value, scopes))
      }
    }

    // The step's own explicit headers apply last (highest precedence), case-safe so a
    // header differing only by case from an earlier write replaces it rather than
    // surviving as a second key that later merges into one comma-joined wire value
    // (audit F-H1).
    for (const [key, value] of Object.entries(headers)) {
      setHeader(headersOut, key, interpolate(value, scopes))
    }

    // A custom-mode step's url is a bare path with no project base URL applied yet
    // (unlike an endpoint-mode step, whose url is already fully combined at selection
    // time via combineBaseAndPath above) — combine it the same way the single-request
    // builder does (useExecuteRequest.ts) and useRunScenarioSuite.ts's buildStepRequest
    // does for the real run, so a dry run of a scheme-less path doesn't reach dispatch()
    // and get silently resolved against the app's own origin by fetch().
    const rawUrl = interpolate(step.url.trim(), scopes)
    let url = effectiveBase && !rawUrl.match(/^https?:\/\//) ? combineBaseAndPath(effectiveBase, rawUrl) : rawUrl

    // Query-param API key auth (e.g. `?api_key=...`) — the one auth shape a header
    // can't express (2026-08-17 audit F-A3).
    url = appendQueryParams(
      url,
      resolveRequestAuthQueryParams(
        step.authType,
        step.authConfig,
        project?.default_auth_type,
        project?.default_auth_config as AuthConfig | null,
        flatVariableMap,
      ),
    )

    const result = await dispatch({ method: step.method, url, headers: headersOut, body: bodyOut })

    // Finding 10 (🔴 critical) — a dry run is a real request with a real response, so its
    // `extract` rules must persist through the exact same upsert mutations the real Run
    // path (`useRunScenarioSuite.ts`) already calls, not just populate this modal's local
    // dry-run display. Without this, a chain of dry runs can look fully green while every
    // extracted variable silently stays stale.
    if (result.response.status !== 0) {
      const rules = extractRowsToRules(step.extract)
      if (rules) {
        const extracted = extractVariables(rules, result.response.body)
        for (const rule of rules) {
          const varKey = rule.variableKey.trim()
          const value = extracted[varKey]
          if (value === undefined) continue
          const scope = rule.scope ?? 'env'
          if (scope === 'global') {
            upsertGlobalVariable(varKey, value)
          } else if (scope === 'project') {
            upsertProjectVariable.mutate({ key: varKey, value })
          } else {
            upsertEnvVariable.mutate({ key: varKey, value })
          }
        }
      }
    }

    setDryRunResults((r) => ({
      ...r,
      [step.key]:
        result.response.status === 0
          ? { status: 'error', error: result.response.statusText, requestUrl: url }
          : {
              status: 'done',
              requestUrl: url,
              responseStatus: result.response.status,
              durationMs: result.response.durationMs,
              bodyPreview:
                result.response.body.length > 200
                  ? `${result.response.body.slice(0, 200)}…`
                  : result.response.body,
              responseBody: result.response.body,
            },
    }))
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
      const extract = extractRowsToRules(step.extract)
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
        blocking: step.blocking,
        auth_type: step.authType,
        auth_config:
          step.authType === 'none' || step.authType === 'inherit'
            ? null
            : { ...step.authConfig, type: step.authType as AuthConfig['type'] },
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
      <DialogContent className="sm:max-w-4xl max-h-[85vh] overflow-y-auto" maximizable resizable>
        <DialogHeader>
          <DialogTitle className="text-sm font-medium">
            {isEditMode ? 'Edit Workflow' : 'New Workflow'}
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4 pt-1">
          <div className="flex gap-2 items-end">
            <div className="flex flex-col gap-1.5 flex-1">
              <Label htmlFor="suite-name" className="text-xs text-muted-foreground">
                Workflow name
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
                Description <span className="text-muted-foreground">(optional)</span>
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
              <p className="text-xs text-muted-foreground">No steps yet — add at least one request to run.</p>
            )}

            <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
              <SortableContext items={form.steps.map((s) => s.key)} strategy={verticalListSortingStrategy}>
                {form.steps.map((step, index) => (
                  <ScenarioStepCard
                    key={step.key}
                    step={step}
                    index={index}
                    projectId={projectId}
                    isPending={mutation.isPending}
                    isCollapsed={collapsedKeys.has(step.key)}
                    dryRun={dryRunResults[step.key]}
                    touched={fieldTouched[step.key]}
                    noExampleHint={!!noExampleHint[step.key]}
                    headerSuggestions={headerSuggestions}
                    projectDefaultHeaders={projectDefaultHeaders}
                    suiteThreadCount={form.thread_count}
                    suiteDelayMs={form.delay_ms}
                    effectiveBase={effectiveBase}
                    onToggleCollapse={() => toggleCollapsed(step.key)}
                    onUpdate={(patch) => updateStep(step.key, patch)}
                    onRemove={() => removeStep(step.key)}
                    onToggleMode={() => toggleStepMode(step.key)}
                    onEndpointSelect={(endpoint) => void handleEndpointSelect(step.key, endpoint)}
                    onDryRun={() => void handleDryRun(step)}
                    onTouchField={(field) => touchField(step.key, field)}
                  />
                ))}
              </SortableContext>
            </DndContext>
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
