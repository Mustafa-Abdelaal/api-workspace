import { X } from 'lucide-react'
import { cn } from '@/lib/utils'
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
import { FIELD_TYPES, NESTED_FIELD_TYPES } from '@/lib/constants'
import { FIELD_DESCRIPTION_MAX, TYPE_COLORS, type FieldForm } from './fieldFormUtils'
import type { FieldType } from '@/types/field'

interface NewFieldRowProps {
  /** Stable per-row id (independent of the row's editable `name`) — used only to
   *  build unique aria-labelledby targets across multiple simultaneous pending rows. */
  rowId: string
  form: FieldForm
  onChange: (patch: Partial<FieldForm>) => void
  /** Discards this one pending row without affecting any others — FieldTable owns
   *  the actual list and submits every pending row together via one "Save Fields"
   *  action, so a single row never has its own individual save/cancel anymore. */
  onRemove: () => void
  isPending?: boolean
  autoFocus?: boolean
}

export function NewFieldRow({ rowId, form, onChange, onRemove, isPending, autoFocus }: NewFieldRowProps) {
  const reqLabelId = `new-field-req-label-${rowId}`
  const nullLabelId = `new-field-null-label-${rowId}`

  return (
    <div
      className="flex flex-col gap-2 px-2 py-2 rounded-sm bg-muted/20 border border-dashed border-border text-xs"
      data-testid="new-field-row"
    >
      <div className="flex items-center gap-2 flex-wrap">
        <Input
          className="h-7 text-xs font-mono w-32"
          value={form.name}
          onChange={(e) => onChange({ name: e.target.value })}
          placeholder="field_name"
          aria-label="New field name"
          disabled={isPending}
          autoFocus={autoFocus}
        />
        <Select
          value={form.type}
          onValueChange={(v) => onChange({ type: v as FieldType })}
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
            aria-labelledby={reqLabelId}
            checked={form.required}
            onCheckedChange={(v) => onChange({ required: v as boolean })}
            disabled={isPending}
          />
          <Label
            id={reqLabelId}
            className="text-xs cursor-pointer"
            onClick={() => onChange({ required: !form.required })}
          >
            Required
          </Label>
        </div>
        <div className="flex items-center gap-1">
          <Checkbox
            aria-labelledby={nullLabelId}
            checked={form.nullable}
            onCheckedChange={(v) => onChange({ nullable: v as boolean })}
            disabled={isPending}
          />
          <Label
            id={nullLabelId}
            className="text-xs cursor-pointer"
            onClick={() => onChange({ nullable: !form.nullable })}
          >
            Nullable
          </Label>
        </div>
        <span className="flex-1" />
        <button
          type="button"
          className="w-6 h-6 flex items-center justify-center shrink-0 text-muted-foreground hover:text-destructive transition-colors"
          onClick={onRemove}
          disabled={isPending}
          aria-label="Remove this pending field"
        >
          <X size={12} />
        </button>
      </div>
      <div className="flex items-center gap-2 flex-wrap">
        <Input
          className="h-7 text-xs w-32"
          value={form.default_value}
          onChange={(e) => onChange({ default_value: e.target.value })}
          placeholder="default"
          aria-label="New field default value"
          disabled={isPending}
        />
        <Input
          className="h-7 text-xs w-32"
          value={form.example}
          onChange={(e) => onChange({ example: e.target.value })}
          placeholder="example"
          aria-label="New field example"
          disabled={isPending}
        />
        {form.type === 'enum' && (
          <Input
            className="h-7 text-xs flex-1 min-w-40 font-mono"
            value={form.enum_values_text}
            onChange={(e) => onChange({ enum_values_text: e.target.value })}
            placeholder="admin, user, moderator"
            aria-label="New field enum values (comma-separated)"
            disabled={isPending}
          />
        )}
        <Textarea
          rows={1}
          className="min-h-7 max-h-24 py-1 px-2.5 text-xs flex-1 min-w-40 resize-none field-sizing-content"
          value={form.description}
          onChange={(e) => onChange({ description: e.target.value })}
          placeholder="description"
          aria-label="New field description"
          maxLength={FIELD_DESCRIPTION_MAX}
          disabled={isPending}
        />
      </div>
    </div>
  )
}
