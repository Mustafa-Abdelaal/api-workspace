import { useEffect, useRef, useState } from 'react'
import { useFocusOnClose } from '@/hooks/useFocusOnClose'
import { Trash2, Layers, Pencil } from 'lucide-react'
import { cn } from '@/lib/utils'
import { enumValueLabel } from '@/lib/enumValue'
import { Button } from '@/components/ui/button'
import { CopyValueButton } from '@/components/CopyValueButton'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogAction,
  AlertDialogCancel,
} from '@/components/ui/alert-dialog'
import { FIELD_TYPES, NESTED_FIELD_TYPES } from '@/lib/constants'
import { playEffect } from '@/lib/sakuga'
import type { Field, FieldType, UpdateFieldPayload } from '@/types/field'
import type { FieldEnvironmentNote } from '@/lib/sourceFieldDiff'
import {
  FIELD_ACTIONS_CELL,
  FIELD_DESCRIPTION_MAX,
  FIELD_DETAILS_CELL,
  FIELD_ROW_GRID,
  defaultForm,
  fieldEditorKeys,
  type FieldForm,
} from './fieldFormUtils'
import { FieldEnvironmentNoteChips } from './FieldEnvironmentNotes'
import { FieldFlags, type FieldSide } from './FieldFlags'
import { FieldName } from './FieldColumns'

// ── Existing field row (view + edit) ─────────────────────────────────────────

interface FieldRowProps {
  field: Field
  canEdit: boolean
  onUpdate: (id: string, payload: UpdateFieldPayload) => void
  onDelete: (id: string) => void
  isPending?: boolean
  /** This field's name also exists on the parent resource (2026-08-20 UX audit
   *  P2-5) — this resource's own value wins, but the collision was previously
   *  undetectable from either table. */
  isShadowing?: boolean
  /** Arrived here via a response field's "View in contract" action — scroll into view
   *  and highlight so the target row is findable in a long field list. */
  isHighlighted?: boolean
  /** How Source Sync environments differ on this field (ADR 031 §7); greyed when the reference
   *  environment doesn't have it. */
  environmentNote?: FieldEnvironmentNote
  /** Request fields mark `required`, response fields mark `optional` (see FieldFlags). */
  side: FieldSide
}

export function FieldRow({ field, canEdit, onUpdate, onDelete, isPending, isShadowing, isHighlighted, environmentNote, side }: FieldRowProps) {
  const [isEditing, setIsEditing] = useState(false)
  const [showDeleteDialog, setShowDeleteDialog] = useState(false)
  const [form, setForm] = useState<FieldForm>(() => defaultForm(field))
  const rowRef = useRef<HTMLDivElement>(null)
  const editButtonRef = useRef<HTMLButtonElement>(null)
  const requiredRef = useRef<HTMLButtonElement>(null)
  const nullableRef = useRef<HTMLButtonElement>(null)
  // Save/Cancel unmount the editor; hand focus back to the row's Edit button, not <body>.
  useFocusOnClose(isEditing, editButtonRef)

  useEffect(() => {
    if (isHighlighted) rowRef.current?.scrollIntoView({ block: 'center' })
  }, [isHighlighted])

  function handleDeleteConfirm() {
    onDelete(field.id)
    setShowDeleteDialog(false)
  }

  function handleSave() {
    const payload: UpdateFieldPayload = {
      name:          form.name.trim() || field.name,
      type:          form.type,
      required:      form.required,
      nullable:      form.nullable,
      default_value: form.default_value.trim() || null,
      example:       form.example.trim() || null,
      description:   form.description.trim() || null,
      enum_values:   form.type === 'enum'
        ? form.enum_values_text.split(',').map((v) => v.trim()).filter(Boolean)
        : null,
    }
    onUpdate(field.id, payload)
    setIsEditing(false)
  }

  function handleCancel() {
    setForm(defaultForm(field))
    setIsEditing(false)
  }

  // One path for both the checkbox and its text label, so a tick plays on either (FR1).
  function setRequired(next: boolean) {
    setForm((s) => ({ ...s, required: next }))
    void playEffect(requiredRef.current, next ? 'tick' : 'untick')
  }

  function setNullable(next: boolean) {
    setForm((s) => ({ ...s, nullable: next }))
    void playEffect(nullableRef.current, next ? 'tick' : 'untick')
  }

  if (!isEditing) {
    return (
      <>
      <div
        ref={rowRef}
        role="row"
        className={cn(
          FIELD_ROW_GRID,
          'group/row min-h-7 px-2 rounded-md text-xs hover:bg-muted/40 focus-within:bg-muted/40',
          isHighlighted && 'ring-1 ring-amber-500/70 bg-amber-500/10',
        )}
        data-testid={`field-row-${field.id}`}
      >
        <span
          role="cell"
          data-field-col="name"
          className={cn(
            'font-mono flex items-center gap-1 min-w-0',
            environmentNote?.greyed ? 'text-muted-foreground' : 'text-foreground',
          )}
        >
          <FieldName name={field.name} />
          {isShadowing && (
            <span
              className="text-amber-700 dark:text-amber-400 shrink-0"
              title={`"${field.name}" is also defined on the parent resource — this resource's own value wins.`}
              aria-label={`${field.name} shadows an inherited field`}
            >
              <Layers size={10} />
            </span>
          )}
        </span>
        <span role="cell" data-field-col="type" className="font-mono text-muted-foreground truncate" title={field.type}>
          {field.type}
        </span>
        <span role="cell" className="min-w-0">
          <FieldFlags required={field.required} nullable={field.nullable} side={side} />
        </span>
        <FieldDetails field={field} environmentNote={environmentNote} />
        <span role="cell" className={cn('flex items-center justify-end gap-0.5', FIELD_ACTIONS_CELL)}>
          <span className="flex items-center gap-0.5 opacity-0 group-hover/row:opacity-100 group-focus-within/row:opacity-100">
            {/* Copy is for every reader — the key is what a frontend or mobile developer types next. */}
            <CopyValueButton value={field.name} label={`field name ${field.name}`} iconSize={12} className="opacity-100 rounded-md hover:bg-muted" />
            {canEdit && (
              <>
                <Button
                  ref={editButtonRef}
                  variant="ghost"
                  size="sm"
                  className="h-6 w-6 p-0 text-muted-foreground hover:text-foreground"
                  onClick={() => setIsEditing(true)}
                  disabled={isPending}
                  aria-label={`Edit field ${field.name}`}
                  title="Edit field"
                >
                  <Pencil size={12} />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 w-6 p-0 text-muted-foreground hover:text-destructive"
                  onClick={() => setShowDeleteDialog(true)}
                  disabled={isPending}
                  aria-label={`Delete field ${field.name}`}
                  title="Delete field"
                >
                  <Trash2 size={12} />
                </Button>
              </>
            )}
          </span>
        </span>
      </div>

      {/* Resources are shared across endpoints/workflows with no undo on deletion, so this
          previously fired instantly with zero confirmation (2026-08-20 UX audit P1-5). */}
      <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete field</AlertDialogTitle>
            <AlertDialogDescription>
              Delete &ldquo;{field.name}&rdquo;? This field may be used by endpoints or workflows
              referencing this contract. You can undo this from the toast right after deleting.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setShowDeleteDialog(false)}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={handleDeleteConfirm}
              disabled={isPending}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      </>
    )
  }

  // ── Edit mode ───────────────────────────────────────────────────────────────
  const editorKeys = fieldEditorKeys(() => { if (form.name.trim() && !isPending) handleSave() }, handleCancel)

  return (
    <div role="row" data-testid={`field-row-edit-${field.id}`}>
    <div
      role="cell"
      className="flex flex-col gap-2 px-2 py-2 rounded-md bg-muted/30 border border-border/60 text-xs"
    >
      {/* Row 1: core fields */}
      <div className="flex items-center gap-2 flex-wrap">
        <Input
          className="h-7 text-xs font-mono w-32"
          value={form.name}
          onChange={(e) => setForm((s) => ({ ...s, name: e.target.value }))}
          placeholder="field_name"
          aria-label="Field name"
          onKeyDown={editorKeys}
          disabled={isPending}
          autoFocus
        />
        <Select
          value={form.type}
          onValueChange={(v) => setForm((s) => ({ ...s, type: v as FieldType }))}
        >
          <SelectTrigger size="sm" className="h-7 w-28 text-xs font-mono" aria-label="Field type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {FIELD_TYPES.filter((t) => !NESTED_FIELD_TYPES.has(t)).map((t) => (
              <SelectItem
                key={t}
                value={t}
                className="font-mono text-xs"
              >
                {t}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="flex items-center gap-1">
          <Checkbox
            ref={requiredRef}
            aria-labelledby={`req-${field.id}-label`}
            checked={form.required}
            onCheckedChange={(v) => setRequired(v as boolean)}
            disabled={isPending}
          />
          <Label
            id={`req-${field.id}-label`}
            className="text-xs cursor-pointer"
            onClick={() => setRequired(!form.required)}
          >
            Required
          </Label>
        </div>
        <div className="flex items-center gap-1">
          <Checkbox
            ref={nullableRef}
            aria-labelledby={`null-${field.id}-label`}
            checked={form.nullable}
            onCheckedChange={(v) => setNullable(v as boolean)}
            disabled={isPending}
          />
          <Label
            id={`null-${field.id}-label`}
            className="text-xs cursor-pointer"
            onClick={() => setNullable(!form.nullable)}
          >
            Nullable
          </Label>
        </div>
        <span className="flex-1" />
        <Button size="sm" className="h-7 px-3 text-xs" onClick={handleSave} disabled={isPending || !form.name.trim()} title="Save (Enter)">
          Save
        </Button>
        <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={handleCancel} disabled={isPending} title="Cancel (Esc)">
          Cancel
        </Button>
      </div>

      {/* Row 2: optional metadata */}
      <div className="flex items-center gap-2 flex-wrap">
        <Input
          className="h-7 text-xs w-32"
          value={form.default_value}
          onChange={(e) => setForm((s) => ({ ...s, default_value: e.target.value }))}
          placeholder="default"
          aria-label="Default value"
          onKeyDown={editorKeys}
          disabled={isPending}
        />
        <Input
          className="h-7 text-xs w-32"
          value={form.example}
          onChange={(e) => setForm((s) => ({ ...s, example: e.target.value }))}
          placeholder="example"
          aria-label="Example value"
          onKeyDown={editorKeys}
          disabled={isPending}
        />
        {form.type === 'enum' && (
          <Input
            className="h-7 text-xs flex-1 min-w-40 font-mono"
            value={form.enum_values_text}
            onChange={(e) => setForm((s) => ({ ...s, enum_values_text: e.target.value }))}
            placeholder="admin, user, moderator"
            aria-label="Enum values (comma-separated)"
            onKeyDown={editorKeys}
            disabled={isPending}
          />
        )}
        {/* A one-row textarea, not an input: an <input> strips the newlines an imported
            description can carry, so saving any edit would join its lines. */}
        <Textarea
          rows={1}
          className="min-h-7 max-h-24 py-1 px-2.5 text-xs flex-1 min-w-40 resize-none field-sizing-content"
          value={form.description}
          onChange={(e) => setForm((s) => ({ ...s, description: e.target.value }))}
          placeholder="description"
          aria-label="Description"
          onKeyDown={editorKeys}
          maxLength={FIELD_DESCRIPTION_MAX}
          disabled={isPending}
        />
      </div>
    </div>
    </div>
  )
}


// ── Details cell ─────────────────────────────────────────────────────────────

/** Everything a reader needs beyond name/type/presence, in one cell: default, allowed values,
 *  example, environment differences and the description. It wraps (the description clamps at two
 *  lines) and moves under the row in a narrow table. Empty values render nothing. */
export function FieldDetails({ field, environmentNote, className }: { field: Field; environmentNote?: FieldEnvironmentNote; className?: string }) {
  const allowed = field.type === 'enum' && field.enum_values?.length ? field.enum_values : null
  // An enum's allowed values, default and example read `Paid (2)` when the contract labels them.
  const shown = (value: string) => (allowed ? enumValueLabel(value, allowed, field.enum_labels) : value)
  const enumValues = allowed ? allowed.map(shown).join(' | ') : null

  return (
    <span role="cell" className={cn(FIELD_DETAILS_CELL, 'flex flex-wrap items-center gap-x-3 gap-y-0.5 py-1 text-muted-foreground', className)}>
      {field.default_value && (
        <span className="min-w-0 max-w-40 truncate" title={`Default: ${shown(field.default_value)}`}>
          default <span className="font-mono text-foreground">{shown(field.default_value)}</span>
        </span>
      )}
      {enumValues && (
        // Allowed values are contract content, so they wrap instead of ending in an ellipsis.
        <span className="min-w-0 break-words">
          one of <span className="font-mono text-foreground">{enumValues}</span>
        </span>
      )}
      {field.example && (
        <span className="min-w-0 max-w-40 truncate" title={`Example: ${shown(field.example)}`}>
          e.g. <span className="font-mono text-foreground">{shown(field.example)}</span>
        </span>
      )}
      {environmentNote && <FieldEnvironmentNoteChips note={environmentNote} />}
      {field.description && (
        <span className="min-w-0 line-clamp-2 break-words" title={field.description}>
          {field.description}
        </span>
      )}
    </span>
  )
}
