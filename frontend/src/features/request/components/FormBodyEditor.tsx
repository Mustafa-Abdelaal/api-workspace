import { Fragment, useState } from 'react'
import type { ReactNode } from 'react'
import { ChevronRight, Plus, X, FileCode2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useUIStore } from '@/lib/store'
import { FieldFlags } from '@/features/fields/components/FieldFlags'
import { CreateDTOFromBodyDialog } from '@/features/dtos/components/CreateDTOFromBodyDialog'
import { VariableInput } from '@/features/request/components/VariableInput'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { editFormRowChildren, formRowChildren, formRowKind, formRowPath, isNestedFormRow, nestedFormRowSummary, newFormRowChild, retypeFormRow } from '@/lib/serializeBody'
import type { FormRowKind } from '@/lib/serializeBody'
import { useAllVariableSuggestions } from '@/hooks/useAllVariableSuggestions'
import type { Field } from '@/types/field'
import type { FormBodyRow } from '@/types/request'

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
  onNavigateToContract?: () => void
}

export function FormBodyEditor({
  tabId,
  dtoFields,
  endpointId,
  endpointName,
  projectId,
  hasDTO,
  onNavigateToContract,
}: FormBodyEditorProps) {
  const rows          = useUIStore((s) => s.formRows[tabId] ?? EMPTY_ROWS)
  const addFormRow    = useUIStore((s) => s.addFormRow)
  const updateFormRow = useUIStore((s) => s.updateFormRow)
  const removeFormRow = useUIStore((s) => s.removeFormRow)
  const variableSuggestions = useAllVariableSuggestions(projectId)

  const [dialogOpen, setDialogOpen] = useState(false)

  const fieldByName = new Map<string, Field>(dtoFields.map((f) => [f.name, f]))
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
   * is set for a List item, which is named by its place instead of a key; `parentPath` is the
   * names of the rows above it ("address"), so a nested control reads "address › street". */
  function renderRow(row: FormBodyRow, ancestors: string[], depth: number, dimmed: boolean, itemIndex?: number, parentPath = ''): ReactNode {
    const meta = depth === 0 ? fieldByName.get(row.key) : undefined
    const kind = formRowKind(row)
    const nested = kind === 'object' || kind === 'list'
    const open = nested && isOpen(row.id, depth)
    const name = formRowPath(parentPath, itemIndex !== undefined ? `item ${itemIndex}` : row.key || 'unnamed')
    const children = nested ? formRowChildren(row) : []
    const childDimmed = dimmed || !row.enabled
    return (
      <Fragment key={row.id}>
        <div
          className={cn(
            'grid grid-cols-[20px_minmax(168px,1fr)_minmax(0,1fr)_104px_28px] items-center gap-1 px-2 py-0.5',
            (dimmed || !row.enabled) && 'opacity-50',
          )}
        >
          {/* Enabled toggle */}
          <input
            type="checkbox"
            checked={row.enabled}
            onChange={(e) => handleUpdateFormRow(ancestors, row.id, { enabled: e.target.checked })}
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
              <span className="h-7 flex-1 min-w-0 self-center flex items-center rounded border border-dashed border-border px-2 font-mono text-xs text-muted-foreground">
                <span className="truncate" title={name}>item {itemIndex}</span>
              </span>
            ) : (
              <VariableInput
                value={row.key}
                onChange={(value) => handleUpdateFormRow(ancestors, row.id, { key: value })}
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
          ) : (
            <VariableInput
              value={row.value}
              onChange={(value) => handleUpdateFormRow(ancestors, row.id, { value })}
              suggestions={variableSuggestions}
              placeholder="value"
              className="h-7 rounded bg-muted/30 border-border px-2 focus-visible:ring-1 focus-visible:ring-ring"
              aria-label={depth === 0 ? 'Row value' : `Row value of ${name}`}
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

          {/* Delete */}
          <button
            type="button"
            onClick={() => handleRemoveFormRow(ancestors, row.id)}
            className="h-7 w-7 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors rounded"
            aria-label={`Remove row ${name}`}
          >
            <X size={12} />
          </button>
        </div>

        {open && (
          <>
            {children.map((child, i) =>
              renderRow(child, [...ancestors, row.id], depth + 1, childDimmed, kind === 'list' ? i : undefined, name),
            )}
            <div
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
                  onClick={() => handleAddChild(ancestors, row)}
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
    <div className="@container flex flex-col gap-0">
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

      {/* Footer actions */}
      <div className="flex items-center gap-2 px-2 py-2">
        <button
          type="button"
          onClick={handleAddFormRow}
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
