import { useState } from 'react'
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

          <div className="flex flex-col gap-1">
            <Label htmlFor="example-req-headers" className="text-xs text-muted-foreground">
              Request Headers <span className="text-[10px]">(JSON object)</span>
            </Label>
            <textarea
              id="example-req-headers"
              value={form.request_headers}
              onChange={(e) => patch('request_headers', e.target.value)}
              placeholder={'{\n  "Authorization": "Bearer token"\n}'}
              rows={4}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs font-mono resize-y placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            />
          </div>

          <div className="flex flex-col gap-1">
            <Label htmlFor="example-req-params" className="text-xs text-muted-foreground">
              Query Params <span className="text-[10px]">(JSON object)</span>
            </Label>
            <textarea
              id="example-req-params"
              value={form.request_query_params}
              onChange={(e) => patch('request_query_params', e.target.value)}
              placeholder={'{\n  "page": "1"\n}'}
              rows={3}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs font-mono resize-y placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            />
          </div>

          <div className="flex flex-col gap-1">
            <Label htmlFor="example-req-body" className="text-xs text-muted-foreground">
              Request Body <span className="text-[10px]">(JSON)</span>
            </Label>
            <textarea
              id="example-req-body"
              value={form.request_body}
              onChange={(e) => patch('request_body', e.target.value)}
              placeholder={'{\n  "email": "user@example.com"\n}'}
              rows={4}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs font-mono resize-y placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            />
          </div>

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

          <div className="flex flex-col gap-1">
            <Label htmlFor="example-res-body" className="text-xs text-muted-foreground">
              Response Body <span className="text-[10px]">(JSON)</span>
            </Label>
            <textarea
              id="example-res-body"
              value={form.response_body}
              onChange={(e) => patch('response_body', e.target.value)}
              placeholder={'{\n  "id": "01J..."\n}'}
              rows={4}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs font-mono resize-y placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            />
          </div>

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
