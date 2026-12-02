import { Fragment, useMemo, useState } from 'react'
import { CircleAlert, Plus, X, Download } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useUIStore } from '@/lib/store'
import { playRowAdd, playRowRemove, playTick } from '@/lib/sakuga/playRow'
import { useExecutionStore } from '@/stores/executionStore'
import { VariableInput } from '@/features/request/components/VariableInput'
import { useAllVariableSuggestions } from '@/hooks/useAllVariableSuggestions'
import { bodyErrorMessages, messagesForPath, urlencodedErrorPath } from '@/lib/bodyErrorPaths'
import type { FormBodyRow } from '@/types/request'
import type { ExecutionResponse } from '@/types/execution'
import { useChangeMarks, lineForRow, ghostLines } from '@/components/journal/HistoryChangesContext'
import { ChangedValueLine, GhostRow, CHANGED_ROW_CLASS } from '@/components/journal/ChangeMarks'

const EMPTY_ROWS: FormBodyRow[] = []

interface UrlencodedBodyEditorProps {
  tabId: string
  projectId?: string
}

/**
 * Body editor for `application/x-www-form-urlencoded` — key/value rows that
 * serialize to `key=value&key2=value2` (not JSON, unlike Form mode's rows).
 * "Load from Fields" copies the Fields tab's current rows here so switching
 * encoders on the same fields doesn't require retyping them.
 */
export function UrlencodedBodyEditor({ tabId, projectId }: UrlencodedBodyEditorProps) {
  const rows                    = useUIStore((s) => s.urlencodedRows[tabId] ?? EMPTY_ROWS)
  const formRows                = useUIStore((s) => s.formRows[tabId] ?? EMPTY_ROWS)
  const addUrlencodedRow        = useUIStore((s) => s.addUrlencodedRow)
  const updateUrlencodedRow     = useUIStore((s) => s.updateUrlencodedRow)
  const removeUrlencodedRow     = useUIStore((s) => s.removeUrlencodedRow)
  const loadUrlencodedRowsFromForm = useUIStore((s) => s.loadUrlencodedRowsFromForm)
  const variableSuggestions = useAllVariableSuggestions(projectId)
  // A History tab marks what differs from its recording on the row (null in every other tab).
  const marks = useChangeMarks()

  // This tab's latest response (a Send replaces it; a saved Example's response is not one).
  const response = useExecutionStore((s) => s.tabs[tabId]?.response ?? null)
  const showsRecorded = useExecutionStore((s) => s.tabs[tabId]?.showsRecorded ?? false)
  // Laravel's `errors` from the last 422, keyed by dotted path; recomputed per response object.
  const errorMessages = useMemo(() => (showsRecorded ? {} : bodyErrorMessages(response)), [
    response,
    showsRecorded,
  ])
  // Paths the user edited since this response arrived: they stay cleared until the next response.
  const [editedMarks, setEditedMarks] = useState<{ response: ExecutionResponse | null; paths: string[] }>({
    response: null,
    paths: [],
  })
  const clearedPaths = editedMarks.response === response ? editedMarks.paths : []

  /** The user touched this row: its mark clears at once and only comes back with a new response. */
  function clearMark(path: string) {
    if (!path) return
    setEditedMarks((current) => ({
      response,
      paths: current.response === response ? [...current.paths, path] : [path],
    }))
  }

  const hasFormRows = formRows.some((r) => r.key.trim())

  // The unsaved-changes dot is derived from a draft-vs-saved diff (see
  // `lib/endpointDraftDiff.ts`), so row edits no longer need to flag it themselves.
  function handleAddUrlencodedRow() {
    addUrlencodedRow(tabId)
  }

  function handleUpdateUrlencodedRow(rowId: string, patch: Partial<Omit<FormBodyRow, 'id'>>, errorPath: string) {
    clearMark(errorPath)
    updateUrlencodedRow(tabId, rowId, patch)
  }

  function handleRemoveUrlencodedRow(rowId: string) {
    removeUrlencodedRow(tabId, rowId)
  }

  function handleLoadFromForm() {
    loadUrlencodedRowsFromForm(tabId)
  }

  return (
    <div className="flex flex-col gap-0" data-kv-editor>
      {/* Column headers */}
      <div className="grid grid-cols-[20px_1fr_1fr_auto] items-center gap-1 px-2 pt-2 pb-1">
        <span />
        <span className="text-[10px] uppercase tracking-wide text-muted-foreground">Key</span>
        <span className="text-[10px] uppercase tracking-wide text-muted-foreground">Value</span>
        <span />
      </div>

      {/* Rows */}
      {rows.map((row) => {
        const mark = marks ? lineForRow(marks.lines, 'body', row, rows) : null
        // Laravel's dotted path for this row: `a[b][0]` → `a.b.0`, `tags[]` → `tags`.
        const errorPath = urlencodedErrorPath(row.key)
        // This row's own messages plus any descendant's, minus the paths edited since this response.
        const errorTexts =
          errorPath && !clearedPaths.includes(errorPath) ? messagesForPath(errorMessages, errorPath, clearedPaths) : []
        const errorId = errorTexts.length ? `urlencoded-${row.id}-error` : undefined
        return (
        <Fragment key={row.id}>
        <div
          data-kv-row
          className={cn(
            'group/mark grid grid-cols-[20px_1fr_1fr_auto] items-center gap-1 px-2 py-0.5',
            !row.enabled && 'opacity-50',
            mark && CHANGED_ROW_CLASS,
            errorTexts.length > 0 && 'shadow-[inset_2px_0_0_0] shadow-red-600 dark:shadow-red-400',
          )}
          title={errorTexts.length > 0 ? errorTexts.join('\n') : mark?.kind === 'added' ? `Not in ${marks?.baselineName}` : undefined}
        >
          {/* Enabled toggle */}
          <input
            type="checkbox"
            checked={row.enabled}
            onChange={(e) => {
              playTick(e.currentTarget, e.target.checked)
              handleUpdateUrlencodedRow(row.id, { enabled: e.target.checked }, errorPath)
            }}
            className="h-3.5 w-3.5 rounded border-border accent-foreground cursor-pointer"
            aria-label={`Enable row ${row.key || 'unnamed'}`}
          />

          {/* Key — with the 422 alert icon after it */}
          <div className="flex items-center gap-1 min-w-0">
            <VariableInput
              value={row.key}
              onChange={(value) => handleUpdateUrlencodedRow(row.id, { key: value }, errorPath)}
              suggestions={variableSuggestions}
              placeholder="key"
              className="h-7 flex-1 min-w-0 rounded bg-muted/30 border-border px-2 focus-visible:ring-1 focus-visible:ring-ring"
              aria-label="Row key"
              chips
            />
            {errorTexts.length > 0 && (
              <CircleAlert size={11} aria-hidden="true" className="shrink-0 text-red-700 dark:text-red-400" />
            )}
            {errorId && <span id={errorId} className="sr-only">{errorTexts.join(' ')}</span>}
          </div>

          {/* Value */}
          <VariableInput
            value={row.value}
            onChange={(value) => handleUpdateUrlencodedRow(row.id, { value }, errorPath)}
            suggestions={variableSuggestions}
            placeholder="value"
            className="h-7 rounded bg-muted/30 border-border px-2 focus-visible:ring-1 focus-visible:ring-ring"
            aria-label="Row value"
            aria-describedby={errorId}
            chips
          />

          {/* Delete */}
          <button
            type="button"
            onClick={(e) => {
              playRowRemove(e.currentTarget)
              handleRemoveUrlencodedRow(row.id)
            }}
            className="h-7 w-7 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors rounded"
            aria-label={`Remove row ${row.key || 'unnamed'}`}
          >
            <X size={12} />
          </button>
        </div>
        {marks && mark && <ChangedValueLine line={mark} label={`Revert row ${row.key}`} onRevert={() => marks.revert(mark)} />}
        </Fragment>
        )
      })}
      {marks && ghostLines(marks.lines, 'body', rows).map((line) => (
        <GhostRow key={`${line.key}:${line.index}`} line={line} onRestore={() => marks.revert(line)} />
      ))}

      {/* Footer actions */}
      <div className="flex items-center gap-2 px-2 py-2">
        <button
          type="button"
          onClick={(e) => {
            handleAddUrlencodedRow()
            playRowAdd(e.currentTarget)
          }}
          className="flex items-center gap-1 h-7 px-3 text-xs text-muted-foreground hover:text-foreground border border-border rounded transition-colors"
        >
          <Plus size={11} />
          Add Row
        </button>

        {hasFormRows && (
          <button
            type="button"
            onClick={handleLoadFromForm}
            className="flex items-center gap-1 h-7 px-3 text-xs text-muted-foreground hover:text-foreground border border-border rounded transition-colors"
          >
            <Download size={11} />
            Load from Fields
          </button>
        )}
      </div>
    </div>
  )
}