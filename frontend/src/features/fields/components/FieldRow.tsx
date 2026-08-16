import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { FIELD_TYPES, NESTED_FIELD_TYPES } from '@/lib/constants'
import type { Field, FieldType, UpdateFieldPayload } from '@/types/field'
import { TYPE_COLORS, defaultForm, type FieldForm } from './fieldFormUtils'

// ── Existing field row (view + edit) ─────────────────────────────────────────

interface FieldRowProps {
  field: Field
  canEdit: boolean
  onUpdate: (id: string, payload: UpdateFieldPayload) => void
  onDelete: (id: string) => void
  isPending?: boolean
}

export function FieldRow({ field, canEdit, onUpdate, onDelete, isPending }: FieldRowProps) {
  const [isEditing, setIsEditing] = useState(false)
  const [form, setForm] = useState<FieldForm>(() => defaultForm(field))

  function handleSave() {
    const payload: UpdateFieldPayload = {
      name:          form.name.trim() || field.name,
      type:          form.type,
      required:      form.required,
      nullable:      form.nullable,
      default_value: form.default_value.trim() || null,
      example:       form.example.trim() || null,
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
      <div
        className="flex items-center gap-2 px-2 py-1 rounded-sm hover:bg-muted/30 group text-xs"
        data-testid={`field-row-${field.id}`}
      >
        <span className="font-mono text-foreground w-32 shrink-0 flex items-center gap-1 min-w-0">
          <span className="truncate">{field.name}</span>
          {field.required && (
            <span
              className="w-1.5 h-1.5 rounded-full bg-yellow-400 shrink-0"
              title="Required"
              aria-label="Required field"
            />
          )}
        </span>
        <span className={cn('font-mono w-16 shrink-0', TYPE_COLORS[field.type])}>{field.type}</span>
        <span className={cn('w-8 text-center shrink-0', field.nullable ? 'text-foreground' : 'text-muted-foreground')}>
          {field.nullable ? 'null' : '—'}
        </span>
        {field.default_value && (
          <span className="font-mono text-muted-foreground text-[10px] truncate max-w-24">
            {field.default_value}
          </span>
        )}
        <span className="flex-1" />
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
              onClick={() => onDelete(field.id)}
              disabled={isPending}
              aria-label={`Delete field ${field.name}`}
            >
              <Trash2 size={12} />
            </Button>
          </span>
        )}
      </div>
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
      </div>
    </div>
  )
}

