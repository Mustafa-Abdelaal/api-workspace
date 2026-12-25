import { memo, useMemo, useRef, useState } from 'react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, Copy, GripVertical, Loader2, Lock, Send, Trash2, Unlink, X, XCircle } from 'lucide-react'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { cn } from '@/lib/utils'
import { isUnderData } from '@/lib/responseContract'
import { bodyErrorMessagesFrom } from '@/lib/bodyErrorPaths'
import { evaluatePerThreadAssertions } from '@/lib/scenarioAssertions'
import { MethodBadge } from '@/components/MethodBadge'
import { EndpointPicker } from '@/features/scenarios/components/EndpointPicker'
import { StepHeaderRows } from '@/features/scenarios/components/StepHeaderRows'
import { StepBodyRows } from '@/features/scenarios/components/StepBodyRows'
import { StepFileBody } from '@/features/scenarios/components/StepFileBody'
import { StepAssertionsEditor } from '@/features/scenarios/components/StepAssertionsEditor'
import { StepExtractRows } from '@/features/scenarios/components/StepExtractRows'
import { StepSectionTabs, type StepSection, type StepSectionTab } from '@/features/scenarios/components/StepSectionTabs'
import type { ExtractTarget } from '@/features/scenarios/components/ExtractVariableNameInput'
import { StepAuthFields } from '@/features/scenarios/components/StepAuthFields'
import { JsonBodyEditor } from '@/features/request/components/JsonBodyEditor'
import { JsonTreeNode } from '@/features/request/components/JsonTreeNode'
import { OptionalBodyHint } from '@/features/request/components/OptionalBodyHint'
import { VariableInput } from '@/features/request/components/VariableInput'
import { PathParamRows } from '@/features/request/components/PathParamRows'
import { CopyValueButton } from '@/components/CopyValueButton'
import { getVisibleProjectDefaultHeaders } from '@/lib/headerDedupe'
import { extractPathParamKeys } from '@/lib/urlTokens'
import { useEndpointList } from '@/features/endpoints/queries/useEndpointList'
import { useResourceList } from '@/features/resources/queries/useResourceList'
import { StepRuleSummary } from '@/features/scenarios/components/StepRuleSummary'
import { useDTOQuery } from '@/features/dtos/queries/useDTOQuery'
import { useFieldListForDTO } from '@/features/fields/queries/useFieldList'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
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
import { BODY_METHODS, HTTP_METHODS, OPTIONAL_BODY_METHODS } from '@/lib/constants'
import {
  ASSERTIONS_ERROR_MESSAGE,
  BODY_ERROR_MESSAGE,
  assertionRowsToText,
  assertionsTextToRows,
  bodyRowsForForm,
  bodyRowsToText,
  bodyTextNeedsRaw,
  emptyRequiredBodyFields,
  extractSuggestions,
  insertExtractRuleRow,
  parseAssertionsField,
  parseJsonField,
  statusColorClass,
  stepEndpointDivergence,
  frozenStepHost,
  resolvedStepUrl,
  unfreezeStepUrl,
  stepRequestBody,
  isFileBodyMode,
  stepFileModePatch,
  stepRequestUrl,
  type DryRunResult,
  type StepDraft,
  type StepFieldTouched,
  type StepUrlContext,
} from '@/lib/stepDraft'
import { draftStepMissingFile } from '@/lib/stepFileRows'
import { StepDivergenceNotice } from './StepDivergenceNotice'
import { stepPatchFromEndpoint } from '@/lib/stepEndpointUpdate'
import type { VariableSuggestion } from '@/hooks/useAllVariableSuggestions'
import { useInheritedAuth } from '@/hooks/useInheritedAuth'
import { StepRunAs } from '@/features/scenarios/components/StepRunAs'
import type { Endpoint, HttpMethod } from '@/types/endpoint'
import type { ProjectDefaultHeader } from '@/types/project'
import { handleTablistKeyDown } from '@/lib/tablistKeys'
import { parseJsonExact } from '@/lib/parseJsonExact'

interface ScenarioStepCardProps {
  step: StepDraft
  index: number
  projectId: string
  isPending: boolean
  isCollapsed: boolean
  dryRun: DryRunResult | undefined
  touched: StepFieldTouched | undefined
  noExampleHint: boolean
  headerSuggestions: VariableSuggestion[]
  /** What an extract rule's variable name can pick — see `StepExtractRows`. */
  extractTargets: ExtractTarget[]
  /** The member may not edit the project: `env`/`project` extract rules save to their own
   *  override (WF-ANY-01) — see `StepExtractRows`. */
  personalWrites?: boolean
  /** An environment governs the Workflow — see `StepExtractRows`. */
  hasEnvironment?: boolean
  projectDefaultHeaders: ProjectDefaultHeader[]
  suiteThreadCount: string
  suiteDelayMs: string
  /** The project's Base URL and the run's scopes (`useWorkflowUrlContext`) — what the step's URL
   * is shown resolved against. */
  urlContext: StepUrlContext
  /** The Base URL resolved for each of the project's environments (`useEnvironmentBaseUrls`) —
   * finds a host baked into a step picked before endpoint steps stored their path. */
  environmentBases: string[]
  /** The step-level handlers take the step's key (or the step) as their first argument, so the
   * view passes one stable function for every card and `memo` can skip a card whose step didn't change. */
  onToggleCollapse: (key: string) => void
  onUpdate: (key: string, patch: Partial<StepDraft>) => void
  onRemove: (key: string) => void
  onDuplicate: (key: string) => void
  onToggleMode: (key: string) => void
  onEndpointSelect: (key: string, endpoint: Endpoint) => void
  onDryRun: (step: StepDraft) => void
  onTouchField: (key: string, field: keyof StepFieldTouched) => void
  /** Dismisses the note that sync deleted this step's endpoint (ADR 037 §6.4); only for a saved,
   *  detached step. */
  onDismissDetached?: (key: string) => void
  isDismissingDetached?: boolean
}

/** One authoring row in `ScenarioSuiteEditView`'s step list. Split out from the view
 * (rather than an inline `.map()` callback) because `useSortable` is a hook and hooks
 * cannot be called from inside a loop callback — the same reason `EndpointRow`/`FolderRow`
 * are their own components (Finding 4, remediation step 7). */
export const ScenarioStepCard = memo(function ScenarioStepCard({
  step,
  index,
  projectId,
  isPending,
  isCollapsed,
  dryRun,
  touched,
  noExampleHint,
  headerSuggestions,
  extractTargets,
  personalWrites = false,
  hasEnvironment = true,
  projectDefaultHeaders,
  suiteThreadCount,
  suiteDelayMs,
  urlContext,
  environmentBases,
  onToggleCollapse: toggleCollapse,
  onUpdate: updateStep,
  onRemove: removeStep,
  onDuplicate: duplicateStep,
  onToggleMode: toggleMode,
  onEndpointSelect: selectEndpoint,
  onDryRun: dryRunStep,
  onTouchField: touchField,
  onDismissDetached: dismissDetached,
  isDismissingDetached = false,
}: ScenarioStepCardProps) {
  // The card binds its own key here, so everything below reads as before.
  const onToggleCollapse = () => toggleCollapse(step.key)
  const onUpdate = (patch: Partial<StepDraft>) => updateStep(step.key, patch)
  const onRemove = () => removeStep(step.key)
  const onDuplicate = () => duplicateStep(step.key)
  const onToggleMode = () => toggleMode(step.key)
  const onEndpointSelect = (endpoint: Endpoint) => selectEndpoint(step.key, endpoint)
  const onDryRun = () => dryRunStep(step)
  const onTouchField = (field: keyof StepFieldTouched) => touchField(step.key, field)
  const onDismissDetached = dismissDetached ? () => dismissDetached(step.key) : undefined
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: step.key,
  })

  // The open step shows one section at a time (Request, Checks, Extract, Options); the tabs carry
  // a count, a dot or a warning so a section's contents aren't hidden with it.
  const [section, setSection] = useState<StepSection>('request')

  // How many threads this step fires: its own override when valid, else the workflow's count.
  // Shown in the header (also collapsed) so a step that races isn't invisible.
  const overrideThreads = Number.parseInt(step.threadCountOverride, 10)
  const hasThreadOverride = Number.isFinite(overrideThreads) && overrideThreads >= 1
  const effectiveThreads = hasThreadOverride ? overrideThreads : Number.parseInt(suiteThreadCount, 10) || 1
  // "(own)" in words, not only weight: an override must read without colour/weight or a hover title (A11Y-07).
  const threadChip = `${effectiveThreads} thread${effectiveThreads === 1 ? '' : 's'}${hasThreadOverride ? ' (own)' : ''}`
  const threadChipElement = (
    <span
      className={cn('shrink-0 text-[10px]', hasThreadOverride ? 'font-semibold text-foreground' : 'text-muted-foreground')}
      title={hasThreadOverride ? `This step's own thread count, instead of the workflow's ${suiteThreadCount}` : 'Uses the workflow-wide thread count'}
    >
      {threadChip}
    </span>
  )

  const pathParamKeys = useMemo(() => extractPathParamKeys(step.url), [step.url])
  const modeToggleRef = useRef<HTMLButtonElement>(null)

  // Memoized rather than recomputed on every render: `updateStep`'s immutable-update
  // (`ScenarioSuiteEditView.tsx`) keeps every *other* step's `step` object reference
  // stable when one step's field changes, so without `useMemo` here, editing any one
  // of N steps re-parses every other step's body/assertions JSON and re-scans the
  // endpoint/resource lists on every keystroke, for no reason (Phase 6.2 impeccable
  // critique — up to 8 `JSON.parse` calls per keystroke across 4 mounted cards).
  const parsedAssertions = useMemo(() => parseAssertionsField(step.assertionsText), [step.assertionsText])
  const assertionsInvalid = step.assertionsText.trim() !== '' && parsedAssertions === undefined
  const bodyInvalid = useMemo(() => parseJsonField(step.bodyText, 'Body') === undefined, [step.bodyText])
  const extractSuggestionChips = useMemo(() => extractSuggestions(dryRun), [dryRun])
  // Laravel's `errors` from this step's own last Send (its dry run), keyed by dotted path — only a
  // completed Send is a source; a network error or a 200 marks nothing. Memoised on `dryRun` so the
  // clear-on-edit state in `StepBodyRows` (keyed on this object's identity) survives re-renders.
  const bodyErrors = useMemo(
    () => (dryRun?.status === 'done' ? bodyErrorMessagesFrom(dryRun.responseStatus, dryRun.responseBody) : {}),
    [dryRun],
  )
  // What a save would refuse for this step (the same checks `buildSuitePayload` runs): shown on the
  // closed row and the tab so a step with a problem never hides it.
  const bodyUnsendable = useMemo(() => stepRequestBody(step) === undefined, [step])
  const checkCount = (parsedAssertions?.perThread?.length ?? 0) + (parsedAssertions?.batch?.length ?? 0)
  const extractCount = step.extract.filter((row) => row.jsonPath.trim() || row.variableKey.trim()).length

  // A dry run's response defaults to the same truncated single-line preview it always
  // had; this only tracks whether the user asked to see the full body below it.
  const [dryRunBodyExpanded, setDryRunBodyExpanded] = useState(false)
  const dryRunResponseBody = dryRun?.responseBody
  const parsedDryRunBody = useMemo(() => {
    if (!dryRunResponseBody) return null
    try {
      return { ok: true as const, value: parseJsonExact(dryRunResponseBody) }
    } catch {
      return { ok: false as const }
    }
  }, [dryRunResponseBody])
  // A JSON object/array response reads as "4 fields" / "3 items", the Form's words (the expanded view is the
  // readable tree); anything else keeps the truncated text preview.
  const dryRunBodyLabel = (() => {
    const parsed = parsedDryRunBody?.ok ? parsedDryRunBody.value : undefined
    if (Array.isArray(parsed)) return `${parsed.length} ${parsed.length === 1 ? 'item' : 'items'}`
    if (parsed !== null && typeof parsed === 'object') {
      const n = Object.keys(parsed).length
      return `${n} ${n === 1 ? 'field' : 'fields'}`
    }
    return dryRun?.bodyPreview
  })()

  // Shared with `HeadersEditor.tsx` — dedupes duplicate project-default rows and
  // suppresses any whose key the step's own headers already override, same
  // precedence the real run/dry-run dispatch paths already apply (Finding F-02,
  // Phase 6.2 P0-2/P1-3).
  const visibleProjectDefaults = useMemo(
    () => getVisibleProjectDefaultHeaders(projectDefaultHeaders, step.headers),
    [projectDefaultHeaders, step.headers],
  )

  // Both queries are already warmed by sibling components (`EndpointPicker`,
  // `StepAssertionsEditor`) under the same project-scoped query key — this is a
  // cache hit, not a new request (Phase 6.2 P2-9).
  const { data: endpoints } = useEndpointList(projectId)
  const { data: resources } = useResourceList(projectId)
  // A custom-URL step is governed by the default area (ADR 039 §1).
  const inheritedAuth = useInheritedAuth(projectId, step.mode === 'endpoint' ? step.endpointId : null, step.authLoginId)
  const inheritedLabel = inheritedAuth.label
  // The login picked in Run as, for the collapsed header (only while it still exists).
  const runAsLoginName = step.authType === 'inherit' && step.authLoginId && inheritedAuth.login?.id === step.authLoginId ? inheritedAuth.login.name : null
  const boundEndpoint = useMemo(
    () =>
      step.mode === 'endpoint' && step.endpointId
        ? (endpoints ?? []).find((e) => e.id === step.endpointId)
        : undefined,
    [step.mode, step.endpointId, endpoints],
  )
  const linkedSchemaResource = useMemo(
    () =>
      boundEndpoint?.resource_id
        ? (resources ?? []).find((r) => r.id === boundEndpoint.resource_id)
        : undefined,
    [boundEndpoint, resources],
  )
  // Phase 6.2 P2-11 — informational only: never auto-syncs or blocks, just flags that the
  // step's one-time snapshot (taken at pick time) no longer matches the live endpoint.
  const divergedFields = useMemo(() => stepEndpointDivergence(step, boundEndpoint), [step, boundEndpoint])
  // UX-workflow-step-host-frozen — a step picked before endpoint steps stored their path still
  // carries the host of the environment active then, and sends there whatever is selected.
  const frozenHost = useMemo(
    () => (divergedFields.includes('URL') ? frozenStepHost(step, boundEndpoint, environmentBases) : null),
    [divergedFields, step, boundEndpoint, environmentBases],
  )

  const sendsBody = BODY_METHODS.has(step.method)
  const requestUrl = resolvedStepUrl(stepRequestUrl(step), urlContext)
  // A body the rows can't hold (a top-level list, `{}`) stays in Raw: in Form it would show
  // no rows and send nothing.
  const bodyNeedsRaw = useMemo(
    () => step.bodyMode !== 'form' && bodyTextNeedsRaw(step.bodyText),
    [step.bodyMode, step.bodyText],
  )
  // WF-01 — a bound endpoint's request DTO says which body fields are required; Send warns
  // when they are empty and still goes through (a synced DTO can be stale).
  const { data: requestDTO } = useDTOQuery(boundEndpoint && sendsBody ? boundEndpoint.id : '')
  const { data: requestDTOFields } = useFieldListForDTO(sendsBody ? requestDTO?.id : null)
  const missingRequiredFields = useMemo(
    // Form-data and Binary are not the JSON body the Request DTO describes.
    () => (sendsBody && !isFileBodyMode(step.bodyMode) ? emptyRequiredBodyFields(stepRequestBody(step), requestDTOFields) : []),
    [sendsBody, step, requestDTOFields],
  )
  const missingRequiredId = `step-${step.key}-missing-required`
  // UX-workflow-dryrun-chain — what this step's own per-thread checks say about the last Send,
  // from the evaluator a Run uses. Batch rules (whole-run counts) and `schema` rules (they need
  // the contract fields a Run loads) wait for a Run, so they are left out of the count.
  const sendCheckPreview = useMemo(() => {
    if (!dryRun || dryRun.status !== 'done') return null
    const rules = (parsedAssertions?.perThread ?? []).filter((rule) => rule.type !== 'schema')
    if (rules.length === 0) return null
    const results = evaluatePerThreadAssertions(
      rules,
      { responseStatus: dryRun.responseStatus ?? null, responseBody: dryRun.responseBody ?? null },
    )
    const failed = results.filter((r) => !r.pass)
    const needsRun = (parsedAssertions?.batch?.length ?? 0) > 0 || (parsedAssertions?.perThread?.length ?? 0) > rules.length
    const detail = failed.length > 0 ? failed.map((r) => r.label).join('\n') : 'Every check on this response passed'
    return {
      failed: failed.length > 0,
      checks: results.map((r) => ({ label: r.label, pass: r.pass })),
      text: `${results.length - failed.length}/${results.length} pass`,
      title: needsRun ? `${detail}\nBatch and schema checks need a run` : detail,
    }
  }, [dryRun, parsedAssertions])

  // A closed card points at the step a Run stopped on for want of a file.
  const missingFile = draftStepMissingFile(step)
  const requestProblem = bodyUnsendable
    ? 'body is not valid JSON'
    : (missingFile ??
      (missingRequiredFields.length > 0
        ? `required body ${missingRequiredFields.length === 1 ? 'field' : 'fields'} empty`
        : undefined))
  const checksProblem = assertionsInvalid ? 'checks are not valid JSON' : undefined
  const hasOptions = step.threadCountOverride !== '' || step.delayMsOverride !== '' || !step.blocking || !step.enabled
  const sectionTabs: StepSectionTab[] = [
    { id: 'request', label: 'Request', problem: requestProblem },
    { id: 'checks', label: 'Checks', count: checkCount, problem: checksProblem },
    { id: 'extract', label: 'Extract', count: extractCount },
    { id: 'options', label: 'Options', changed: hasOptions ? 'non-default' : undefined },
  ]
  const stepProblem = requestProblem ?? checksProblem

  // Names a card's repeated controls and sections apart from the other steps' ("Step 2 Headers").
  const stepLabel = `Step ${index + 1}`

  return (
    <div
      ref={setNodeRef}
      data-step-key={step.key}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn('@container flex flex-col gap-2 p-2 rounded-sm border border-border/50', isDragging && 'opacity-50')}
    >
      <div className="flex gap-2 items-center">
        {/* A real 24px button (UX-workflow-reorder-keyboard): Space picks the step up, arrows move
            it, Space drops it, Escape cancels — the KeyboardSensor in ScenarioSuiteEditView. */}
        <button
          type="button"
          className="shrink-0 w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground rounded-sm cursor-grab active:cursor-grabbing outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={`Reorder step ${index + 1}`}
          {...attributes}
          {...listeners}
        >
          <GripVertical size={12} />
        </button>
        <button
          type="button"
          className="shrink-0 w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground rounded-sm"
          onClick={onToggleCollapse}
          data-step-toggle={step.key}
          aria-label={isCollapsed ? `Expand step ${index + 1}` : `Collapse step ${index + 1}`}
          aria-expanded={!isCollapsed}
        >
          {isCollapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
        </button>
        <span className="text-[10px] text-muted-foreground w-4 shrink-0">{index + 1}</span>
        {isCollapsed ? (
          // The whole closed row opens the step on a click; the chevron button above is the
          // keyboard and screen-reader control for the same action.
          <div className="flex flex-1 min-w-0 items-center gap-2 cursor-pointer" onClick={onToggleCollapse}>
            <MethodBadge method={step.method} />
            <span className="flex-1 truncate text-xs" title={step.label || step.url}>
              {step.label || '(untitled step)'}
            </span>
            {stepProblem && (
              <span
                className="shrink-0 inline-flex items-center gap-0.5 text-[10px] text-amber-700 dark:text-amber-400"
                title={`Needs attention: ${stepProblem}`}
              >
                <AlertTriangle size={10} aria-hidden="true" />
                <span className="sr-only">Needs attention: {stepProblem}</span>
              </span>
            )}
            {!step.enabled && (
              <span className="shrink-0 rounded-sm border border-border px-1 text-[10px] text-muted-foreground">skipped</span>
            )}
            {runAsLoginName && (
              <span
                className="max-w-28 shrink-0 truncate rounded-sm border border-border px-1 text-[10px] text-muted-foreground"
                title={`Run as ${runAsLoginName}: this step sends that login, whichever one is active.`}
              >
                as {runAsLoginName}
              </span>
            )}
            {step.url && (
              <span className="text-[10px] font-mono text-muted-foreground truncate max-w-[220px]" title={requestUrl}>
                {requestUrl}
              </span>
            )}
            {threadChipElement}
            {/* A Send from the closed row still shows its outcome, and says it: the region is mounted
                before the result arrives, so a result filled in later is announced. */}
            <span role="status" className="sr-only">
              {!dryRun
                ? ''
                : dryRun.status === 'sending'
                  ? `${stepLabel} is sending`
                  : dryRun.status === 'error'
                    ? `${stepLabel} send failed: ${dryRun.error ?? 'no response'}`
                    : `${stepLabel} send finished: status ${dryRun.responseStatus} in ${dryRun.durationMs}ms`}
            </span>
            {dryRun && dryRun.status !== 'sending' && (
              <span
                aria-hidden="true"
                className={cn(
                  'shrink-0 text-[10px] font-mono',
                  dryRun.status === 'error' ? 'text-red-700 dark:text-red-400' : statusColorClass(dryRun.responseStatus ?? 0),
                )}
                title={dryRun.status === 'error' ? dryRun.error : `Last Send: ${dryRun.responseStatus} in ${dryRun.durationMs}ms`}
              >
                {dryRun.status === 'error' ? 'failed' : dryRun.responseStatus}
              </span>
            )}
            {checkCount > 0 && (
              <span className="shrink-0 text-[10px] text-muted-foreground">
                {checkCount} {checkCount === 1 ? 'check' : 'checks'}
              </span>
            )}
            {extractCount > 0 && (
              <span className="shrink-0 text-[10px] text-muted-foreground" title="Variables this step extracts from its response">
                {extractCount} {extractCount === 1 ? 'extract' : 'extracts'}
              </span>
            )}
            {!step.blocking && (
              <span className="shrink-0 text-[10px] text-muted-foreground" title="Continue on failure: the run goes on if this step fails">
                continues
              </span>
            )}
            {divergedFields.length > 0 && (
              <span
                className="shrink-0 text-yellow-700 dark:text-yellow-400"
                role="img"
                aria-label={`Step differs from current endpoint config: ${divergedFields.join(', ')}`}
                title={`Step differs from current endpoint config: ${divergedFields.join(', ')}`}
              >
                <AlertTriangle size={10} aria-hidden="true" />
              </span>
            )}
          </div>
        ) : (
          <>
            <Input
              className="h-7 text-xs flex-1"
              placeholder="Label"
              aria-label={`Step ${index + 1} label`}
              value={step.label}
              onChange={(e) => onUpdate({ label: e.target.value })}
              disabled={isPending}
            />
            {step.mode === 'endpoint' ? (
              <EndpointPicker
                projectId={projectId}
                value={step.endpointId}
                onSelect={onEndpointSelect}
                disabled={isPending}
                stepKey={step.key}
                ariaLabel={`${stepLabel} search endpoints`}
                unavailableLabel={step.endpointPrivateTo ? `Private to ${step.endpointPrivateTo}` : undefined}
              />
            ) : (
              <>
                <Select value={step.method} onValueChange={(v) => onUpdate({ method: v as HttpMethod })}>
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
                <div className="flex-[2] min-w-0" title="A path starting with / is added to the project Base URL.">
                  <VariableInput
                    value={step.url}
                    onChange={(url) => onUpdate({ url })}
                    suggestions={headerSuggestions}
                    placeholder="/path or full URL"
                    aria-label={`Step ${index + 1} URL`}
                    className="h-7 text-xs font-mono"
                    chips
                    baseUrlHint
                  />
                </div>
              </>
            )}
            {threadChipElement}
          </>
        )}
        {sendCheckPreview && (
          <span
            className={cn(
              'shrink-0 text-[10px] font-mono',
              sendCheckPreview.failed ? 'text-red-700 dark:text-red-400' : 'text-green-700 dark:text-green-400',
            )}
            title={sendCheckPreview.title}
          >
            {sendCheckPreview.text}
          </span>
        )}
        {/* A synced contract can be stale and a real Run may pass, so an empty required field warns
            (amber) but never blocks Send. */}
        <button
          type="button"
          className={cn(
            'w-6 h-6 flex items-center justify-center rounded-sm shrink-0 disabled:opacity-40',
            missingRequiredFields.length > 0
              ? 'text-amber-700 dark:text-amber-400 hover:text-amber-800 dark:hover:text-amber-300'
              : 'text-muted-foreground hover:text-foreground',
          )}
          onClick={onDryRun}
          aria-label={`Send step ${index + 1}`}
          title={missingRequiredFields.length > 0 ? 'Send anyway' : undefined}
          aria-describedby={missingRequiredFields.length > 0 ? missingRequiredId : undefined}
          disabled={isPending || dryRun?.status === 'sending' || !step.url.trim()}
        >
          {dryRun?.status === 'sending' ? <Loader2 size={12} className="animate-spin" /> : <Send size={12} />}
        </button>
        <button
          type="button"
          className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground rounded-sm shrink-0"
          onClick={onDuplicate}
          aria-label={`Duplicate step ${index + 1}`}
          title="Duplicate step"
          disabled={isPending}
        >
          <Copy size={12} />
        </button>
        <button
          type="button"
          className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-red-700 dark:hover:text-red-400 rounded-sm shrink-0"
          onClick={onRemove}
          aria-label={`Remove step ${index + 1}`}
          disabled={isPending}
        >
          <Trash2 size={12} />
        </button>
      </div>

      {step.mode === 'endpoint' && step.endpointPrivateTo && (
        <p className="flex items-start gap-1 pl-6 text-[10px] text-muted-foreground leading-tight">
          <Lock size={10} className="mt-px shrink-0" aria-hidden="true" />
          <span>
            Private to {step.endpointPrivateTo}, removed when their local environment expires.
          </span>
        </p>
      )}

      {/* Sync deleted the endpoint this step was bound to (ADR 037 §5, §6.4): it keeps sending its own
          request. The note stays until someone dismisses it; then a one-line marker says who. */}
      {step.detachedFrom && (step.detachedDismissedAt ? (
        <p className="flex items-start gap-1 pl-6 text-[10px] text-muted-foreground leading-tight">
          <Unlink size={10} className="mt-px shrink-0" aria-hidden="true" />
          <span>
            Detached from <span className="font-mono">{step.detachedFrom}</span>, deleted by sync · note dismissed by{' '}
            {step.detachedDismissedBy ?? 'a former member'}
          </span>
        </p>
      ) : (
        <div className="flex items-start gap-1 pl-6 text-[10px] text-muted-foreground leading-tight">
          <Unlink size={10} className="mt-px shrink-0" aria-hidden="true" />
          <span className="flex-1 min-w-0">
            Its endpoint <span className="font-mono">{step.detachedFrom}</span> was deleted by sync. This step now sends its own
            request.
          </span>
          {onDismissDetached && (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              className="-my-1 shrink-0 text-muted-foreground"
              onClick={onDismissDetached}
              disabled={isDismissingDetached}
              aria-label={`Dismiss the note on step ${index + 1}`}
              title="Dismiss note"
            >
              <X size={10} />
            </Button>
          )}
        </div>
      ))}

      {missingRequiredFields.length > 0 && (
        <p id={missingRequiredId} className="flex items-start gap-1 pl-6 text-[10px] text-amber-700 dark:text-amber-400 leading-tight">
          <AlertTriangle size={10} className="mt-px shrink-0" aria-hidden="true" />
          <span>
            Required body {missingRequiredFields.length === 1 ? 'field is' : 'fields are'} empty:{' '}
            <span className="font-mono">{missingRequiredFields.join(', ')}</span>
          </span>
        </p>
      )}

      {!isCollapsed && (
        <>
          <div className="flex gap-2 items-center">
            <span className="text-[10px] text-muted-foreground w-4 shrink-0" />
            <button
              ref={modeToggleRef}
              type="button"
              className="text-[10px] text-muted-foreground hover:text-foreground underline underline-offset-2 shrink-0"
              onClick={onToggleMode}
              disabled={isPending}
            >
              {step.mode === 'endpoint' ? 'Use custom URL instead' : 'Pick an existing endpoint instead'}
            </button>
            {step.mode === 'endpoint' && step.url && (
              <span className="text-[10px] font-mono text-muted-foreground truncate">
                {step.method} {requestUrl}
              </span>
            )}
            {divergedFields.length > 0 && (
              <span
                className="flex items-center gap-1 text-[10px] text-yellow-700 dark:text-yellow-400 shrink-0"
                title={`Step differs from current endpoint config: ${divergedFields.join(', ')}`}
              >
                <AlertTriangle size={10} />
                Step differs from current endpoint config
              </span>
            )}
            {boundEndpoint && divergedFields.length > 0 && (
              <StepDivergenceNotice
                fields={divergedFields}
                disabled={isPending || dryRun?.status === 'sending'}
                onUpdate={() => {
                  onUpdate(stepPatchFromEndpoint(step, boundEndpoint))
                  modeToggleRef.current?.focus()
                }}
              />
            )}
          </div>
          {frozenHost && boundEndpoint && (
            <div className="flex gap-2 items-center">
              <span className="w-4 shrink-0" />
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0 text-[10px] text-muted-foreground">
                <span className="min-w-0 break-all">
                  Sends to <span className="font-mono">{frozenHost}</span> whichever environment is selected.
                </span>
                <button
                  type="button"
                  className="text-muted-foreground hover:text-foreground underline underline-offset-2 shrink-0"
                  onClick={() => {
                    onUpdate({ url: unfreezeStepUrl(step.url, frozenHost, boundEndpoint) })
                    // The button goes away with the host; keep focus in this step, not on <body>.
                    modeToggleRef.current?.focus()
                  }}
                  disabled={isPending}
                >
                  Use the environment&apos;s Base URL
                </button>
              </p>
            </div>
          )}
          <StepSectionTabs
            stepKey={step.key}
            stepNumber={index + 1}
            active={section}
            onChange={setSection}
            tabs={sectionTabs}
          />
          <div
            role="tabpanel"
            id={`step-${step.key}-panel-${section}`}
            aria-labelledby={`step-${step.key}-tab-${section}`}
            className="flex flex-col gap-2"
          >
          {section === 'request' && (
            <>
              {/* Directly under the URL/mode row it's derived from, not after auth/concurrency. */}
              {pathParamKeys.length > 0 && (
                <div className="flex gap-2">
                  <span className="w-4 shrink-0" />
                  <div role="group" aria-label={`${stepLabel} Path Params`} className="flex flex-col gap-1 flex-1 min-w-0">
                    <Label className="text-[10px] text-muted-foreground">Path Params</Label>
                    <PathParamRows
                      keys={pathParamKeys}
                      values={step.pathParams}
                      onChange={(key, value) => onUpdate({ pathParams: { ...step.pathParams, [key]: value } })}
                      suggestions={headerSuggestions}
                      dense
                    />
                  </div>
                </div>
              )}
              {/* The URL's query string as rows — an endpoint-mode step has no URL field, so this is
                  where a GET's inputs (e.g. a search `keyword`) are filled in. */}
              <div className="flex gap-2">
                <span className="w-4 shrink-0" />
                <div role="group" aria-label={`${stepLabel} Query Params`} className="flex flex-col gap-1 flex-1 min-w-0">
                  <Label className="text-[10px] text-muted-foreground">Query Params</Label>
                  <StepHeaderRows
                    kind="query"
                    stepLabel={stepLabel}
                    headers={step.queryRows}
                    onChange={(queryRows) => onUpdate({ queryRows })}
                    suggestions={headerSuggestions}
                    disabled={isPending}
                  />
                </div>
              </div>
              {noExampleHint && (
                <div className="flex gap-2 items-center">
                  <span className="text-[10px] text-muted-foreground w-4 shrink-0" />
                  <p className="text-[10px] text-muted-foreground leading-tight">
                    No saved example to prefill from.
                  </p>
                </div>
              )}
              <div role="group" aria-label={`${stepLabel} Auth`} className="flex flex-col gap-1">
                <Label className="text-[10px] text-muted-foreground">Auth</Label>
                <StepAuthFields
                  authType={step.authType}
                  authConfig={step.authConfig}
                  onChange={({ authType, authConfig }) => onUpdate({ authType, authConfig })}
                  suggestions={headerSuggestions}
                  projectId={projectId}
                  inheritedLabel={inheritedLabel}
                  runAsPinned={runAsLoginName !== null}
                  disabled={isPending}
                />
                <StepRunAs
                  stepKey={step.key}
                  projectId={projectId}
                  endpointId={step.mode === 'endpoint' ? step.endpointId : null}
                  inherits={step.authType === 'inherit'}
                  value={step.authLoginId}
                  onChange={(authLoginId) => onUpdate({ authLoginId })}
                  disabled={isPending}
                />
              </div>
              {/* UX-workflow-editor-narrow-collapse — side by side only when the card is wide enough for
                  both (672px); narrower, e.g. at 1100px with the Variables panel open, Body sits under
                  Headers instead of squeezing its inputs to a few pixels. */}
              <div className="flex flex-col gap-2 @2xl:flex-row">
                <div role="group" aria-label={`${stepLabel} Headers`} className="flex flex-col gap-1 flex-1 min-w-0">
                  <Label className="text-[10px] text-muted-foreground">Headers</Label>
                  {visibleProjectDefaults.length > 0 && (
                    <div className="flex flex-col gap-1">
                      {visibleProjectDefaults.map((ph) => (
                        <div key={ph.id} className="flex items-center gap-1">
                          <span
                            className="flex-1 min-w-0 h-6 font-mono text-[11px] text-muted-foreground flex items-center px-2 rounded border border-dashed border-border/40 truncate select-none"
                            title={ph.key}
                          >
                            {ph.key}
                          </span>
                          <span
                            className="flex-1 min-w-0 h-6 font-mono text-[11px] text-muted-foreground flex items-center gap-1 px-2 rounded border border-dashed border-border/40 select-none"
                            title={ph.value}
                          >
                            <span className="truncate">{ph.value}</span>
                            <CopyValueButton value={ph.value} />
                          </span>
                          <span
                            className="text-[10px] text-muted-foreground shrink-0 w-10 text-right select-none"
                            title="Inherited from project"
                          >
                            project
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                  <StepHeaderRows
                    stepLabel={stepLabel}
                    headers={step.headers}
                    onChange={(headers) => onUpdate({ headers })}
                    suggestions={headerSuggestions}
                    disabled={isPending}
                  />
                </div>
                <div role="group" aria-label={`${stepLabel} Body`} className="flex flex-col gap-1 flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <Label className="text-[10px] text-muted-foreground">Body</Label>
                    {/* Form-first: JSON is the explicit secondary mode for power users —
                        see docs/rules/postman-ui.md "Form-First Input Principle". */}
                    <div className="flex items-center gap-0" role="tablist" onKeyDown={handleTablistKeyDown} aria-label="Body input mode">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={step.bodyMode === 'form'}
                        aria-disabled={bodyNeedsRaw || undefined}
                        aria-describedby={bodyNeedsRaw && step.bodyMode === 'raw' ? `step-${step.key}-body-needs-raw` : undefined}
                        onClick={() => {
                          if (bodyNeedsRaw) return
                          onUpdate({
                            bodyMode: 'form',
                            bodyRows: bodyRowsForForm(step.bodyMode, step.bodyText, step.bodyRows),
                          })
                        }}
                        className={cn(
                          'h-5 px-2 text-[10px] font-medium rounded-l border border-border transition-colors',
                          step.bodyMode === 'form'
                            ? 'bg-muted/60 text-foreground'
                            : 'bg-transparent text-muted-foreground hover:text-foreground',
                          bodyNeedsRaw && 'opacity-50 cursor-not-allowed hover:text-muted-foreground',
                        )}
                      >
                        Fields
                      </button>
                      {(['multipart', 'binary'] as const).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          role="tab"
                          aria-selected={step.bodyMode === mode}
                          disabled={isPending}
                          onClick={() => onUpdate(stepFileModePatch(step, mode))}
                          className={cn(
                            'h-5 px-2 text-[10px] font-medium border border-l-0 border-border transition-colors',
                            step.bodyMode === mode
                              ? 'bg-muted/60 text-foreground'
                              : 'bg-transparent text-muted-foreground hover:text-foreground',
                          )}
                        >
                          {mode === 'multipart' ? 'Form-data' : 'Binary'}
                        </button>
                      ))}
                      <button
                        type="button"
                        role="tab"
                        aria-selected={step.bodyMode === 'raw'}
                        onClick={() => {
                          // Only Fields writes its rows into Raw: coming from Form-data or Binary, the
                          // text is as the user left it, which the rows may not be able to hold.
                          const serialized = step.bodyMode === 'form' ? bodyRowsToText(step.bodyRows) : ''
                          onUpdate({ bodyMode: 'raw', bodyText: serialized || step.bodyText })
                        }}
                        className={cn(
                          'h-5 px-2 text-[10px] font-medium rounded-r border border-l-0 border-border transition-colors',
                          step.bodyMode === 'raw'
                            ? 'bg-muted/60 text-foreground'
                            : 'bg-transparent text-muted-foreground hover:text-foreground',
                        )}
                      >
                        Raw
                      </button>
                    </div>
                  </div>
                  {isFileBodyMode(step.bodyMode) ? (
                    <StepFileBody step={step} onUpdate={onUpdate} suggestions={headerSuggestions} disabled={isPending} />
                  ) : step.bodyMode === 'form' ? (
                    <StepBodyRows
                      stepLabel={stepLabel}
                      rows={step.bodyRows}
                      onChange={(bodyRows) => onUpdate({ bodyRows, bodyText: bodyRowsToText(bodyRows) })}
                      suggestions={headerSuggestions}
                      disabled={isPending}
                      fields={requestDTOFields}
                      errors={bodyErrors}
                    />
                  ) : (
                    <>
                      <JsonBodyEditor
                        value={step.bodyText}
                        onChange={(value) => onUpdate({ bodyText: value })}
                        onBlur={() => onTouchField('body')}
                        isInvalid={touched?.body ? bodyInvalid : false}
                        placeholder={'{ "code": "SAVE10" }'}
                      />
                      {touched?.body && bodyInvalid && (
                        <p className="text-[10px] text-amber-700 dark:text-amber-400 leading-tight">{BODY_ERROR_MESSAGE}</p>
                      )}
                      {bodyNeedsRaw && (
                        <p id={`step-${step.key}-body-needs-raw`} className="text-[10px] text-muted-foreground leading-tight">
                          Rows can't hold this body (a list, an empty object, or a value the rows would change), so it stays in Raw and is sent as written.
                        </p>
                      )}
                    </>
                  )}
                  {OPTIONAL_BODY_METHODS.has(step.method) && (isFileBodyMode(step.bodyMode) ? !!stepRequestBody(step) : step.bodyMode === 'form' ? step.bodyRows.some((row) => row.key.trim()) : step.bodyText.trim() !== '') && (
                    <div className="flex">
                      <OptionalBodyHint method={step.method} />
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
          {section === 'checks' && (
            <>
              <div role="group" aria-label={`${stepLabel} Assertions`} className="flex flex-col gap-1">
                {linkedSchemaResource && (
                  <p className="text-[10px] text-muted-foreground leading-tight">
                    This endpoint has a linked <span className="font-mono">{linkedSchemaResource.name}</span> Resource
                    {boundEndpoint && isUnderData(boundEndpoint) ? (
                      <>
                        {' '}returned under <span className="font-mono">data</span> — add a Matches-schema assertion to validate the
                        shape automatically; it checks the response as the endpoint returns it.
                      </>
                    ) : (
                      <> — add a Matches-schema assertion to validate the shape automatically.</>
                    )}
                  </p>
                )}
                <div className="flex items-center justify-between">
                  <Label className="text-[10px] text-muted-foreground">Assertions</Label>
                  {/* Form-first: JSON is the explicit secondary mode for power users —
                      see docs/rules/postman-ui.md "Form-First Input Principle". */}
                  <div className="flex items-center gap-0" role="tablist" onKeyDown={handleTablistKeyDown} aria-label="Assertions input mode">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={step.assertionsMode === 'form'}
                      onClick={() => {
                        if (step.perThreadRows.length > 0 || step.batchRows.length > 0) {
                          onUpdate({ assertionsMode: 'form' })
                        } else {
                          const seeded = assertionsTextToRows(step.assertionsText)
                          onUpdate({ assertionsMode: 'form', perThreadRows: seeded.perThread, batchRows: seeded.batch })
                        }
                      }}
                      className={cn(
                        'h-5 px-2 text-[10px] font-medium rounded-l border border-border transition-colors',
                        step.assertionsMode === 'form'
                          ? 'bg-muted/60 text-foreground'
                          : 'bg-transparent text-muted-foreground hover:text-foreground',
                      )}
                    >
                      Form
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={step.assertionsMode === 'raw'}
                      onClick={() => {
                        const serialized = assertionRowsToText(step.perThreadRows, step.batchRows)
                        onUpdate({ assertionsMode: 'raw', assertionsText: serialized || step.assertionsText })
                      }}
                      className={cn(
                        'h-5 px-2 text-[10px] font-medium rounded-r border border-l-0 border-border transition-colors',
                        step.assertionsMode === 'raw'
                          ? 'bg-muted/60 text-foreground'
                          : 'bg-transparent text-muted-foreground hover:text-foreground',
                      )}
                    >
                      Raw
                    </button>
                  </div>
                </div>
                {step.assertionsMode === 'form' ? (
                  <StepAssertionsEditor
                    projectId={projectId}
                    perThreadRows={step.perThreadRows}
                    batchRows={step.batchRows}
                    onChangePerThread={(perThreadRows) =>
                      onUpdate({ perThreadRows, assertionsText: assertionRowsToText(perThreadRows, step.batchRows) })
                    }
                    onChangeBatch={(batchRows) =>
                      onUpdate({ batchRows, assertionsText: assertionRowsToText(step.perThreadRows, batchRows) })
                    }
                    disabled={isPending}
                    threadCount={effectiveThreads}
                  />
                ) : (
                  <>
                    <Textarea
                      className={cn(
                        'h-20 text-xs font-mono resize-none',
                        touched?.assertions &&
                          assertionsInvalid &&
                          'border-amber-700/50 dark:border-amber-400/50 focus-visible:border-amber-700/50 dark:focus-visible:border-amber-400/50 focus-visible:ring-amber-700/50 dark:focus-visible:ring-amber-400/50',
                      )}
                      placeholder={
                        '{ "perThread": [{ "type": "status", "operator": "eq", "expected": 201 }],\n  "batch": [{ "type": "statusDistribution", "rules": [\n    { "status": 201, "count": { "operator": "eq", "expected": 1 } },\n    { "status": 422, "count": { "operator": "eq", "expected": 49 } }\n  ]}] }'
                      }
                      aria-label={`Step ${index + 1} assertions (JSON)`}
                      value={step.assertionsText}
                      onChange={(e) => onUpdate({ assertionsText: e.target.value })}
                      onBlur={() => onTouchField('assertions')}
                      disabled={isPending}
                    />
                    {touched?.assertions && assertionsInvalid && (
                      <p className="text-[10px] text-amber-700 dark:text-amber-400 leading-tight">{ASSERTIONS_ERROR_MESSAGE}</p>
                    )}
                    {/* Readable view of the JSON (Rule 13), and the only place Raw mode shows the
                        Whole-batch half at all — WF-05. */}
                    {parsedAssertions !== undefined && (
                      <StepRuleSummary
                        assertions={parsedAssertions}
                        threadCount={effectiveThreads}
                        resourceName={(resourceId) => resources?.find((r) => r.id === resourceId)?.name}
                      />
                    )}
                  </>
                )}
              </div>
            </>
          )}
          {section === 'extract' && (
            <>
              <div role="group" aria-label={`${stepLabel} Extract Variables`} className="flex flex-col gap-1">
                <Label className="text-[10px] text-muted-foreground">Extract Variables</Label>
                <StepExtractRows
                  rows={step.extract}
                  onChange={(extract) => onUpdate({ extract })}
                  targets={extractTargets}
                  disabled={isPending}
                  personalWrites={personalWrites}
                  hasEnvironment={hasEnvironment}
                />
                {extractSuggestionChips.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="text-[10px] text-muted-foreground shrink-0">Insert from last run:</span>
                    {extractSuggestionChips.map((suggestion) => (
                      <button
                        key={suggestion.path}
                        type="button"
                        className="px-1.5 py-0.5 rounded-sm bg-muted/20 hover:bg-muted/40 text-[10px] font-mono text-foreground/90"
                        onClick={() => onUpdate({ extract: insertExtractRuleRow(step.extract, suggestion.path) })}
                        disabled={isPending}
                      >
                        {suggestion.path}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
          {section === 'options' && (
            <>
              <div className="flex gap-2 items-center">
                  <span className="text-[10px] text-muted-foreground w-4 shrink-0" />
                  <div className="flex flex-col gap-1 w-28">
                    <Tooltip>
                      <TooltipTrigger render={<Label htmlFor={`step-${step.key}-thread-count`} className="text-[10px] text-muted-foreground" />}>
                        Threads
                      </TooltipTrigger>
                      <TooltipContent side="top" align="start">
                        Overrides the workflow's thread count for just this step. Use 1 to run a setup step once and race only the others.
                      </TooltipContent>
                    </Tooltip>
                    <span id={`step-${step.key}-thread-count-hint`} className="sr-only">
                      Overrides the workflow's thread count for just this step. Use 1 to run a setup step once and race only the others.
                    </span>
                    <Input
                      id={`step-${step.key}-thread-count`}
                      aria-label="Step threads"
                      aria-describedby={`step-${step.key}-thread-count-hint`}
                      type="number"
                      min={1}
                      max={50}
                      className="h-6 text-[11px]"
                      placeholder={`workflow: ${suiteThreadCount}`}
                      value={step.threadCountOverride}
                      onChange={(e) => onUpdate({ threadCountOverride: e.target.value })}
                      disabled={isPending}
                    />
                  </div>
                  <div className="flex flex-col gap-1 w-40">
                    <Tooltip>
                      <TooltipTrigger render={<Label htmlFor={`step-${step.key}-delay-ms`} className="text-[10px] text-muted-foreground" />}>
                        Pause before (ms)
                      </TooltipTrigger>
                      <TooltipContent side="top" align="start">
                        Overrides the workflow's pause for this step. The pause happens before this step, not before the first.
                      </TooltipContent>
                    </Tooltip>
                    <span id={`step-${step.key}-delay-ms-hint`} className="sr-only">
                      Overrides the workflow's pause for this step. The pause happens before this step, not before the first.
                    </span>
                    <Input
                      id={`step-${step.key}-delay-ms`}
                      aria-label="Step pause before (ms)"
                      aria-describedby={`step-${step.key}-delay-ms-hint`}
                      type="number"
                      min={0}
                      className="h-6 text-[11px]"
                      placeholder={`workflow: ${suiteDelayMs}`}
                      value={step.delayMsOverride}
                      onChange={(e) => onUpdate({ delayMsOverride: e.target.value })}
                      disabled={isPending}
                    />
                  </div>
                </div>
              <div className="flex gap-2 items-center">
                <span className="text-[10px] text-muted-foreground w-4 shrink-0" />
                <span id={`step-${step.key}-blocking-hint`} className="sr-only">Don't fail the run if this step fails.</span>
                <Checkbox
                  aria-labelledby={`step-${step.key}-blocking-label`}
                  aria-describedby={`step-${step.key}-blocking-hint`}
                  checked={!step.blocking}
                  onCheckedChange={(v) => onUpdate({ blocking: !(v as boolean) })}
                  disabled={isPending}
                />
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Label
                        id={`step-${step.key}-blocking-label`}
                        className="text-[10px] text-muted-foreground cursor-pointer"
                        onClick={() => onUpdate({ blocking: !step.blocking })}
                      />
                    }
                  >
                    Continue on failure
                  </TooltipTrigger>
                  <TooltipContent side="top" align="start">
                    Don't fail the run if this step fails.
                  </TooltipContent>
                </Tooltip>
              </div>
              {/* UX-workflow-postman-runner-parity — like unticking a request in Postman's Runner. */}
              <div className="flex gap-2 items-center">
                <span className="text-[10px] text-muted-foreground w-4 shrink-0" />
                <span id={`step-${step.key}-skip-hint`} className="sr-only">Run leaves this step out and sends nothing for it.</span>
                <Checkbox
                  aria-labelledby={`step-${step.key}-skip-label`}
                  aria-describedby={`step-${step.key}-skip-hint`}
                  checked={!step.enabled}
                  onCheckedChange={(v) => onUpdate({ enabled: !(v as boolean) })}
                  disabled={isPending}
                />
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Label
                        id={`step-${step.key}-skip-label`}
                        className="text-[10px] text-muted-foreground cursor-pointer"
                        onClick={() => onUpdate({ enabled: !step.enabled })}
                      />
                    }
                  >
                    Skip
                  </TooltipTrigger>
                  <TooltipContent side="top" align="start">
                    Run leaves this step out and sends nothing for it.
                  </TooltipContent>
                </Tooltip>
              </div>
            </>
          )}
          </div>
          {dryRun && (
            <div className="flex flex-col gap-1 text-[10px] font-mono" role="status">
              <div className="flex items-start gap-2">
                {dryRun.status === 'sending' ? (
                  <span className="text-muted-foreground">Sending…</span>
                ) : dryRun.status === 'error' ? (
                  <span className="text-red-700 dark:text-red-400">{dryRun.error}</span>
                ) : (
                  <>
                    <span className={statusColorClass(dryRun.responseStatus ?? 0)}>{dryRun.responseStatus}</span>
                    <span className="text-muted-foreground shrink-0">{dryRun.durationMs}ms</span>
                    {dryRun.responseBody ? (
                      <button
                        type="button"
                        className="text-muted-foreground hover:text-foreground truncate text-left underline decoration-dotted underline-offset-2 min-w-0"
                        onClick={() => setDryRunBodyExpanded((e) => !e)}
                        aria-expanded={dryRunBodyExpanded}
                        aria-label={dryRunBodyExpanded ? 'Collapse response body' : 'Expand response body'}
                      >
                        {dryRunBodyLabel}
                      </button>
                    ) : (
                      <span className="text-muted-foreground truncate">{dryRun.bodyPreview}</span>
                    )}
                  </>
                )}
              </div>
              {/* Every check the badge counts, in text a keyboard or screen-reader user can reach
                  (A11Y-07): green with a tick when it passed, red with a cross when it failed. */}
              {sendCheckPreview && (
                <ul className="flex flex-col gap-0.5" aria-label="Checks">
                  {sendCheckPreview.checks.map((check, i) => (
                    <li
                      key={`${i}-${check.label}`}
                      className={cn(
                        'flex items-start gap-1',
                        check.pass ? 'text-green-700 dark:text-green-400' : 'text-red-700 dark:text-red-400',
                      )}
                    >
                      <span className="sr-only">{check.pass ? 'passed: ' : 'failed: '}</span>
                      {check.pass ? (
                        <CheckCircle2 size={11} className="mt-px shrink-0" aria-hidden="true" />
                      ) : (
                        <XCircle size={11} className="mt-px shrink-0" aria-hidden="true" />
                      )}
                      {check.label}
                    </li>
                  ))}
                </ul>
              )}
              {/* Always shown alongside the outcome — makes it obvious whether the error/response
                  actually came from the intended host, versus a routing bug silently hitting the
                  app's own dev server or a stale base URL. */}
              {dryRun.requestUrl && (
                <span className="text-muted-foreground truncate" title={dryRun.requestUrl}>
                  → {dryRun.requestUrl}
                </span>
              )}
              {dryRunBodyExpanded && dryRun.responseBody && (
                <div className="bg-muted/30 rounded p-2 overflow-auto max-h-64" aria-label="Response body">
                  {parsedDryRunBody?.ok ? (
                    <JsonTreeNode value={parsedDryRunBody.value} />
                  ) : (
                    <pre className="whitespace-pre-wrap break-all">{dryRun.responseBody}</pre>
                  )}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
})