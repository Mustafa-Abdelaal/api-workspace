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
import { TYPE_COLORS, defaultForm, type FieldForm } from './fieldFormUtils'
import type { FieldType, CreateFieldPayload } from '@/types/field'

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
            aria-labelledby="new-field-req-label"
            checked={form.required}
            onCheckedChange={(v) => setForm((s) => ({ ...s, required: v as boolean }))}
            disabled={isPending}
          />
          <Label
            id="new-field-req-label"
            className="text-xs cursor-pointer"
            onClick={() => setForm((s) => ({ ...s, required: !s.required }))}
          >
            Required
          </Label>
        </div>
        <div className="flex items-center gap-1">
          <Checkbox
            aria-labelledby="new-field-null-label"
            checked={form.nullable}
            onCheckedChange={(v) => setForm((s) => ({ ...s, nullable: v as boolean }))}
            disabled={isPending}
          />
          <Label
            id="new-field-null-label"
            className="text-xs cursor-pointer"
            onClick={() => setForm((s) => ({ ...s, nullable: !s.nullable }))}
          >
            Nullable
          </Label>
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
