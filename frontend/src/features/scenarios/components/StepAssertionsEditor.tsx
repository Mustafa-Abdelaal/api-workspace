import { useEffect, useId, useRef } from 'react'
import { cn } from '@/lib/utils'
import { X, Plus, Info } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useResourceList } from '@/features/resources/queries/useResourceList'
import { UnguardedRaceWarning } from '@/features/scenarios/components/StepRuleSummary'
import {
  assertionRowsToConfig,
  newBatchRuleRow,
  newPerThreadRow,
  type BatchRuleRowDraft,
  type PerThreadAssertionType,
  type PerThreadRowDraft,
} from '@/lib/stepDraft'

const PER_THREAD_TYPE_LABELS: Record<PerThreadAssertionType, string> = {
  status: 'Status code',
  field: 'Response field',
  arrayLength: 'Array length',
  schema: 'Matches schema',
}

const COUNT_OPERATOR_LABELS: Record<'eq' | 'lte' | 'gte', string> = {
  eq: '=',
  lte: '≤',
  gte: '≥',
}

interface StepAssertionsEditorProps {
  projectId: string
  perThreadRows: PerThreadRowDraft[]
  batchRows: BatchRuleRowDraft[]
  onChangePerThread: (rows: PerThreadRowDraft[]) => void
  onChangeBatch: (rows: BatchRuleRowDraft[]) => void
  disabled?: boolean
  /** How many threads the step fires — more than one with no Whole-batch rule gets a warning. */
  threadCount?: number
}

/**
 * Fixed-option assertion row editor — the default authoring surface for a step's
 * assertions (Raw/JSON stays available as the explicit secondary mode). Every rule
 * is type/operator/value pickers, never a hand-typed expression — see
 * docs/rules/postman-ui.md "Form-First Input Principle" and the Flat Assertion
 * Constraints guardrail in docs/decisions/002-scenario-suite-step-schema.md (no expression/scripting engine).
 */
export function StepAssertionsEditor({
  projectId,
  perThreadRows,
  batchRows,
  onChangePerThread,
  onChangeBatch,
  disabled,
  threadCount = 1,
}: StepAssertionsEditorProps) {
  const { data: resources = [] } = useResourceList(projectId)
  const groupId = useId()
  // Each list keeps its own container and pending-focus ref, so a removal in one list never moves
  // focus into the other. Where focus goes once a removed row has left the DOM: the row that took
  // its place, else the one above it, else that list's Add button — never <body>.
  const perThreadRef = useRef<HTMLDivElement>(null)
  const batchRef = useRef<HTMLDivElement>(null)
  const pendingPerThreadFocusRef = useRef<string | null>(null)
  const pendingBatchFocusRef = useRef<string | null>(null)

  useEffect(() => {
    const target = pendingPerThreadFocusRef.current
    if (target === null) return
    pendingPerThreadFocusRef.current = null
    const container = perThreadRef.current
    if (!container) return
    const rows = Array.from(container.querySelectorAll<HTMLElement>('[data-row-id]'))
    const row = rows.find((el) => el.dataset.rowId === target)
    const el = row ? row.querySelector<HTMLElement>('button, input:not([inert])') : container.querySelector<HTMLElement>('[data-add-row]')
    el?.focus()
  }, [perThreadRows])

  useEffect(() => {
    const target = pendingBatchFocusRef.current
    if (target === null) return
    pendingBatchFocusRef.current = null
    const container = batchRef.current
    if (!container) return
    const rows = Array.from(container.querySelectorAll<HTMLElement>('[data-row-id]'))
    const row = rows.find((el) => el.dataset.rowId === target)
    const el = row ? row.querySelector<HTMLElement>('button, input:not([inert])') : container.querySelector<HTMLElement>('[data-add-row]')
    el?.focus()
  }, [batchRows])
  // Keyed on what would be saved, not on draft rows: an empty or half-filled row is dropped
  // on save, so it mustn't hide the warning.
  const hasSavedBatchRule = (assertionRowsToConfig([], batchRows)?.batch?.length ?? 0) > 0

  // An empty value is marked, not dropped: Save refuses until it is filled or the row removed.
  const pathEmpty = (row: PerThreadRowDraft) => assertionRowsToConfig([row], []) === null && row.path.trim() === ''
  const valueEmpty = (row: PerThreadRowDraft) => assertionRowsToConfig([row], []) === null && row.expected.trim() === ''
  const invalidProps = (incomplete: boolean) =>
    incomplete ? { 'aria-invalid': true as const, title: 'Needs a value' } : {}

  function updatePerThreadRow(id: string, patch: Partial<PerThreadRowDraft>) {
    onChangePerThread(perThreadRows.map((row) => (row.id === id ? { ...row, ...patch } : row)))
  }

  function removePerThreadRow(id: string) {
    const index = perThreadRows.findIndex((row) => row.id === id)
    pendingPerThreadFocusRef.current = (perThreadRows[index + 1] ?? perThreadRows[index - 1])?.id ?? ''
    onChangePerThread(perThreadRows.filter((row) => row.id !== id))
  }

  function updateBatchRow(id: string, patch: Partial<BatchRuleRowDraft>) {
    onChangeBatch(batchRows.map((row) => (row.id === id ? { ...row, ...patch } : row)))
  }

  function removeBatchRow(id: string) {
    const index = batchRows.findIndex((row) => row.id === id)
    pendingBatchFocusRef.current = (batchRows[index + 1] ?? batchRows[index - 1])?.id ?? ''
    onChangeBatch(batchRows.filter((row) => row.id !== id))
  }

  return (
    <div className="flex flex-col gap-3">
      {/* WF-05 — the two halves are named for what they check, so "every thread got 200" and
          "exactly one thread got 200" can't be mistaken for each other. */}
      <div ref={perThreadRef} className="flex flex-col gap-1" role="group" aria-labelledby={`${groupId}-each`}>
        <span className="flex items-center gap-1 text-[10px] text-muted-foreground">
          <span id={`${groupId}-each`} className="font-medium text-foreground/80">Each thread</span>
          <Tooltip>
            <TooltipTrigger
              className="inline-flex h-6 w-6 items-center justify-center rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
              aria-label="About each-thread rules"
            >
              <Info size={11} aria-hidden="true" />
            </TooltipTrigger>
            <TooltipContent side="top" align="start" className="leading-relaxed">
              Each thread must pass these rules — they are checked against every thread's own response.
            </TooltipContent>
          </Tooltip>
        </span>
        {perThreadRows.map((row) => (
          <div key={row.id} data-row-id={row.id} className="flex items-center gap-1 flex-wrap">
            <Select
              value={row.type}
              onValueChange={(type: PerThreadAssertionType | null) => {
                if (!type) return
                updatePerThreadRow(row.id, {
                  type,
                  operator: type === 'status' ? 'eq' : type === 'field' ? 'eq' : type === 'arrayLength' ? 'eq' : '',
                })
              }}
            >
              <SelectTrigger size="sm" className="h-6 w-32 text-[11px]" aria-label="Assertion type" disabled={disabled}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.entries(PER_THREAD_TYPE_LABELS) as [PerThreadAssertionType, string][]).map(([value, label]) => (
                  <SelectItem key={value} value={value} className="text-xs">
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {(row.type === 'field' || row.type === 'arrayLength') && (
              <Input
                className={cn('h-6 w-28 text-[11px] font-mono', pathEmpty(row) && 'border-destructive')}
                placeholder="data.id"
                {...invalidProps(pathEmpty(row))}
                value={row.path}
                onChange={(e) => updatePerThreadRow(row.id, { path: e.target.value })}
                aria-label="Field path"
                disabled={disabled}
              />
            )}

            {row.type === 'status' && (
              <Select value={row.operator} onValueChange={(operator) => updatePerThreadRow(row.id, { operator: operator ?? '' })}>
                <SelectTrigger size="sm" className="h-6 w-20 text-[11px]" aria-label="Status operator" disabled={disabled}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="eq" className="text-xs">is</SelectItem>
                  <SelectItem value="neq" className="text-xs">is not</SelectItem>
                </SelectContent>
              </Select>
            )}

            {row.type === 'field' && (
              <Select value={row.operator} onValueChange={(operator) => updatePerThreadRow(row.id, { operator: operator ?? '' })}>
                <SelectTrigger size="sm" className="h-6 w-24 text-[11px]" aria-label="Field operator" disabled={disabled}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="eq" className="text-xs">equals</SelectItem>
                  <SelectItem value="neq" className="text-xs">not equals</SelectItem>
                  <SelectItem value="exists" className="text-xs">exists</SelectItem>
                </SelectContent>
              </Select>
            )}

            {row.type === 'arrayLength' && (
              <Select value={row.operator} onValueChange={(operator) => updatePerThreadRow(row.id, { operator: operator ?? '' })}>
                <SelectTrigger size="sm" className="h-6 w-16 text-[11px]" aria-label="Array length operator" disabled={disabled}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(['eq', 'lte', 'gte'] as const).map((op) => (
                    <SelectItem key={op} value={op} className="text-xs">{COUNT_OPERATOR_LABELS[op]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}

            {row.type === 'status' && (
              <Input
                type="number"
                className={cn('h-6 w-16 text-[11px] font-mono', valueEmpty(row) && 'border-destructive')}
                placeholder="e.g. 201"
                {...invalidProps(valueEmpty(row))}
                value={row.expected}
                onChange={(e) => updatePerThreadRow(row.id, { expected: e.target.value })}
                aria-label="Expected status code"
                disabled={disabled}
              />
            )}

            {row.type === 'field' && row.operator !== 'exists' && (
              <Input
                className="h-6 w-24 text-[11px] font-mono"
                placeholder="value"
                value={row.expected}
                onChange={(e) => updatePerThreadRow(row.id, { expected: e.target.value })}
                aria-label="Expected field value"
                disabled={disabled}
              />
            )}

            {row.type === 'arrayLength' && (
              <Input
                type="number"
                className={cn('h-6 w-16 text-[11px] font-mono', valueEmpty(row) && 'border-destructive')}
                placeholder="e.g. 10"
                {...invalidProps(valueEmpty(row))}
                value={row.expected}
                onChange={(e) => updatePerThreadRow(row.id, { expected: e.target.value })}
                aria-label="Expected array length"
                disabled={disabled}
              />
            )}

            {row.type === 'schema' && (
              <Select value={row.resourceId || undefined} onValueChange={(resourceId) => updatePerThreadRow(row.id, { resourceId: resourceId ?? '' })}>
                <SelectTrigger
                  size="sm"
                  className={cn('h-6 w-40 text-[11px]', !row.resourceId && 'border-destructive')}
                  aria-label="Resource"
                  disabled={disabled}
                  {...invalidProps(!row.resourceId)}
                >
                  <SelectValue placeholder="Select resource…" />
                </SelectTrigger>
                <SelectContent>
                  {resources.map((r) => (
                    <SelectItem key={r.id} value={r.id} className="text-xs font-mono">{r.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}

            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-6 w-6 p-0 text-muted-foreground hover:text-destructive shrink-0"
              onClick={() => removePerThreadRow(row.id)}
              aria-label="Remove assertion rule"
              disabled={disabled}
            >
              <X size={11} />
            </Button>
          </div>
        ))}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-6 px-1.5 text-[10px] text-muted-foreground self-start flex items-center gap-1"
          onClick={() => onChangePerThread([...perThreadRows, newPerThreadRow()])}
          disabled={disabled}
          data-add-row=""
        >
          <Plus size={10} />
          Add rule
        </Button>
      </div>

      <div ref={batchRef} className="flex flex-col gap-1" role="group" aria-labelledby={`${groupId}-batch`}>
        <span className="flex items-center gap-1 text-[10px] text-muted-foreground">
          <span id={`${groupId}-batch`} className="font-medium text-foreground/80">Whole batch</span>
          <Tooltip>
            <TooltipTrigger
              className="inline-flex h-6 w-6 items-center justify-center rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
              aria-label="About whole-batch rules"
            >
              <Info size={11} aria-hidden="true" />
            </TooltipTrigger>
            <TooltipContent side="top" align="start" className="leading-relaxed">
              The whole batch must pass these rules — they count responses by status across all of this step's threads.
              Example: 5 threads redeem one coupon. “Each thread: status is 200” fails as soon as one thread is
              refused; “Whole batch: exactly 1 response with status 200” passes when one wins and four are refused.
            </TooltipContent>
          </Tooltip>
        </span>
        {threadCount > 1 && !hasSavedBatchRule && <UnguardedRaceWarning threadCount={threadCount} />}
        {batchRows.map((row) => (
          <div key={row.id} data-row-id={row.id} className="flex items-center gap-1">
            <span className="text-[10px] text-muted-foreground shrink-0">Status</span>
            <Input
              type="number"
              className={cn('h-6 w-16 text-[11px] font-mono', row.status.trim() === '' && 'border-destructive')}
              placeholder="e.g. 201"
              {...invalidProps(row.status.trim() === '')}
              value={row.status}
              onChange={(e) => updateBatchRow(row.id, { status: e.target.value })}
              aria-label="Batch rule status code"
              disabled={disabled}
            />
            <span className="text-[10px] text-muted-foreground shrink-0">count</span>
            <Select value={row.operator} onValueChange={(operator: 'eq' | 'lte' | 'gte' | null) => { if (operator) updateBatchRow(row.id, { operator }) }}>
              <SelectTrigger size="sm" className="h-6 w-16 text-[11px]" aria-label="Batch rule count operator" disabled={disabled}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(['eq', 'lte', 'gte'] as const).map((op) => (
                  <SelectItem key={op} value={op} className="text-xs">{COUNT_OPERATOR_LABELS[op]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input
              type="number"
              className={cn('h-6 w-16 text-[11px] font-mono', row.expected.trim() === '' && 'border-destructive')}
              placeholder="e.g. 1"
              {...invalidProps(row.expected.trim() === '')}
              value={row.expected}
              onChange={(e) => updateBatchRow(row.id, { expected: e.target.value })}
              aria-label="Batch rule expected count"
              disabled={disabled}
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-6 w-6 p-0 text-muted-foreground hover:text-destructive shrink-0"
              onClick={() => removeBatchRow(row.id)}
              aria-label="Remove batch rule"
              disabled={disabled}
            >
              <X size={11} />
            </Button>
          </div>
        ))}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-6 px-1.5 text-[10px] text-muted-foreground self-start flex items-center gap-1"
          onClick={() => onChangeBatch([...batchRows, newBatchRuleRow()])}
          disabled={disabled}
          data-add-row=""
        >
          <Plus size={10} />
          Add rule
        </Button>
      </div>
    </div>
  )
}
