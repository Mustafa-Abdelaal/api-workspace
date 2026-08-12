import { useState } from 'react'
import { AlertTriangle, ChevronDown, ChevronRight, GripVertical, Loader2, Send, Trash2 } from 'lucide-react'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { cn } from '@/lib/utils'
import { MethodBadge } from '@/components/MethodBadge'
import { EndpointPicker } from '@/features/scenarios/components/EndpointPicker'
import { StepHeaderRows } from '@/features/scenarios/components/StepHeaderRows'
import { StepBodyRows } from '@/features/scenarios/components/StepBodyRows'
import { StepAssertionsEditor } from '@/features/scenarios/components/StepAssertionsEditor'
import { StepExtractRows } from '@/features/scenarios/components/StepExtractRows'
import { StepAuthFields } from '@/features/scenarios/components/StepAuthFields'
import { JsonBodyEditor } from '@/features/request/components/JsonBodyEditor'
import { VariableInput } from '@/features/request/components/VariableInput'
import { CopyValueButton } from '@/components/CopyValueButton'
import { getVisibleProjectDefaultHeaders } from '@/lib/headerDedupe'
import { useEndpointList } from '@/features/endpoints/queries/useEndpointList'
import { useResourceList } from '@/features/resources/queries/useResourceList'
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
import { HTTP_METHODS } from '@/lib/constants'
import {
  ASSERTIONS_ERROR_MESSAGE,
  BODY_ERROR_MESSAGE,
  assertionRowsToText,
  assertionsTextToRows,
  bodyRowsToText,
  bodyTextToRows,
  extractSuggestions,
  insertExtractRuleRow,
  parseAssertionsField,
  parseJsonField,
  statusColorClass,
  stepEndpointDivergence,
  type DryRunResult,
  type StepDraft,
  type StepFieldTouched,
} from '@/lib/stepDraft'
import type { VariableSuggestion } from '@/hooks/useAllVariableSuggestions'
import type { Endpoint, HttpMethod } from '@/types/endpoint'
import type { ProjectDefaultHeader } from '@/types/project'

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
  projectDefaultHeaders: ProjectDefaultHeader[]
  suiteThreadCount: string
  suiteDelayMs: string
  /** Resolved the same way `handleEndpointSelect` resolves it (env `baseUrl` override, else
   * `project.base_url`, interpolated) — powers the P2-11 staleness comparison below. */
  effectiveBase: string
  onToggleCollapse: () => void
  onUpdate: (patch: Partial<StepDraft>) => void
  onRemove: () => void
  onToggleMode: () => void
  onEndpointSelect: (endpoint: Endpoint) => void
  onDryRun: () => void
  onTouchField: (field: keyof StepFieldTouched) => void
}

/** One authoring row in `ScenarioSuiteFormModal`'s step list. Split out from the modal
 * (rather than an inline `.map()` callback) because `useSortable` is a hook and hooks
 * cannot be called from inside a loop callback — the same reason `EndpointRow`/`FolderRow`
 * are their own components (Finding 4, remediation step 7). */
export function ScenarioStepCard({
  step,
  index,
  projectId,
  isPending,
  isCollapsed,
  dryRun,
  touched,
  noExampleHint,
  headerSuggestions,
  projectDefaultHeaders,
  suiteThreadCount,
  suiteDelayMs,
  effectiveBase,
  onToggleCollapse,
  onUpdate,
  onRemove,
  onToggleMode,
  onEndpointSelect,
  onDryRun,
  onTouchField,
}: ScenarioStepCardProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: step.key,
  })

  // Finding F-03: collapsed by default for a plain step; auto-expanded when an override
  // already exists, so an already-configured race step doesn't hide its own settings.
  const [concurrencyExpanded, setConcurrencyExpanded] = useState(
    step.threadCountOverride !== '' || step.delayMsOverride !== '',
  )

  const assertionsInvalid =
    step.assertionsText.trim() !== '' && parseAssertionsField(step.assertionsText) === undefined
  const bodyInvalid = parseJsonField(step.bodyText, 'Body') === undefined
  const extractSuggestionChips = extractSuggestions(dryRun)

  // Shared with `HeadersEditor.tsx` — dedupes duplicate project-default rows and
  // suppresses any whose key the step's own headers already override, same
  // precedence the real run/dry-run dispatch paths already apply (Finding F-02,
  // Phase 6.2 P0-2/P1-3).
  const visibleProjectDefaults = getVisibleProjectDefaultHeaders(projectDefaultHeaders, step.headers)

  // Both queries are already warmed by sibling components (`EndpointPicker`,
  // `StepAssertionsEditor`) under the same project-scoped query key — this is a
  // cache hit, not a new request (Phase 6.2 P2-9).
  const { data: endpoints } = useEndpointList(projectId)
  const { data: resources } = useResourceList(projectId)
  const boundEndpoint =
    step.mode === 'endpoint' && step.endpointId
      ? (endpoints ?? []).find((e) => e.id === step.endpointId)
      : undefined
  const linkedSchemaResource = boundEndpoint?.resource_id
    ? (resources ?? []).find((r) => r.id === boundEndpoint.resource_id)
    : undefined
  // Phase 6.2 P2-11 — informational only: never auto-syncs or blocks, just flags that the
  // step's one-time snapshot (taken at pick time) no longer matches the live endpoint.
  const divergedFields = stepEndpointDivergence(step, boundEndpoint, effectiveBase)

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn('flex flex-col gap-2 p-2 rounded-sm border border-border/50', isDragging && 'opacity-50')}
    >
      <div className="flex gap-2 items-center">
        <span
          className="shrink-0 text-muted-foreground cursor-grab active:cursor-grabbing"
          aria-label={`Reorder step ${index + 1}`}
          {...attributes}
          {...listeners}
        >
          <GripVertical size={12} />
        </span>
        <button
          type="button"
          className="shrink-0 text-muted-foreground hover:text-foreground p-0.5 rounded-sm"
          onClick={onToggleCollapse}
          aria-label={isCollapsed ? `Expand step ${index + 1}` : `Collapse step ${index + 1}`}
        >
          {isCollapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
        </button>
        <span className="text-[10px] text-muted-foreground/60 w-4 shrink-0">{index + 1}</span>
        {isCollapsed ? (
          <>
            <MethodBadge method={step.method} />
            <span className="flex-1 truncate text-xs" title={step.label || step.url}>
              {step.label || '(untitled step)'}
            </span>
            {step.url && (
              <span className="text-[10px] font-mono text-muted-foreground/50 truncate max-w-[220px]">
                {step.url}
              </span>
            )}
            {divergedFields.length > 0 && (
              <span
                className="shrink-0 text-yellow-700 dark:text-yellow-400"
                title={`Step differs from current endpoint config: ${divergedFields.join(', ')}`}
              >
                <AlertTriangle size={10} />
              </span>
            )}
          </>
        ) : (
          <>
            <Input
              className="h-7 text-xs flex-1"
              placeholder="Label"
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
                <div className="flex-[2] min-w-0">
                  <VariableInput
                    value={step.url}
                    onChange={(url) => onUpdate({ url })}
                    suggestions={headerSuggestions}
                    placeholder="https://api.example.com/path"
                    aria-label={`Step ${index + 1} URL`}
                    className="h-7 text-xs font-mono"
                    chips
                  />
                </div>
              </>
            )}
          </>
        )}
        <button
          type="button"
          className="text-muted-foreground hover:text-foreground p-0.5 rounded-sm shrink-0 disabled:opacity-40"
          onClick={onDryRun}
          aria-label={`Send step ${index + 1}`}
          disabled={isPending || dryRun?.status === 'sending' || !step.url.trim()}
        >
          {dryRun?.status === 'sending' ? <Loader2 size={12} className="animate-spin" /> : <Send size={12} />}
        </button>
        <button
          type="button"
          className="text-muted-foreground hover:text-red-400 p-0.5 rounded-sm shrink-0"
          onClick={onRemove}
          aria-label={`Remove step ${index + 1}`}
          disabled={isPending}
        >
          <Trash2 size={12} />
        </button>
      </div>

      {!isCollapsed && (
        <>
          <div className="flex gap-2 items-center">
            <span className="text-[10px] text-muted-foreground/60 w-4 shrink-0" />
            <button
              type="button"
              className="text-[10px] text-muted-foreground/60 hover:text-foreground underline underline-offset-2 shrink-0"
              onClick={onToggleMode}
              disabled={isPending}
            >
              {step.mode === 'endpoint' ? 'Use custom URL instead' : 'Pick an existing endpoint instead'}
            </button>
            {step.mode === 'endpoint' && step.url && (
              <span className="text-[10px] font-mono text-muted-foreground/50 truncate">
                {step.method} {step.url}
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
          </div>
          <div className="flex gap-2 items-center">
            <span className="text-[10px] text-muted-foreground/60 w-4 shrink-0" />
            <button
              type="button"
              className="flex items-center gap-1 text-[10px] text-muted-foreground/60 hover:text-foreground"
              onClick={() => setConcurrencyExpanded((v) => !v)}
              aria-expanded={concurrencyExpanded}
            >
              {concurrencyExpanded ? <ChevronDown size={10} /> : <ChevronRight size={10} />}
              Concurrency override (opt.)
            </button>
          </div>
          {concurrencyExpanded && (
            <div className="flex gap-2 items-center">
              <span className="text-[10px] text-muted-foreground/60 w-4 shrink-0" />
              <div className="flex flex-col gap-1 w-28">
                <Label htmlFor={`step-${step.key}-thread-count`} className="text-[10px] text-muted-foreground/60">
                  Threads (opt.)
                </Label>
                <Input
                  id={`step-${step.key}-thread-count`}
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
              <div className="flex flex-col gap-1 w-28">
                <Label htmlFor={`step-${step.key}-delay-ms`} className="text-[10px] text-muted-foreground/60">
                  Delay ms (opt.)
                </Label>
                <Input
                  id={`step-${step.key}-delay-ms`}
                  type="number"
                  min={0}
                  className="h-6 text-[11px]"
                  placeholder={`workflow: ${suiteDelayMs}`}
                  value={step.delayMsOverride}
                  onChange={(e) => onUpdate({ delayMsOverride: e.target.value })}
                  disabled={isPending}
                />
              </div>
              <p className="text-[10px] text-muted-foreground/50 leading-tight">
                Overrides the workflow-wide thread count/delay for just this step — use to run setup steps once
                and race only this one.
              </p>
            </div>
          )}
          <div className="flex gap-2 items-center">
            <span className="text-[10px] text-muted-foreground/60 w-4 shrink-0" />
            <Checkbox
              aria-labelledby={`step-${step.key}-blocking-label`}
              checked={step.blocking}
              onCheckedChange={(v) => onUpdate({ blocking: v as boolean })}
              disabled={isPending}
            />
            <Label
              id={`step-${step.key}-blocking-label`}
              className="text-[10px] text-muted-foreground/60 cursor-pointer"
              onClick={() => onUpdate({ blocking: !step.blocking })}
            >
              Continue on failure — don't fail the run if this step fails
            </Label>
          </div>
          {noExampleHint && (
            <div className="flex gap-2 items-center">
              <span className="text-[10px] text-muted-foreground/60 w-4 shrink-0" />
              <p className="text-[10px] text-muted-foreground/60 leading-tight">
                No saved example to prefill from.
              </p>
            </div>
          )}
          <div className="flex flex-col gap-1">
            <Label className="text-[10px] text-muted-foreground/60">Auth</Label>
            <StepAuthFields
              authType={step.authType}
              authConfig={step.authConfig}
              onChange={({ authType, authConfig }) => onUpdate({ authType, authConfig })}
              suggestions={headerSuggestions}
              disabled={isPending}
            />
          </div>
          <div className="flex gap-2">
            <div className="flex flex-col gap-1 flex-1">
              <Label className="text-[10px] text-muted-foreground/60">Headers (optional)</Label>
              {visibleProjectDefaults.length > 0 && (
                <div className="flex flex-col gap-1">
                  {visibleProjectDefaults.map((ph) => (
                    <div key={ph.id} className="flex items-center gap-1">
                      <span
                        className="flex-1 min-w-0 h-6 font-mono text-[11px] text-muted-foreground/70 flex items-center px-2 rounded border border-dashed border-border/40 truncate select-none"
                        title={ph.key}
                      >
                        {ph.key}
                      </span>
                      <span
                        className="flex-1 min-w-0 h-6 font-mono text-[11px] text-muted-foreground/70 flex items-center gap-1 px-2 rounded border border-dashed border-border/40 select-none"
                        title={ph.value}
                      >
                        <span className="truncate">{ph.value}</span>
                        <CopyValueButton value={ph.value} />
                      </span>
                      <span
                        className="text-[9px] text-muted-foreground/40 shrink-0 w-6 text-right select-none"
                        title="Inherited from project"
                      >
                        proj
                      </span>
                    </div>
                  ))}
                </div>
              )}
              <StepHeaderRows
                headers={step.headers}
                onChange={(headers) => onUpdate({ headers })}
                suggestions={headerSuggestions}
                disabled={isPending}
              />
            </div>
            <div className="flex flex-col gap-1 flex-1">
              <div className="flex items-center justify-between">
                <Label className="text-[10px] text-muted-foreground/60">Body (optional)</Label>
                {/* Form-first: JSON is the explicit secondary mode for power users —
                    see docs/rules/postman-ui.md "Form-First Input Principle". */}
                <div className="flex items-center gap-0" role="tablist" aria-label="Body input mode">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={step.bodyMode === 'form'}
                    onClick={() => {
                      if (step.bodyRows.length > 0) {
                        onUpdate({ bodyMode: 'form' })
                      } else {
                        onUpdate({ bodyMode: 'form', bodyRows: bodyTextToRows(step.bodyText) })
                      }
                    }}
                    className={cn(
                      'h-5 px-2 text-[10px] font-medium rounded-l border border-border transition-colors',
                      step.bodyMode === 'form'
                        ? 'bg-muted/60 text-foreground'
                        : 'bg-transparent text-muted-foreground hover:text-foreground',
                    )}
                  >
                    Form
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={step.bodyMode === 'raw'}
                    onClick={() => {
                      const serialized = bodyRowsToText(step.bodyRows)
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
              {step.bodyMode === 'form' ? (
                <StepBodyRows
                  rows={step.bodyRows}
                  onChange={(bodyRows) => onUpdate({ bodyRows, bodyText: bodyRowsToText(bodyRows) })}
                  suggestions={headerSuggestions}
                  disabled={isPending}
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
                    <p className="text-[10px] text-amber-500 leading-tight">{BODY_ERROR_MESSAGE}</p>
                  )}
                </>
              )}
            </div>
          </div>
          <div className="flex flex-col gap-1">
            {linkedSchemaResource && (
              <p className="text-[10px] text-muted-foreground/60 leading-tight">
                This endpoint has a linked <span className="font-mono">{linkedSchemaResource.name}</span> Resource
                — add a Matches-schema assertion to validate the shape automatically.
              </p>
            )}
            <div className="flex items-center justify-between">
              <Label className="text-[10px] text-muted-foreground/60">Assertions (optional)</Label>
              {/* Form-first: JSON is the explicit secondary mode for power users —
                  see docs/rules/postman-ui.md "Form-First Input Principle". */}
              <div className="flex items-center gap-0" role="tablist" aria-label="Assertions input mode">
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
              />
            ) : (
              <>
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
                  onChange={(e) => onUpdate({ assertionsText: e.target.value })}
                  onBlur={() => onTouchField('assertions')}
                  disabled={isPending}
                />
                {touched?.assertions && assertionsInvalid && (
                  <p className="text-[10px] text-amber-500 leading-tight">{ASSERTIONS_ERROR_MESSAGE}</p>
                )}
              </>
            )}
          </div>
          <div className="flex flex-col gap-1">
            <Label className="text-[10px] text-muted-foreground/60">Extract Variables (optional)</Label>
            <StepExtractRows
              rows={step.extract}
              onChange={(extract) => onUpdate({ extract })}
              disabled={isPending}
            />
            {extractSuggestionChips.length > 0 && (
              <div className="flex flex-wrap items-center gap-1">
                <span className="text-[10px] text-muted-foreground/60 shrink-0">Insert from last run:</span>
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
          {dryRun && (
            <div className="flex items-start gap-2 text-[10px] font-mono" role="status">
              {dryRun.status === 'sending' ? (
                <span className="text-muted-foreground">Sending…</span>
              ) : dryRun.status === 'error' ? (
                <span className="text-red-400">{dryRun.error}</span>
              ) : (
                <>
                  <span className={statusColorClass(dryRun.responseStatus ?? 0)}>{dryRun.responseStatus}</span>
                  <span className="text-muted-foreground shrink-0">{dryRun.durationMs}ms</span>
                  <span className="text-muted-foreground/70 truncate">{dryRun.bodyPreview}</span>
                </>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}
