import { ChevronDown, ChevronRight, GripVertical, Loader2, Send, Trash2 } from 'lucide-react'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { cn } from '@/lib/utils'
import { MethodBadge } from '@/components/MethodBadge'
import { EndpointPicker } from '@/features/scenarios/components/EndpointPicker'
import { StepHeaderRows } from '@/features/scenarios/components/StepHeaderRows'
import { StepExtractRows } from '@/features/scenarios/components/StepExtractRows'
import { StepAuthFields } from '@/features/scenarios/components/StepAuthFields'
import { JsonBodyEditor } from '@/features/request/components/JsonBodyEditor'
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
  extractSuggestions,
  insertExtractRuleRow,
  parseAssertionsField,
  parseJsonField,
  statusColorClass,
  type DryRunResult,
  type StepDraft,
  type StepFieldTouched,
} from '@/lib/stepDraft'
import type { VariableSuggestion } from '@/hooks/useAllVariableSuggestions'
import type { Endpoint, HttpMethod } from '@/types/endpoint'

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
  suiteThreadCount: string
  suiteDelayMs: string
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
  suiteThreadCount,
  suiteDelayMs,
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

  const assertionsInvalid =
    step.assertionsText.trim() !== '' && parseAssertionsField(step.assertionsText) === undefined
  const bodyInvalid = parseJsonField(step.bodyText, 'Body') === undefined
  const extractSuggestionChips = extractSuggestions(dryRun)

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
                <Input
                  className="h-7 text-xs font-mono flex-[2]"
                  placeholder="https://api.example.com/path"
                  value={step.url}
                  onChange={(e) => onUpdate({ url: e.target.value })}
                  disabled={isPending}
                />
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
          </div>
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
                placeholder={`suite: ${suiteThreadCount}`}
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
                placeholder={`suite: ${suiteDelayMs}`}
                value={step.delayMsOverride}
                onChange={(e) => onUpdate({ delayMsOverride: e.target.value })}
                disabled={isPending}
              />
            </div>
            <p className="text-[10px] text-muted-foreground/50 leading-tight">
              Overrides the suite-wide thread count/delay for just this step — use to run setup steps once
              and race only this one.
            </p>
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
              <StepHeaderRows
                headers={step.headers}
                onChange={(headers) => onUpdate({ headers })}
                suggestions={headerSuggestions}
                disabled={isPending}
              />
            </div>
            <div className="flex flex-col gap-1 flex-1">
              <Label className="text-[10px] text-muted-foreground/60">Body (JSON, optional)</Label>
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
              onChange={(e) => onUpdate({ assertionsText: e.target.value })}
              onBlur={() => onTouchField('assertions')}
              disabled={isPending}
            />
            {touched?.assertions && assertionsInvalid && (
              <p className="text-[10px] text-amber-500 leading-tight">{ASSERTIONS_ERROR_MESSAGE}</p>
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
