import { Fragment, useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ChevronRight, CircleAlert, X, Plus } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { VariableInput } from '@/features/request/components/VariableInput'
import type { VariableSuggestion } from '@/hooks/useAllVariableSuggestions'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { editFormRowChildren, formItemName, formRowChildren, formRowKind, formRowPath, isNestedFormRow, nestedFormRowSummary, newFormRowChild, retypeFormRow } from '@/lib/serializeBody'
import type { FormRowKind } from '@/lib/serializeBody'
import type { StepBodyRowDraft } from '@/lib/stepDraft'
import { messagesForPath } from '@/lib/bodyErrorPaths'
import type { Field } from '@/types/field'
import { FieldFlags } from '@/features/fields/components/FieldFlags'
const MAX_INDENT_LEVELS = 4

const KIND_LABELS: Record<FormRowKind, string> = {
  text: 'Text',
  number: 'Number',
  boolean: 'True/false',
  null: 'Empty (null)',
  list: 'List',
  object: 'Object',
}

interface StepBodyRowsProps {
  rows: StepBodyRowDraft[]
  onChange: (rows: StepBodyRowDraft[]) => void
  suggestions: VariableSuggestion[]
  disabled?: boolean
  /** Request DTO fields: a top-level row whose key matches a required field carries the
   *  `required` tag, matching the endpoint's Form body. */
  fields?: Pick<Field, 'name' | 'required'>[]
  /** Prefixes each row's input names (e.g. "Request Body: row key") where more than one body
   *  editor shares a screen; without it the rows read "Body row key". */
  label?: string
  /** Laravel's `errors` from the step's last Send (keyed by dotted path); a named row gets a red
   *  edge and an alert icon, its message on hover and in its accessible description. Undefined
   *  (no Send, a 200, a network error) marks nothing. */
  errors?: Record<string, string[]>
  /** Scopes the top-level row's key, value and remove names to their step ("Step 2 body row key")
   *  where several steps share a screen. */
  stepLabel?: string
}

/**
 * Local-state Form-mode body row editor for a Scenario Step — the default
 * authoring surface for the step body (Raw/JSON stays available as the
 * explicit secondary mode, see docs/rules/postman-ui.md "Form-First Input
 * Principle"). Mirrors `StepHeaderRows`'s local-state pattern plus an
 * enabled toggle and the same per-row "Sent as" type, matching `FormBodyEditor`'s row shape —
 * an Object or List row opens under its arrow into indented rows of its own.
 */
export function StepBodyRows({ rows, onChange, suggestions, disabled, fields, label, errors, stepLabel }: StepBodyRowsProps) {
  const bodyName = stepLabel ? `${stepLabel} body` : 'Body'
  const containerRef = useRef<HTMLDivElement>(null)
  // Where focus goes once a removed row has left the DOM: the row that took its place, else the
  // one above it, else the Add button of the same list — never <body>. `add` is the id of the
  // row whose list's Add button it is ('' for the top level).
  const pendingFocusRef = useRef<{ row: string | null; add: string } | null>(null)

  useEffect(() => {
    const pending = pendingFocusRef.current
    const container = containerRef.current
    if (!pending || !container) return
    pendingFocusRef.current = null
    const rowEl =
      pending.row === null
        ? undefined
        : Array.from(container.querySelectorAll<HTMLElement>('[data-row-id]')).find((el) => el.dataset.rowId === pending.row)
    const el =
      rowEl?.querySelector<HTMLElement>('input[role="combobox"]') ??
      rowEl?.querySelector<HTMLElement>('button[data-remove-row]') ??
      Array.from(container.querySelectorAll<HTMLElement>('[data-add-for]')).find((b) => b.dataset.addFor === pending.add)
    el?.focus()
  }, [rows])

  // Which Object and List rows are open; a top-level one starts open, a deeper one closed,
  // matching the request's Form body (`FormBodyEditor`).
  const [openOverrides, setOpenOverrides] = useState<Record<string, boolean>>({})
  const hasNestedRows = rows.some(isNestedFormRow)
  // Paths the user edited since this `errors` object arrived: they stay cleared until the next one.
  const [editedMarks, setEditedMarks] = useState<{ errors: Record<string, string[]> | undefined; paths: string[] }>({
    errors: undefined,
    paths: [],
  })
  const clearedPaths = editedMarks.errors === errors ? editedMarks.paths : []
  // The sr-only span id is built from React's useId() plus the row id (this editor has no tab id).
  const idPrefix = useId()

  /** The user touched this row: its mark clears at once and only comes back with the next `errors`. */
  function clearMark(path: string) {
    if (!path) return
    setEditedMarks((current) => ({
      errors,
      paths: current.errors === errors ? [...current.paths, path] : [path],
    }))
  }

  function isOpen(rowId: string, depth: number) {
    return openOverrides[rowId] ?? depth === 0
  }

  function setOpen(rowId: string, open: boolean) {
    setOpenOverrides((current) => ({ ...current, [rowId]: open }))
  }

  // `ancestors` are the ids from the top-level row down to the row's parent; a top-level
  // row has none. A nested edit rewrites its top-level row's value and fields together.
  function editChildren(ancestors: string[], edit: (children: StepBodyRowDraft[]) => StepBodyRowDraft[]) {
    const [topId, ...path] = ancestors
    onChange(rows.map((row) => (row.id === topId ? editFormRowChildren(row, path, edit) : row)))
  }

  function updateRow(ancestors: string[], id: string, patch: Partial<StepBodyRowDraft>) {
    const apply = (list: StepBodyRowDraft[]) => list.map((row) => (row.id === id ? { ...row, ...patch } : row))
    if (ancestors.length === 0) onChange(apply(rows))
    else editChildren(ancestors, apply)
  }

  function retypeRow(ancestors: string[], row: StepBodyRowDraft, kind: FormRowKind) {
    const { value, literal, children } = retypeFormRow(row, kind)
    updateRow(ancestors, row.id, { value, literal, children })
    if (kind === 'object' || kind === 'list') setOpen(row.id, true)
  }

  function removeRow(ancestors: string[], id: string) {
    let siblings: StepBodyRowDraft[] = rows
    if (ancestors.length > 0) {
      const [topId, ...path] = ancestors
      const top = rows.find((row) => row.id === topId)
      if (top) editFormRowChildren(top, path, (list) => ((siblings = list), list))
    }
    const index = siblings.findIndex((row) => row.id === id)
    pendingFocusRef.current = {
      row: (siblings[index + 1] ?? siblings[index - 1])?.id ?? null,
      add: ancestors.length > 0 ? ancestors[ancestors.length - 1] : '',
    }
    const drop = (list: StepBodyRowDraft[]) => list.filter((row) => row.id !== id)
    if (ancestors.length === 0) onChange(drop(rows))
    else editChildren(ancestors, drop)
  }

  function addRow() {
    onChange([...rows, { id: crypto.randomUUID(), key: '', value: '', enabled: true }])
  }

  function addChild(ancestors: string[], row: StepBodyRowDraft) {
    editChildren([...ancestors, row.id], (children) => [...children, newFormRowChild()])
    setOpen(row.id, true)
  }

  // The rails stop growing at a fixed depth so the key input keeps its room however deep a
  // body goes; every control is named by its path, so depth is not carried by the rails alone.
  function renderIndent(depth: number) {
    return Array.from({ length: Math.min(depth, MAX_INDENT_LEVELS) }, (_, i) => (
      <span key={i} aria-hidden="true" className="ml-1.5 w-1 shrink-0 self-stretch border-l border-border" />
    ))
  }

  /** A row, and when it is an open Object or List, its fields or items under it. `itemIndex`
   * is set for a List item, which has no key and no visible label — its controls are named by its place; `parentPath` is the
   * names of the rows above it ("address"), so a nested control reads "address › street".
   * `parentErrorPath` is this row's dotted error path ("address", "items.0"); the row's own path
   * is built from it (an empty key gets path '' and is never marked). */
  function renderRow(row: StepBodyRowDraft, ancestors: string[], depth: number, dimmed: boolean, itemIndex?: number, parentPath = '', parentErrorPath = ''): ReactNode {
    const kind = formRowKind(row)
    const nested = kind === 'object' || kind === 'list'
    const open = nested && isOpen(row.id, depth)
    const name = formRowPath(parentPath, itemIndex !== undefined ? formItemName(itemIndex) : row.key || 'unnamed')
    // Where two editors share a dialog (an Example's request and response bodies), nested
    // controls are named with the editor's label too.
    const scopedName = label && depth > 0 ? `${label} ${name}` : name
    // Laravel's dotted path for this row: top-level `name`, `address.street`, `items.0.name`.
    const errorPath = itemIndex !== undefined
      ? parentErrorPath ? `${parentErrorPath}.${itemIndex}` : String(itemIndex)
      : parentErrorPath ? `${parentErrorPath}.${row.key}` : row.key
    // This row's own messages plus any descendant row's (a closed row still shows the problem),
    // minus the paths the user edited since this `errors` object arrived.
    const errorTexts =
      errors && errorPath && !clearedPaths.includes(errorPath) ? messagesForPath(errors, errorPath, clearedPaths) : []
    const errorId = errorTexts.length ? `${idPrefix}-${row.id}-error` : undefined
    const children = nested ? formRowChildren(row) : []
    const childDimmed = dimmed || !row.enabled
    /** The user touched this row: its mark clears at once and only comes back with the next `errors`. */
    const update = (patch: Partial<StepBodyRowDraft>) => {
      clearMark(errorPath)
      updateRow(ancestors, row.id, patch)
    }
    const retype = (next: FormRowKind) => {
      clearMark(errorPath)
      retypeRow(ancestors, row, next)
    }
    return (
      <Fragment key={row.id}>
        <div
          data-row-id={row.id}
          className={cn(
            'flex items-center gap-1',
            childDimmed && 'opacity-50',
            errorTexts.length > 0 && 'shadow-[inset_2px_0_0_0] shadow-red-600 dark:shadow-red-400',
          )}
          title={errorTexts.length > 0 ? errorTexts.join('\n') : undefined}
        >
          <Checkbox
            checked={row.enabled}
            onCheckedChange={(checked) => update({ enabled: checked === true })}
            aria-label={`Enable row ${scopedName}`}
          />
          {/* With nested rows the key column also holds the indent and the arrow, so it gets more room */}
          <div className={cn('min-w-0 flex items-center gap-1 self-stretch', hasNestedRows ? 'flex-[1.4] min-w-40' : 'flex-1')}>
            {renderIndent(depth)}
            {nested ? (
              <button
                type="button"
                onClick={() => setOpen(row.id, !open)}
                className="h-6 w-6 shrink-0 self-center flex items-center justify-center rounded text-muted-foreground hover:text-foreground transition-colors"
                aria-expanded={open}
                aria-label={`${open ? 'Collapse' : 'Expand'} ${label ? `${label} ${name}` : name}`}
                aria-describedby={errorId}
              >
                <ChevronRight size={11} className={cn('transition-transform', open && 'rotate-90')} />
              </button>
            ) : (
              (depth > 0 || hasNestedRows) && <span aria-hidden="true" className="w-6 shrink-0" />
            )}
            {itemIndex !== undefined ? (
              <span aria-hidden="true" className="flex-1 min-w-0" />
            ) : (
              <div className="flex-1 min-w-0 self-center">
                <VariableInput
                  value={row.key}
                  onChange={(key) => update({ key })}
                  suggestions={suggestions}
                  placeholder="key"
                  aria-label={`${label ? `${label}: row key` : `${bodyName} row key`}${depth === 0 ? '' : ` in ${parentPath}`}`}
                  className="h-6 text-[11px]"
                  chips
                />
              </div>
            )}
            {depth === 0 && itemIndex === undefined && fields?.some((f) => f.required && f.name === row.key) && (
              <FieldFlags required nullable={false} side="request" className="shrink-0 self-center" />
            )}
            {errorTexts.length > 0 && (
              <CircleAlert size={11} aria-hidden="true" className="shrink-0 text-red-700 dark:text-red-400" />
            )}
            {errorId && <span id={errorId} className="sr-only">{errorTexts.join(' ')}</span>}
          </div>
          <div className="flex-1 min-w-0">
            {nested ? (
              // A mouse shortcut for the arrow, which is the one keyboard stop for opening the row.
              <button
                type="button"
                tabIndex={-1}
                onClick={() => setOpen(row.id, !open)}
                className="h-6 w-full min-w-0 flex items-center rounded border border-border px-2 text-[11px] text-muted-foreground hover:text-foreground transition-colors"
                aria-expanded={open}
              >
                <span className="truncate">{nestedFormRowSummary(kind, children.length)}</span>
              </button>
            ) : (
              <VariableInput
                value={row.value}
                onChange={(value) => update({ value })}
                suggestions={suggestions}
                placeholder="value"
                aria-label={`${label ? `${label}: row value` : `${bodyName} row value`}${depth === 0 ? '' : ` of ${name}`}`}
                aria-describedby={errorId}
                className="h-6 text-[11px]"
                chips
              />
            )}
          </div>
          <Select
            value={kind}
            onValueChange={(next) => retype(next as FormRowKind)}
            disabled={disabled}
          >
            <SelectTrigger
              size="sm"
              className="h-6 w-[88px] shrink-0 px-1.5 text-[10px]"
              aria-label={`Sent as for ${scopedName}`}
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
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-6 w-6 p-0 text-muted-foreground hover:text-destructive shrink-0"
            onClick={() => removeRow(ancestors, row.id)}
            aria-label={depth > 0 ? `Remove ${scopedName}` : label ? `Remove ${label} row` : `${stepLabel ? `${stepLabel} remove` : 'Remove'} body row`}
            data-remove-row=""
            disabled={disabled}
          >
            <X size={11} />
          </Button>
        </div>

        {open && (
          <>
            {children.map((child, i) =>
              renderRow(child, [...ancestors, row.id], depth + 1, childDimmed, kind === 'list' ? i : undefined, name, errorPath),
            )}
            <div className={cn('flex items-center gap-1 self-stretch', childDimmed && 'opacity-50')}>
              {/* Lines up with the Checkbox column (h-4 w-4) */}
              <span aria-hidden="true" className="w-4 shrink-0" />
              {renderIndent(depth + 1)}
              <span aria-hidden="true" className="w-6 shrink-0" />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-6 px-1.5 text-[10px] text-muted-foreground flex items-center gap-1"
                onClick={() => addChild(ancestors, row)}
                disabled={disabled}
                data-add-for={row.id}
                aria-label={`${kind === 'list' ? 'Add item to' : 'Add field to'} ${label ? `${label} ${name}` : name}`}
              >
                <Plus size={10} />
                {kind === 'list' ? 'Add item' : 'Add field'}
              </Button>
            </div>
          </>
        )}
      </Fragment>
    )
  }

  return (
    <div ref={containerRef} className="flex flex-col gap-1">
      {rows.map((row) => renderRow(row, [], 0, false))}
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="h-6 px-1.5 text-[10px] text-muted-foreground self-start flex items-center gap-1"
        onClick={addRow}
        disabled={disabled}
        data-add-for=""
      >
        <Plus size={10} />
        Add Row
      </Button>
    </div>
  )
}
