import { useEffect, useRef } from 'react'
import { X, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ExtractVariableNameInput, type ExtractTarget } from '@/features/scenarios/components/ExtractVariableNameInput'
import type { ExtractRowDraft } from '@/lib/stepDraft'
import { savesToPersonalOverride } from '@/lib/scenarioVariables'
import type { VariableExtractionScope } from '@/types/scenario'

/** Where a rule that isn't workflow-local also writes its value. */
const PERSISTED_SCOPE_TITLES: Record<Exclude<VariableExtractionScope, 'workflow'>, string> = {
  env: "Also saved to the active environment's variable",
  project: "Also saved to the project's variable",
  global: 'Also saved to your global variable',
}

/** WF-ANY-01: what an `env`/`project` rule does for a member who may not edit the project. */
const PERSONAL_SCOPE_TITLE = "Saved as your personal value (you can't edit shared variables)"

interface StepExtractRowsProps {
  rows: ExtractRowDraft[]
  onChange: (rows: ExtractRowDraft[]) => void
  /** Variables a rule can write to — names this workflow extracts, plus existing variables. */
  targets: ExtractTarget[]
  disabled?: boolean
  /** The member may not edit the project, so `env`/`project` rules write their own Variable
   *  Override instead of the shared variable (WF-ANY-01) — the rows say so. */
  personalWrites?: boolean
  /** An environment governs the Workflow — without one an `env` rule writes nowhere, so it
   *  isn't marked personal. */
  hasEnvironment?: boolean
}

/**
 * Local-state row editor for a Scenario Step's Extract Variables rules — mirrors
 * `StepHeaderRows`' row UX (add/remove affordance, plain inputs) in place of the
 * raw-JSON textarea it replaces (Finding 2/6 follow-up). The variable name is select-or-type
 * (WF-06): a typed name stays inside this workflow; picking an existing variable writes to it,
 * and that scope is shown beside the name (as it is for rules saved before WF-06).
 */
export function StepExtractRows({
  rows,
  onChange,
  targets,
  disabled,
  personalWrites = false,
  hasEnvironment = true,
}: StepExtractRowsProps) {
  const savesPersonally = (row: ExtractRowDraft) => savesToPersonalOverride(row, !personalWrites, hasEnvironment)
  const containerRef = useRef<HTMLDivElement>(null)
  // Where focus goes once a removed row has left the DOM: the row that took its place, else the
  // one above it, else the Add button — never <body>.
  const pendingFocusRef = useRef<string | null>(null)

  useEffect(() => {
    const target = pendingFocusRef.current
    if (target === null) return
    pendingFocusRef.current = null
    const container = containerRef.current
    if (!container) return
    const rows = Array.from(container.querySelectorAll<HTMLElement>('[data-row-id]'))
    const row = rows.find((el) => el.dataset.rowId === target)
    const el = row ? row.querySelector<HTMLElement>('input') : container.querySelector<HTMLElement>('[data-add-row]')
    el?.focus()
  }, [rows])

  function updateRow(id: string, patch: Partial<ExtractRowDraft>) {
    onChange(rows.map((row) => (row.id === id ? { ...row, ...patch } : row)))
  }

  function removeRow(id: string) {
    const index = rows.findIndex((row) => row.id === id)
    pendingFocusRef.current = (rows[index + 1] ?? rows[index - 1])?.id ?? ''
    onChange(rows.filter((row) => row.id !== id))
  }

  function addRow() {
    onChange([...rows, { id: crypto.randomUUID(), jsonPath: '', variableKey: '', scope: 'workflow' }])
  }

  return (
    <div ref={containerRef} className="flex flex-col gap-1">
      {rows.map((row) => (
        <div key={row.id} data-row-id={row.id} className="flex items-center gap-1">
          <Input
            value={row.jsonPath}
            onChange={(e) => updateRow(row.id, { jsonPath: e.target.value })}
            placeholder="jsonPath (e.g. data.token)"
            aria-label="Extract jsonPath"
            className="h-6 text-[11px] font-mono flex-1 min-w-0"
            disabled={disabled}
          />
          <ExtractVariableNameInput
            value={row.variableKey}
            onType={(variableKey) => updateRow(row.id, { variableKey, scope: 'workflow' })}
            onPick={(target) => updateRow(row.id, { variableKey: target.key, scope: target.scope })}
            targets={targets}
            aria-label="Extract variable key"
            className="h-6 text-[11px] flex-1 min-w-0"
            disabled={disabled}
          />
          {row.scope !== 'workflow' && (
            <span
              className="shrink-0 rounded-sm border border-border px-1 text-[10px] leading-4 text-muted-foreground"
              title={savesPersonally(row) ? PERSONAL_SCOPE_TITLE : PERSISTED_SCOPE_TITLES[row.scope]}
            >
              <span className="sr-only">Also saved to </span>
              {row.scope}
              {savesPersonally(row) && ' · personal'}
            </span>
          )}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-6 w-6 p-0 text-muted-foreground hover:text-destructive shrink-0"
            onClick={() => removeRow(row.id)}
            aria-label="Remove extract rule"
            disabled={disabled}
          >
            <X size={11} />
          </Button>
        </div>
      ))}
      {rows.some(savesPersonally) && (
        <p className="text-[10px] text-muted-foreground">
          Environment and project values are saved as your personal value (you can't edit shared variables).
        </p>
      )}
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="h-6 px-1.5 text-[10px] text-muted-foreground self-start flex items-center gap-1"
        onClick={addRow}
        disabled={disabled}
        aria-label="Add rule to extract a value"
        data-add-row=""
      >
        <Plus size={10} aria-hidden="true" />
        Add rule
      </Button>
    </div>
  )
}
