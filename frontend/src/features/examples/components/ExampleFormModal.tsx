import { useMemo, useState } from 'react'
import { ApiError } from '@/lib/api'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { JsonViewModeToggle, ReadableJson } from '@/components/ReadableJson'
import { parseJsonContainer } from '@/lib/readableJson'
import type { JsonViewMode } from '@/components/ReadableJson'
import { useCreateExample, useUpdateExample } from '@/features/examples/queries/useExampleMutations'
import type { EndpointExample } from '@/types/example'

interface ExampleFormModalProps {
  endpointId: string
  example?: EndpointExample
  open: boolean
  onOpenChange: (open: boolean) => void
  onSaved: () => void
}

interface FormState {
  name: string
  request_headers: string
  request_query_params: string
  request_body: string
  response_status_code: string
  response_body: string
  order: string
}

function jsonOrNull(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  return JSON.parse(trimmed) as Record<string, unknown>
}

function defaultForm(example?: EndpointExample): FormState {
  return {
    name: example?.name ?? '',
    request_headers: example?.request_headers ? JSON.stringify(example.request_headers, null, 2) : '',
    request_query_params: example?.request_query_params
      ? JSON.stringify(example.request_query_params, null, 2)
      : '',
    request_body: example?.request_body ? JSON.stringify(example.request_body, null, 2) : '',
    response_status_code: example?.response_status_code != null
      ? String(example.response_status_code)
      : '',
    response_body: example?.response_body ? JSON.stringify(example.response_body, null, 2) : '',
    order: example?.order != null ? String(example.order) : '0',
  }
}

interface JsonFieldProps {
  id: string
  label: string
  hint: string
  value: string
  onChange: (value: string) => void
  placeholder: string
  rows: number
}

/** A JSON textarea with a read-only Readable preview one toggle away (docs/rules/frontend.md
 *  "JSON Is Never the Only View"). Opens in JSON mode — this is where the value is typed. */
function JsonField({ id, label, hint, value, onChange, placeholder, rows }: JsonFieldProps) {
  const [mode, setMode] = useState<JsonViewMode>('json')
  const parsed = useMemo(() => parseJsonContainer(value), [value])
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={id} className="text-xs text-muted-foreground">
          {label} <span className="text-[10px]">({hint})</span>
        </Label>
        <JsonViewModeToggle mode={mode} onChange={setMode} label={label} />
      </div>
      {/* Kept mounted (hidden) in Readable mode so the Label still targets a real control. */}
      <textarea
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        rows={rows}
        hidden={mode !== 'json'}
        className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs font-mono resize-y placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
      />
      {mode === 'readable' && (parsed.ok ? (
        <ReadableJson value={parsed.value} className="rounded-md border border-input bg-muted/30 px-3 py-2 max-h-48 overflow-auto" />
      ) : (
        <p className="rounded-md border border-input px-3 py-2 text-xs text-muted-foreground">
          {value.trim() ? 'This isn’t valid JSON yet — switch to JSON to fix it.' : 'Nothing entered yet.'}
        </p>
      ))}
    </div>
  )
}

export function ExampleFormModal({
  endpointId,
  example,
  open,
  onOpenChange,
  onSaved,
}: ExampleFormModalProps) {
  const isEditMode = !!example
  const [form, setForm] = useState<FormState>(() => defaultForm(example))
  const [fieldError, setFieldError] = useState<string | null>(null)

  const createExample = useCreateExample(endpointId)
  const updateExample = useUpdateExample(endpointId)
  const isPending = createExample.isPending || updateExample.isPending

  function patch(field: keyof FormState, value: string) {
    setForm((f) => ({ ...f, [field]: value }))
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setFieldError(null)

    const name = form.name.trim()
    if (!name) {
      setFieldError('Name is required.')
      return
    }

    const parsed = (() => {
      try {
        return {
          request_headers: jsonOrNull(form.request_headers) as Record<string, string> | null,
          request_query_params: jsonOrNull(form.request_query_params) as Record<string, string> | null,
          request_body: jsonOrNull(form.request_body),
          response_body: jsonOrNull(form.response_body),
        }
      } catch {
        return null
      }
    })()

    if (!parsed) {
      setFieldError('One or more JSON fields contain invalid JSON.')
      return
    }

    const response_status_code = form.response_status_code.trim()
      ? Number(form.response_status_code.trim())
      : null
    const order = form.order.trim() ? Number(form.order.trim()) : 0

    try {
      if (isEditMode) {
        await updateExample.mutateAsync({
          id: example.id,
          payload: { name, ...parsed, response_status_code, order },
        })
      } else {
        await createExample.mutateAsync({
          name, ...parsed, response_status_code, order,
        })
      }
      onSaved()
    } catch (err) {
      if (err instanceof ApiError) {
        const msgs = Object.values(err.payload.errors ?? {}).flat()
        setFieldError(msgs[0] ?? err.message)
      } else {
        setFieldError('An unexpected error occurred.')
      }
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-sm font-medium">
            {isEditMode ? 'Edit Example' : 'New Example'}
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={(e) => { void handleSubmit(e) }} className="flex flex-col gap-3 py-2">
          <div className="flex flex-col gap-1">
            <Label htmlFor="example-name" className="text-xs">Name</Label>
            <Input
              id="example-name"
              value={form.name}
              onChange={(e) => patch('name', e.target.value)}
              placeholder="Happy Path"
              className="h-8 text-xs font-mono"
            />
          </div>

          <div className="flex flex-col gap-1">
            <Label htmlFor="example-order" className="text-xs">Order</Label>
            <Input
              id="example-order"
              type="number"
              value={form.order}
              onChange={(e) => patch('order', e.target.value)}
              className="h-8 text-xs w-24"
            />
          </div>

          <JsonField
            id="example-req-headers"
            label="Request Headers"
            hint="JSON object"
            value={form.request_headers}
            onChange={(v) => patch('request_headers', v)}
            placeholder={'{\n  "Authorization": "Bearer token"\n}'}
            rows={4}
          />

          <JsonField
            id="example-req-params"
            label="Query Params"
            hint="JSON object"
            value={form.request_query_params}
            onChange={(v) => patch('request_query_params', v)}
            placeholder={'{\n  "page": "1"\n}'}
            rows={3}
          />

          <JsonField
            id="example-req-body"
            label="Request Body"
            hint="JSON"
            value={form.request_body}
            onChange={(v) => patch('request_body', v)}
            placeholder={'{\n  "email": "user@example.com"\n}'}
            rows={4}
          />

          <div className="flex flex-col gap-1">
            <Label htmlFor="example-res-status" className="text-xs text-muted-foreground">
              Response Status Code
            </Label>
            <Input
              id="example-res-status"
              type="number"
              value={form.response_status_code}
              onChange={(e) => patch('response_status_code', e.target.value)}
              placeholder="200"
              className="h-8 text-xs w-24 font-mono"
            />
          </div>

          <JsonField
            id="example-res-body"
            label="Response Body"
            hint="JSON"
            value={form.response_body}
            onChange={(v) => patch('response_body', v)}
            placeholder={'{\n  "id": "01J..."\n}'}
            rows={4}
          />

          {fieldError && (
            <p className="text-xs text-red-700 dark:text-red-400">{fieldError}</p>
          )}

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onOpenChange(false)}
              disabled={isPending}
            >
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={isPending}>
              {isPending ? 'Saving…' : isEditMode ? 'Save Changes' : 'Create Example'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
