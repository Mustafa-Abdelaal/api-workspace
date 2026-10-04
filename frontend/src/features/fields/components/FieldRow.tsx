import { useEffect, useRef, useState } from 'react'
import { Trash2, Layers } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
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
import type { Field, FieldType, UpdateFieldPayload } from '@/types/field'
import type { FieldEnvironmentNote } from '@/lib/sourceFieldDiff'
import { FIELD_DESCRIPTION_MAX, TYPE_COLORS, defaultForm, type FieldForm } from './fieldFormUtils'
import { FieldEnvironmentNoteChips } from './FieldEnvironmentNotes'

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
}

export function FieldRow({ field, canEdit, onUpdate, onDelete, isPending, isShadowing, isHighlighted, environmentNote }: FieldRowProps) {
  const [isEditing, setIsEditing] = useState(false)
  const [showDeleteDialog, setShowDeleteDialog] = useState(false)
  const [form, setForm] = useState<FieldForm>(() => defaultForm(field))
  const rowRef = useRef<HTMLDivElement>(null)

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

  if (!isEditing) {
    return (
      <>
      <div
        ref={rowRef}
        className={cn(
          'flex items-center gap-2 px-2 py-1 rounded-sm hover:bg-muted/30 group text-xs',
          isHighlighted && 'ring-1 ring-amber-500/70 bg-amber-500/10',
        )}
        data-testid={`field-row-${field.id}`}
      >
        <span
          className={cn(
            'font-mono w-32 shrink-0 flex items-center gap-1 min-w-0',
            environmentNote?.greyed ? 'text-muted-foreground' : 'text-foreground',
          )}
        >
          <span className="truncate">{field.name}</span>
          {field.required && (
            <span
              className="w-1.5 h-1.5 rounded-full bg-yellow-400 shrink-0"
              title="Required"
              aria-label="Required field"
            />
          )}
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
        <span className={cn('font-mono w-16 shrink-0', environmentNote?.greyed ? 'text-muted-foreground' : TYPE_COLORS[field.type])}>
          {field.type}
        </span>
        <span className={cn('w-8 text-center shrink-0', field.required ? 'text-foreground' : 'text-muted-foreground')}>
          {field.required ? 'req' : '—'}
        </span>
        <span className={cn('w-8 text-center shrink-0', field.nullable ? 'text-foreground' : 'text-muted-foreground')}>
          {field.nullable ? 'null' : '—'}
        </span>
        {/* A fixed slot, so the description after it lines up under its own header. */}
        <span className="font-mono text-muted-foreground text-[10px] truncate w-24 shrink-0" title={field.default_value ?? undefined}>
          {field.default_value}
        </span>
        {environmentNote && <FieldEnvironmentNoteChips note={environmentNote} />}
        {field.description ? (
          <span className="flex-1 min-w-0 truncate text-muted-foreground" title={field.description}>
            {field.description}
          </span>
        ) : (
          <span className="flex-1" />
        )}
        {canEdit && (
          <span className="flex items-center gap-1 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100">
            <Button
              variant="ghost"
              size="sm"
              className="h-6 px-2 text-xs"
              onClick={() => setIsEditing(true)}
              disabled={isPending}
              aria-label={`Edit field ${field.name}`}
            >
              Edit
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="h-6 w-6 p-0 flex items-center justify-center text-muted-foreground hover:text-red-700 dark:hover:text-red-400"
              onClick={() => setShowDeleteDialog(true)}
              disabled={isPending}
              aria-label={`Delete field ${field.name}`}
            >
              <Trash2 size={12} />
            </Button>
          </span>
        )}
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
  return (
    <div
      className="flex flex-col gap-2 px-2 py-2 rounded-sm bg-muted/20 border border-border/60 text-xs"
      data-testid={`field-row-edit-${field.id}`}
    >
      {/* Row 1: core fields */}
      <div className="flex items-center gap-2 flex-wrap">
        <Input
          className="h-7 text-xs font-mono w-32"
          value={form.name}
          onChange={(e) => setForm((s) => ({ ...s, name: e.target.value }))}
          placeholder="field_name"
          aria-label="Field name"
          disabled={isPending}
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
                className={cn('font-mono text-xs', TYPE_COLORS[t])}
              >
                {t}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="flex items-center gap-1">
          <Checkbox
            aria-labelledby={`req-${field.id}-label`}
            checked={form.required}
            onCheckedChange={(v) => setForm((s) => ({ ...s, required: v as boolean }))}
            disabled={isPending}
          />
          <Label
            id={`req-${field.id}-label`}
            className="text-xs cursor-pointer"
            onClick={() => setForm((s) => ({ ...s, required: !s.required }))}
          >
            Required
          </Label>
        </div>
        <div className="flex items-center gap-1">
          <Checkbox
            aria-labelledby={`null-${field.id}-label`}
            checked={form.nullable}
            onCheckedChange={(v) => setForm((s) => ({ ...s, nullable: v as boolean }))}
            disabled={isPending}
          />
          <Label
            id={`null-${field.id}-label`}
            className="text-xs cursor-pointer"
            onClick={() => setForm((s) => ({ ...s, nullable: !s.nullable }))}
          >
            Nullable
          </Label>
        </div>
        <span className="flex-1" />
        <Button size="sm" className="h-7 px-3 text-xs" onClick={handleSave} disabled={isPending || !form.name.trim()}>
          Save
        </Button>
        <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={handleCancel} disabled={isPending}>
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
          disabled={isPending}
        />
        <Input
          className="h-7 text-xs w-32"
          value={form.example}
          onChange={(e) => setForm((s) => ({ ...s, example: e.target.value }))}
          placeholder="example"
          aria-label="Example value"
          disabled={isPending}
        />
        {form.type === 'enum' && (
          <Input
            className="h-7 text-xs flex-1 min-w-40 font-mono"
            value={form.enum_values_text}
            onChange={(e) => setForm((s) => ({ ...s, enum_values_text: e.target.value }))}
            placeholder="admin, user, moderator"
            aria-label="Enum values (comma-separated)"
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
          maxLength={FIELD_DESCRIPTION_MAX}
          disabled={isPending}
        />
      </div>
    </div>
  )
}

