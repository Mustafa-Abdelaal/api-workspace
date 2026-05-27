import { useState } from 'react'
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
import type { Field, FieldType, CreateFieldPayload, UpdateFieldPayload } from '@/types/field'

// ── Field type badge ──────────────────────────────────────────────────────────

const TYPE_COLORS: Record<FieldType, string> = {
  string:  'text-blue-400',
  integer: 'text-orange-400',
  number:  'text-orange-400',
  boolean: 'text-yellow-400',
  array:   'text-purple-400',
  object:  'text-purple-400',
  enum:    'text-green-400',
}

// ── Local form state ──────────────────────────────────────────────────────────

interface FieldForm {
  name: string
  type: FieldType
  required: boolean
  nullable: boolean
  default_value: string
  example: string
  /** Comma-separated string; split on save when type === 'enum'. */
  enum_values_text: string
}

function defaultForm(field?: Field): FieldForm {
  return {
    name:            field?.name ?? '',
    type:            field?.type ?? 'string',
    required:        field?.required ?? false,
    nullable:        field?.nullable ?? false,
    default_value:   field?.default_value ?? '',
    example:         field?.example ?? '',
    enum_values_text: field?.enum_values?.join(', ') ?? '',
  }
}

// ── Existing field row (view + edit) ─────────────────────────────────────────

interface FieldRowProps {
  field: Field
  onUpdate: (id: string, payload: UpdateFieldPayload) => void
  onDelete: (id: string) => void
  isPending?: boolean
}

export function FieldRow({ field, onUpdate, onDelete, isPending }: FieldRowProps) {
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
        <span className="font-mono text-foreground w-32 truncate shrink-0">{field.name}</span>
        <span className={cn('font-mono w-16 shrink-0', TYPE_COLORS[field.type])}>{field.type}</span>
        <span className={cn('w-8 text-center shrink-0', field.required ? 'text-foreground' : 'text-muted-foreground/40')}>
          {field.required ? 'req' : '—'}
        </span>
        <span className={cn('w-8 text-center shrink-0', field.nullable ? 'text-foreground' : 'text-muted-foreground/40')}>
          {field.nullable ? 'null' : '—'}
        </span>
        {field.default_value && (
          <span className="font-mono text-muted-foreground text-[10px] truncate max-w-24">
            ={field.default_value}
          </span>
        )}
        <span className="flex-1" />
        <span className="hidden group-hover:flex items-center gap-1">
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
            className="h-6 px-2 text-xs text-muted-foreground hover:text-red-400"
            onClick={() => onDelete(field.id)}
            disabled={isPending}
            aria-label={`Delete field ${field.name}`}
          >
            ✕
          </Button>
        </span>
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
            {FIELD_TYPES.map((t) => (
              <SelectItem
                key={t}
                value={t}
                disabled={NESTED_FIELD_TYPES.has(t)}
                title={NESTED_FIELD_TYPES.has(t) ? 'Nested references available in Phase 3' : undefined}
                className={cn('font-mono text-xs', TYPE_COLORS[t], NESTED_FIELD_TYPES.has(t) && 'opacity-40')}
              >
                {t}{NESTED_FIELD_TYPES.has(t) ? ' (Phase 3)' : ''}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="flex items-center gap-1">
          <Checkbox
            id={`req-${field.id}`}
            checked={form.required}
            onCheckedChange={(v) => setForm((s) => ({ ...s, required: !!v }))}
            disabled={isPending}
          />
          <Label htmlFor={`req-${field.id}`} className="text-xs cursor-pointer">req</Label>
        </div>
        <div className="flex items-center gap-1">
          <Checkbox
            id={`null-${field.id}`}
            checked={form.nullable}
            onCheckedChange={(v) => setForm((s) => ({ ...s, nullable: !!v }))}
            disabled={isPending}
          />
          <Label htmlFor={`null-${field.id}`} className="text-xs cursor-pointer">null</Label>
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

// ── New field row (always starts in edit mode) ────────────────────────────────

interface NewFieldRowProps {
  onCreate: (payload: CreateFieldPayload) => void
  onCancel: () => void
  isPending?: boolean
}

export function NewFieldRow({ onCreate, onCancel, isPending }: NewFieldRowProps) {
  const [form, setForm] = useState<FieldForm>(() => defaultForm())

  function handleSave() {
    if (!form.name.trim()) return
    const payload: CreateFieldPayload = {
      name:          form.name.trim(),
      type:          form.type,
      required:      form.required,
      nullable:      form.nullable,
      default_value: form.default_value.trim() || null,
      example:       form.example.trim() || null,
      enum_values:   form.type === 'enum'
        ? form.enum_values_text.split(',').map((v) => v.trim()).filter(Boolean)
        : null,
    }
    onCreate(payload)
  }

  return (
    <div
      className="flex flex-col gap-2 px-2 py-2 rounded-sm bg-muted/20 border border-dashed border-border text-xs"
      data-testid="new-field-row"
    >
      <div className="flex items-center gap-2 flex-wrap">
        <Input
          className="h-7 text-xs font-mono w-32"
          value={form.name}
          onChange={(e) => setForm((s) => ({ ...s, name: e.target.value }))}
          placeholder="field_name"
          aria-label="New field name"
          disabled={isPending}
          autoFocus
        />
        <Select
          value={form.type}
          onValueChange={(v) => setForm((s) => ({ ...s, type: v as FieldType }))}
        >
          <SelectTrigger size="sm" className="h-7 w-28 text-xs font-mono" aria-label="New field type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {FIELD_TYPES.map((t) => (
              <SelectItem
                key={t}
                value={t}
                disabled={NESTED_FIELD_TYPES.has(t)}
                title={NESTED_FIELD_TYPES.has(t) ? 'Nested references available in Phase 3' : undefined}
                className={cn('font-mono text-xs', TYPE_COLORS[t], NESTED_FIELD_TYPES.has(t) && 'opacity-40')}
              >
                {t}{NESTED_FIELD_TYPES.has(t) ? ' (Phase 3)' : ''}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="flex items-center gap-1">
          <Checkbox
            id="new-field-req"
            checked={form.required}
            onCheckedChange={(v) => setForm((s) => ({ ...s, required: !!v }))}
            disabled={isPending}
          />
          <Label htmlFor="new-field-req" className="text-xs cursor-pointer">req</Label>
        </div>
        <div className="flex items-center gap-1">
          <Checkbox
            id="new-field-null"
            checked={form.nullable}
            onCheckedChange={(v) => setForm((s) => ({ ...s, nullable: !!v }))}
            disabled={isPending}
          />
          <Label htmlFor="new-field-null" className="text-xs cursor-pointer">null</Label>
        </div>
        <span className="flex-1" />
        <Button size="sm" className="h-7 px-3 text-xs" onClick={handleSave} disabled={isPending || !form.name.trim()}>
          Add
        </Button>
        <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={onCancel} disabled={isPending}>
          Cancel
        </Button>
      </div>
      <div className="flex items-center gap-2 flex-wrap">
        <Input
          className="h-7 text-xs w-32"
          value={form.default_value}
          onChange={(e) => setForm((s) => ({ ...s, default_value: e.target.value }))}
          placeholder="default"
          aria-label="New field default value"
          disabled={isPending}
        />
        <Input
          className="h-7 text-xs w-32"
          value={form.example}
          onChange={(e) => setForm((s) => ({ ...s, example: e.target.value }))}
          placeholder="example"
          aria-label="New field example"
          disabled={isPending}
        />
        {form.type === 'enum' && (
          <Input
            className="h-7 text-xs flex-1 min-w-40 font-mono"
            value={form.enum_values_text}
            onChange={(e) => setForm((s) => ({ ...s, enum_values_text: e.target.value }))}
            placeholder="admin, user, moderator"
            aria-label="New field enum values (comma-separated)"
            disabled={isPending}
          />
        )}
      </div>
    </div>
  )
}
