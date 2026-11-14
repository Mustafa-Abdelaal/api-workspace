import { Fragment, useState } from 'react'
import type { ReactNode } from 'react'
import { ChevronRight, X, Plus } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { VariableInput } from '@/features/request/components/VariableInput'
import type { VariableSuggestion } from '@/hooks/useAllVariableSuggestions'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { editFormRowChildren, formItemName, formRowChildren, formRowKind, formRowPath, isNestedFormRow, nestedFormRowSummary, newFormRowChild, retypeFormRow } from '@/lib/serializeBody'
import type { FormRowKind } from '@/lib/serializeBody'
import type { StepBodyRowDraft } from '@/lib/stepDraft'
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
}

/**
 * Local-state Form-mode body row editor for a Scenario Step — the default
 * authoring surface for the step body (Raw/JSON stays available as the
 * explicit secondary mode, see docs/rules/postman-ui.md "Form-First Input
 * Principle"). Mirrors `StepHeaderRows`'s local-state pattern plus an
 * enabled toggle and the same per-row "Sent as" type, matching `FormBodyEditor`'s row shape —
 * an Object or List row opens under its arrow into indented rows of its own.
 */
export function StepBodyRows({ rows, onChange, suggestions, disabled, fields, label }: StepBodyRowsProps) {
  // Which Object and List rows are open; a top-level one starts open, a deeper one closed,
  // matching the request's Form body (`FormBodyEditor`).
  const [openOverrides, setOpenOverrides] = useState<Record<string, boolean>>({})
  const hasNestedRows = rows.some(isNestedFormRow)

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
   * names of the rows above it ("address"), so a nested control reads "address › street". */
  function renderRow(row: StepBodyRowDraft, ancestors: string[], depth: number, dimmed: boolean, itemIndex?: number, parentPath = ''): ReactNode {
    const kind = formRowKind(row)
    const nested = kind === 'object' || kind === 'list'
    const open = nested && isOpen(row.id, depth)
    const name = formRowPath(parentPath, itemIndex !== undefined ? formItemName(itemIndex) : row.key || 'unnamed')
    // Where two editors share a dialog (an Example's request and response bodies), nested
    // controls are named with the editor's label too.
    const scopedName = label && depth > 0 ? `${label} ${name}` : name
    const children = nested ? formRowChildren(row) : []
    const childDimmed = dimmed || !row.enabled
    return (
      <Fragment key={row.id}>
        <div className={cn('flex items-center gap-1', childDimmed && 'opacity-50')}>
          <Checkbox
            checked={row.enabled}
            onCheckedChange={(checked) => updateRow(ancestors, row.id, { enabled: checked === true })}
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
                  onChange={(key) => updateRow(ancestors, row.id, { key })}
                  suggestions={suggestions}
                  placeholder="key"
                  aria-label={`${label ? `${label}: row key` : 'Body row key'}${depth === 0 ? '' : ` in ${parentPath}`}`}
                  className="h-6 text-[11px]"
                  chips
                />
              </div>
            )}
            {depth === 0 && itemIndex === undefined && fields?.some((f) => f.required && f.name === row.key) && (
              <FieldFlags required nullable={false} side="request" className="shrink-0 self-center" />
            )}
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
                onChange={(value) => updateRow(ancestors, row.id, { value })}
                suggestions={suggestions}
                placeholder="value"
                aria-label={`${label ? `${label}: row value` : 'Body row value'}${depth === 0 ? '' : ` of ${name}`}`}
                className="h-6 text-[11px]"
                chips
              />
            )}
          </div>
          <Select
            value={kind}
            onValueChange={(next) => retypeRow(ancestors, row, next as FormRowKind)}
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
            aria-label={depth > 0 ? `Remove ${scopedName}` : label ? `Remove ${label} row` : 'Remove body row'}
            disabled={disabled}
          >
            <X size={11} />
          </Button>
        </div>

        {open && (
          <>
            {children.map((child, i) =>
              renderRow(child, [...ancestors, row.id], depth + 1, childDimmed, kind === 'list' ? i : undefined, name),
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
    <div className="flex flex-col gap-1">
      {rows.map((row) => renderRow(row, [], 0, false))}
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="h-6 px-1.5 text-[10px] text-muted-foreground self-start flex items-center gap-1"
        onClick={addRow}
        disabled={disabled}
      >
        <Plus size={10} />
        Add Row
      </Button>
    </div>
  )
}
