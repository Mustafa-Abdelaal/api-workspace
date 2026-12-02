import { Fragment, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { AlertTriangle, CircleAlert, ChevronRight, Info, Plus, X, FileCode2, Sparkles, Unlink } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useUIStore } from '@/lib/store'
import { playNestedRowAdd, playRowAdd, playRowRemove, playTick } from '@/lib/sakuga/playRow'
import { useExecutionStore } from '@/stores/executionStore'
import { FieldFlags } from '@/features/fields/components/FieldFlags'
import { FieldNote } from '@/components/FieldNote'
import { fieldNoteId, findFieldNote } from '@/lib/fieldNotes'
import { CreateDTOFromBodyDialog } from '@/features/dtos/components/CreateDTOFromBodyDialog'
import { VariableInput } from '@/features/request/components/VariableInput'
import { EnumValueInput } from '@/features/request/components/EnumValueInput'
import { useNestedResourceFields } from '@/features/fields/queries/useFieldList'
import { isOffEnumValue, offEnumMessage } from '@/lib/enumValue'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { editFormRowChildren, formItemName, formRowChildren, formRowKind, formRowPath, isNestedFormRow, nestedFormRowSummary, newFormRowChild, retypeFormRow } from '@/lib/serializeBody'
import type { FormRowKind } from '@/lib/serializeBody'
import { bodyErrorMessages, messagesForPath } from '@/lib/bodyErrorPaths'
import { useAllVariableSuggestions } from '@/hooks/useAllVariableSuggestions'
import type { ExecutionResponse } from '@/types/execution'
import type { Field } from '@/types/field'
import type { FormBodyRow } from '@/types/request'
import { useChangeMarks, lineForRow, ghostLines } from '@/components/journal/HistoryChangesContext'
import { ChangedValueLine, GhostRow, CHANGED_ROW_CLASS } from '@/components/journal/ChangeMarks'

const EMPTY_ROWS: FormBodyRow[] = []

const MAX_INDENT_LEVELS = 4

const KIND_LABELS: Record<FormRowKind, string> = {
  text: 'Text',
  number: 'Number',
  boolean: 'True/false',
  null: 'Empty (null)',
  list: 'List',
  object: 'Object',
}

interface FormBodyEditorProps {
  tabId: string
  dtoFields: Field[]
  endpointId?: string
  endpointName?: string | null
  projectId?: string
  hasDTO?: boolean
  /** Source-managed (ADR 038 §4): sample rows read as samples, and a key the request schema
   *  doesn't have reads "not in the contract". */
  managed?: boolean
  /** The team's notes; a row shows the one keyed `body:<dotted path>` under it. */
  fieldNotes?: Record<string, string> | null
  onNavigateToContract?: () => void
}

export function FormBodyEditor({
  tabId,
  dtoFields,
  endpointId,
  endpointName,
  projectId,
  hasDTO,
  managed = false,
  fieldNotes,
  onNavigateToContract,
}: FormBodyEditorProps) {
  const rows          = useUIStore((s) => s.formRows[tabId] ?? EMPTY_ROWS)
  const addFormRow    = useUIStore((s) => s.addFormRow)
  const updateFormRow = useUIStore((s) => s.updateFormRow)
  const removeFormRow = useUIStore((s) => s.removeFormRow)
  const variableSuggestions = useAllVariableSuggestions(projectId)
  // A History tab marks what differs from its recording on the row (null in every other tab).
  const marks = useChangeMarks()

  const [dialogOpen, setDialogOpen] = useState(false)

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

  const fieldByName = new Map<string, Field>(dtoFields.map((f) => [f.name, f]))
  // The fields of the Resources an Object or List field links to, so a nested row finds its own.
  const nestedFields = useNestedResourceFields(dtoFields)
  const filledRows = rows.filter((r) => r.enabled && r.key.trim() !== '')
  const showSaveButton = filledRows.length > 0 && !hasDTO && !!endpointId && !!projectId

  // Which Object and List rows are open; a top-level one starts open, like the first
  // level of the response tree, and a deeper one starts closed.
  const [openOverrides, setOpenOverrides] = useState<Record<string, boolean>>({})
  const hasNestedRows = rows.some(isNestedFormRow)

  function isOpen(rowId: string, depth: number) {
    return openOverrides[rowId] ?? depth === 0
  }

  function setOpen(rowId: string, open: boolean) {
    setOpenOverrides((current) => ({ ...current, [rowId]: open }))
  }

  // Persistence happens only via RequestPanel's manual Save action; the
  // unsaved-changes dot is derived from a draft-vs-saved diff (see
  // `lib/endpointDraftDiff.ts`), so row edits no longer need to flag it themselves.
  function handleAddFormRow() {
    addFormRow(tabId)
  }

  // `ancestors` are the ids from the top-level row down to the row's parent; a top-level
  // row has none. A nested edit rewrites its top-level row's value and fields together.
  function editChildren(ancestors: string[], edit: (children: FormBodyRow[]) => FormBodyRow[]) {
    const [topId, ...path] = ancestors
    const top = rows.find((r) => r.id === topId)
    if (!top) return
    const { value, children } = editFormRowChildren(top, path, edit)
    updateFormRow(tabId, topId, { value, children })
  }

  function handleUpdateFormRow(ancestors: string[], rowId: string, patch: Partial<Omit<FormBodyRow, 'id'>>) {
    if (ancestors.length === 0) updateFormRow(tabId, rowId, patch)
    else editChildren(ancestors, (children) => children.map((c) => (c.id === rowId ? { ...c, ...patch } : c)))
  }

  function handleRetypeRow(ancestors: string[], row: FormBodyRow, kind: FormRowKind) {
    const { value, literal, children } = retypeFormRow(row, kind)
    handleUpdateFormRow(ancestors, row.id, { value, literal, children })
    if (kind === 'object' || kind === 'list') setOpen(row.id, true)
  }

  function handleRemoveFormRow(ancestors: string[], rowId: string) {
    if (ancestors.length === 0) removeFormRow(tabId, rowId)
    else editChildren(ancestors, (children) => children.filter((c) => c.id !== rowId))
  }

  function handleAddChild(ancestors: string[], row: FormBodyRow) {
    editChildren([...ancestors, row.id], (children) => [...children, newFormRowChild()])
    setOpen(row.id, true)
  }

  // The rails stop growing at a fixed depth so the key input keeps its room however deep a
  // body goes; every control is named by its path, so depth is not carried by the rails alone.
  function renderIndent(depth: number) {
    return Array.from({ length: Math.min(depth, MAX_INDENT_LEVELS) }, (_, i) => (
      <span key={i} aria-hidden="true" className="ml-1 w-2 shrink-0 self-stretch border-l border-border" />
    ))
  }

  /** A row, and when it is an open Object or List, its fields or items under it. `itemIndex`
   * is set for a List item, which has no key and no visible label — its controls are named by its place; `parentPath` is the
   * names of the rows above it ("address"), so a nested control reads "address › street".
   * `parentNotePath` is the dotted path of the row above, which its team note is keyed under
   * (`body:address.street`); null inside a List, whose items have no key and no notes.
   * `scope` is the contract's fields at this level (a keyed row finds its own there); a List
   * item has none of its own, and its fields are looked up in `itemScope`, its element's fields.
   * `parentErrorPath` is this row's dotted error path ("address", "items.0"); the row's own path
   * is built from it (an empty key gets path '' and is never marked). */
  function renderRow(
    row: FormBodyRow,
    ancestors: string[],
    depth: number,
    dimmed: boolean,
    itemIndex?: number,
    parentPath = '',
    parentNotePath: string | null = '',
    scope?: Field[],
    itemScope?: Field[],
    parentErrorPath = '',
  ): ReactNode {
    const meta = itemIndex !== undefined ? undefined : depth === 0 ? fieldByName.get(row.key) : scope?.find((f) => f.name === row.key)
    const ownNotePath = itemIndex !== undefined || parentNotePath === null ? null : parentNotePath ? `${parentNotePath}.${row.key}` : row.key
    const note = ownNotePath && row.key ? findFieldNote(fieldNotes, 'body', ownNotePath) : undefined
    const noteId = note ? fieldNoteId(tabId, row.id) : undefined
    // A key the request schema doesn't have any more stays in the team's body until removed (ADR 038 §3).
    const notInContract = managed && hasDTO && depth === 0 && row.key.trim() !== '' && !meta
    const kind = formRowKind(row)
    const nested = kind === 'object' || kind === 'list'
    const open = nested && isOpen(row.id, depth)
    const name = formRowPath(parentPath, itemIndex !== undefined ? formItemName(itemIndex) : row.key || 'unnamed')
    // Laravel's dotted path for this row: top-level `name`, `address.street`, `items.0.name`.
    const errorPath = itemIndex !== undefined
      ? parentErrorPath ? `${parentErrorPath}.${itemIndex}` : String(itemIndex)
      : parentErrorPath ? `${parentErrorPath}.${row.key}` : row.key
    // This row's own messages plus any descendant row's (a closed row still shows the problem),
    // minus the paths the user edited since this response arrived.
    const errorTexts =
      errorPath && !clearedPaths.includes(errorPath) ? messagesForPath(errorMessages, errorPath, clearedPaths) : []
    const children = nested ? formRowChildren(row) : []
    const childDimmed = dimmed || !row.enabled

    /** The user touched this row: its mark clears at once and only comes back with a new response. */
    const update = (patch: Partial<Omit<FormBodyRow, 'id'>>) => {
      clearMark(errorPath)
      handleUpdateFormRow(ancestors, row.id, patch)
    }
    // An Object's fields, or a List's element's fields; a List item's are its own element's.
    const childScope = itemIndex !== undefined ? itemScope : meta?.resource_id ? nestedFields.get(meta.resource_id) : undefined
    const allowed = !nested && kind !== 'null' && meta?.type === 'enum' && meta.enum_values?.length ? meta.enum_values : null
    const offEnum = allowed !== null && isOffEnumValue(row.value, allowed)
    const description = meta?.description?.trim() || null
    const hintId = description ? `${fieldNoteId(tabId, row.id)}-hint` : undefined
    const enumNoteId = offEnum ? `${fieldNoteId(tabId, row.id)}-enum` : undefined
    const errorId = errorTexts.length ? `${fieldNoteId(tabId, row.id)}-error` : undefined
    const describedBy = [hintId, enumNoteId, noteId, errorId].filter(Boolean).join(' ') || undefined
    const valueLabel = `${depth === 0 ? 'Row value' : `Row value of ${name}`}${row.sample ? ' (sample)' : ''}`
    // The contract's example, else its default, shows in an empty value.
    const placeholder = meta?.example ? `e.g. ${meta.example}` : meta?.default_value ? `default: ${meta.default_value}` : 'value'
    const hintIndent = depth === 0 ? 'pl-8' : 'pl-12'
    // A History tab marks a top-level row that differs from its recording (nested fields travel with their row).
    const mark = marks && depth === 0 ? lineForRow(marks.lines, 'body', row, rows) : null
    return (
      <Fragment key={row.id}>
        <div
          data-kv-row
          data-kv-depth={depth}
          className={cn(
            'group/mark grid grid-cols-[20px_minmax(168px,1fr)_minmax(0,1fr)_104px_28px] items-center gap-1 px-2 py-0.5',
            (dimmed || !row.enabled) && 'opacity-50',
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
              update({ enabled: e.target.checked })
            }}
            className="h-3.5 w-3.5 rounded border-border accent-foreground cursor-pointer"
            aria-label={`Enable row ${name}`}
          />

          {/* Key — with an open/close arrow on an Object or List */}
          <div className="flex items-center gap-1 min-w-0 self-stretch">
            {renderIndent(depth)}
            {nested ? (
              <button
                type="button"
                onClick={() => setOpen(row.id, !open)}
                className="h-6 w-6 shrink-0 self-center flex items-center justify-center rounded text-muted-foreground hover:text-foreground transition-colors"
                aria-expanded={open}
                aria-label={`${open ? 'Collapse' : 'Expand'} ${name}`}
              >
                <ChevronRight size={12} className={cn('transition-transform', open && 'rotate-90')} />
              </button>
            ) : (
              (depth > 0 || hasNestedRows) && <span aria-hidden="true" className="w-6 shrink-0" />
            )}
            {itemIndex !== undefined ? (
              <span aria-hidden="true" className="flex-1 min-w-0" />
            ) : (
              <VariableInput
                value={row.key}
                onChange={(value) => update({ key: value })}
                suggestions={variableSuggestions}
                placeholder="key"
                className="h-7 flex-1 min-w-0 rounded bg-muted/30 border-border px-2 focus-visible:ring-1 focus-visible:ring-ring"
                aria-label={depth === 0 ? 'Row key' : `Row key in ${parentPath}`}
                chips
              />
            )}
            {meta && (
              <span className="hidden @min-[520px]:inline self-center text-[11px] font-mono shrink-0 text-muted-foreground">
                {meta.type}
              </span>
            )}
            {meta && <FieldFlags required={meta.required} nullable={false} side="request" className="shrink-0 self-center" />}
            {/* At every width: an icon when narrow, the word when there's room (A11Y-07) */}
            {row.sample && (
              <span
                className="self-center shrink-0 inline-flex items-center text-[11px] text-muted-foreground"
                title="From the contract's example or default, or a value Postboy made up when it has none. Sent as shown when on; edit it to keep your own."
              >
                <Sparkles size={11} aria-hidden="true" className="@min-[520px]:hidden" />
                <span className="sr-only @min-[520px]:not-sr-only">sample</span>
              </span>
            )}
            {notInContract && (
              <span className="self-center shrink-0 inline-flex items-center text-[11px] text-muted-foreground" title="The request schema no longer has this key">
                <Unlink size={11} aria-hidden="true" className="@min-[520px]:hidden" />
                <span className="sr-only @min-[520px]:not-sr-only">not in the contract</span>
              </span>
            )}
            {errorTexts.length > 0 && (
              <CircleAlert size={11} aria-hidden="true" className="self-center shrink-0 text-red-700 dark:text-red-400" />
            )}
            {errorId && <span id={errorId} className="sr-only">{errorTexts.join(' ')}</span>}
          </div>

          {/* Value — an Object or List shows how many fields or items it has instead of its JSON */}
          {nested ? (
            // A mouse shortcut for the arrow, which is the one keyboard stop for opening the row.
            <button
              type="button"
              tabIndex={-1}
              onClick={() => setOpen(row.id, !open)}
              className="h-7 min-w-0 flex items-center rounded border border-border px-2 text-xs text-muted-foreground hover:text-foreground transition-colors"
              aria-expanded={open}
            >
              <span className="truncate">{nestedFormRowSummary(kind, children.length)}</span>
            </button>
          ) : allowed ? (
            <EnumValueInput
              value={row.value}
              onChange={(value) => update({ value })}
              allowed={allowed}
              labels={meta?.enum_labels ?? null}
              suggestions={variableSuggestions}
              label={valueLabel}
              name={name}
              aria-describedby={describedBy}
              sample={row.sample}
            />
          ) : (
            // A sample (ADR 038 §4) reads muted: it is sent as shown, and typing makes it the team's value.
            <VariableInput
              value={row.value}
              onChange={(value) => update({ value })}
              suggestions={variableSuggestions}
              placeholder={placeholder}
              className={cn(
                'h-7 rounded bg-muted/30 border-border px-2 focus-visible:ring-1 focus-visible:ring-ring',
                row.sample && 'text-muted-foreground',
              )}
              aria-label={valueLabel}
              aria-describedby={describedBy}
              chips
            />
          )}

          {/* Sent as — Text sends the value as a string; the other types send it as that type */}
          <Select
            value={kind}
            onValueChange={(next) => handleRetypeRow(ancestors, row, next as FormRowKind)}
          >
            <SelectTrigger
              size="sm"
              className="h-7 w-[104px] text-xs"
              aria-label={`Sent as for ${name}`}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(KIND_LABELS) as FormRowKind[]).map((option) => (
                <SelectItem key={option} value={option} className="text-xs">
                  {KIND_LABELS[option]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Delete — not on a sample: the contract's field would come straight back */}
          {row.sample ? (
            <span aria-hidden="true" />
          ) : (
            <button
              type="button"
              onClick={(e) => {
                playRowRemove(e.currentTarget)
                handleRemoveFormRow(ancestors, row.id)
              }}
              className="h-7 w-7 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors rounded"
              aria-label={`Remove row ${name}`}
            >
              <X size={12} />
            </button>
          )}
        </div>
        {marks && mark && <ChangedValueLine line={mark} label={`Revert row ${row.key}`} onRevert={() => marks.revert(mark)} />}
        {/* The contract's description of the field, then a warning, then the team's note */}
        {description && hintId && (
          <p id={hintId} className={cn('flex items-start gap-1 pr-2 pb-1 text-[11px] leading-snug text-muted-foreground', hintIndent)}>
            <Info size={11} aria-hidden="true" className="mt-px shrink-0" />
            <span className="min-w-0 break-words">{description}</span>
          </p>
        )}
        {offEnum && enumNoteId && (
          <p id={enumNoteId} className={cn('flex items-start gap-1 pr-2 pb-1 text-[11px] leading-snug text-amber-700 dark:text-amber-400', hintIndent)}>
            <AlertTriangle size={11} aria-hidden="true" className="mt-px shrink-0" />
            <span className="min-w-0 break-words">{offEnumMessage(allowed, meta?.enum_labels ?? null)}</span>
          </p>
        )}
        {note && noteId && (
          <FieldNote id={noteId} note={note} className={cn('pr-2 pb-1', hintIndent)} />
        )}

        {open && (
          <>
            {children.map((child, i) =>
              kind === 'list'
                ? renderRow(child, [...ancestors, row.id], depth + 1, childDimmed, i, name, null, undefined, childScope, errorPath)
                : renderRow(child, [...ancestors, row.id], depth + 1, childDimmed, undefined, name, ownNotePath, childScope, undefined, errorPath),
            )}
            <div
              data-kv-add
              className={cn(
                'grid grid-cols-[20px_minmax(168px,1fr)_minmax(0,1fr)_104px_28px] items-center gap-1 px-2 py-0.5',
                childDimmed && 'opacity-50',
              )}
            >
              <span />
              <div className="flex items-center gap-1 min-w-0 self-stretch">
                {renderIndent(depth + 1)}
                <span aria-hidden="true" className="w-6 shrink-0" />
                <button
                  type="button"
                  onClick={(e) => {
                    handleAddChild(ancestors, row)
                    playNestedRowAdd(e.currentTarget)
                  }}
                  className="flex items-center gap-1 h-6 px-2 self-center text-xs text-muted-foreground hover:text-foreground border border-border rounded transition-colors"
                  aria-label={`${kind === 'list' ? 'Add item to' : 'Add field to'} ${name}`}
                >
                  <Plus size={11} />
                  {kind === 'list' ? 'Add item' : 'Add field'}
                </button>
              </div>
            </div>
          </>
        )}
      </Fragment>
    )
  }

  return (
    <div className="@container flex flex-col gap-0" data-kv-editor>
      {/* Column headers */}
      <div className="grid grid-cols-[20px_minmax(168px,1fr)_minmax(0,1fr)_104px_28px] items-center gap-1 px-2 pt-2 pb-1">
        <span />
        <span className="text-[10px] uppercase tracking-wide text-muted-foreground">Key</span>
        <span className="text-[10px] uppercase tracking-wide text-muted-foreground">Value</span>
        <span className="text-[10px] uppercase tracking-wide text-muted-foreground">Sent as</span>
        <span />
      </div>

      {/* Rows */}
      {rows.map((row) => renderRow(row, [], 0, false))}
      {marks && ghostLines(marks.lines, 'body', rows).map((line) => (
        <GhostRow key={`${line.key}:${line.index}`} line={line} onRestore={() => marks.revert(line)} />
      ))}

      {/* Footer actions */}
      <div className="flex items-center gap-2 px-2 py-2">
        <button
          type="button"
          onClick={(e) => {
            handleAddFormRow()
            playRowAdd(e.currentTarget, '[data-kv-depth="0"]')
          }}
          className="flex items-center gap-1 h-7 px-3 text-xs text-muted-foreground hover:text-foreground border border-border rounded transition-colors"
        >
          <Plus size={11} />
          Add Row
        </button>

        {showSaveButton && (
          <button
            type="button"
            onClick={() => setDialogOpen(true)}
            className="flex items-center gap-1 h-7 px-3 text-xs text-muted-foreground hover:text-foreground border border-border rounded transition-colors"
          >
            <FileCode2 size={11} />
            Save as Request Schema
          </button>
        )}
      </div>

      {dialogOpen && endpointId && projectId && (
        <CreateDTOFromBodyDialog
          open={dialogOpen}
          onClose={() => setDialogOpen(false)}
          endpointId={endpointId}
          endpointName={endpointName ?? null}
          projectId={projectId}
          rows={rows}
          onSuccess={() => onNavigateToContract?.()}
        />
      )}
    </div>
  )
}
