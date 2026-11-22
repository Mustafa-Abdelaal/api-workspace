import { useId, useMemo, useState } from 'react'
import { Plus, X } from 'lucide-react'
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
import { bodyRowsForForm, bodyRowsToText, bodyTextToRows, headerRowsToRecord } from '@/lib/stepDraft'
import type { StepBodyRowDraft } from '@/lib/stepDraft'
import { defaultBodyMode } from '@/lib/serializeBody'
import { cn } from '@/lib/utils'
import { StepBodyRows } from '@/features/scenarios/components/StepBodyRows'
import type { VariableSuggestion } from '@/hooks/useAllVariableSuggestions'
import { stringifyValue } from '@/lib/exampleDraftSeed'
import type { HeaderRowDraft } from '@/features/scenarios/components/StepHeaderRows'
import type { JsonViewMode } from '@/components/ReadableJson'
import { useCreateExample, useUpdateExample } from '@/features/examples/queries/useExampleMutations'
import type { EndpointExample } from '@/types/example'
import { handleTablistKeyDown } from '@/lib/tablistKeys'

interface ExampleFormModalProps {
  endpointId: string
  example?: EndpointExample
  open: boolean
  onOpenChange: (open: boolean) => void
  onSaved: () => void
}

interface FormState {
  name: string
  request_headers: HeaderRowDraft[]
  request_query_params: HeaderRowDraft[]
  request_body: string
  response_status_code: string
  response_headers: HeaderRowDraft[]
  response_body: string
  order: string
}

function jsonOrNull(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  return JSON.parse(trimmed) as Record<string, unknown>
}

/** The response body as the API stores it: a JSON object or list as JSON, anything else (text,
 *  CSV, HTML) as text, kept as typed (UX-examples-text-headers). */
function responseBodyFields(raw: string): { response_body: Record<string, unknown> | null; response_body_text: string | null } {
  if (!raw.trim()) return { response_body: null, response_body_text: null }
  try {
    const parsed: unknown = JSON.parse(raw)
    if (parsed !== null && typeof parsed === 'object') return { response_body: parsed as Record<string, unknown>, response_body_text: null }
  } catch {
    // Not JSON — saved as text.
  }
  return { response_body: null, response_body_text: raw }
}

function defaultForm(example?: EndpointExample): FormState {
  return {
    name: example?.name ?? '',
    request_headers: recordToRows(example?.request_headers),
    request_query_params: recordToRows(example?.request_query_params),
    request_body: example?.request_body ? JSON.stringify(example.request_body, null, 2) : '',
    response_status_code: example?.response_status_code != null
      ? String(example.response_status_code)
      : '',
    response_headers: recordToRows(example?.response_headers),
    response_body: example?.response_body
      ? JSON.stringify(example.response_body, null, 2)
      : (example?.response_body_text ?? ''),
    order: example?.order != null ? String(example.order) : '0',
  }
}

/** Rows for a stored map. Values go through the same `stringifyValue` Open uses, since an
 *  older example typed as JSON may hold a non-string value. */
function recordToRows(record: Record<string, unknown> | null | undefined): HeaderRowDraft[] {
  return Object.entries(record ?? {}).map(([key, value]) => ({ id: crypto.randomUUID(), key, value: stringifyValue(value) }))
}

/** The first name that more than one non-blank row uses, if any — a map can hold it only once. */
function duplicateKey(rows: HeaderRowDraft[]): string | null {
  const seen = new Set<string>()
  for (const row of rows) {
    const key = row.key.trim()
    if (!key) continue
    if (seen.has(key)) return key
    seen.add(key)
  }
  return null
}

/** Blank-name rows are dropped; no rows left → `null`, as an empty field always saved — except
 *  an example stored with `{}` keeps `{}`: Open reads `null` as "fall back to the endpoint's
 *  headers / the URL's query" but `{}` as "none", so an unrelated edit mustn't flip it. */
function rowsToRecord(rows: HeaderRowDraft[], stored: Record<string, string> | null | undefined): Record<string, string> | null {
  const record = headerRowsToRecord(rows)
  if (Object.keys(record).length) return record
  return stored && Object.keys(stored).length === 0 ? {} : null
}

interface KeyValueFieldProps {
  label: string
  /** Singular noun for the row, e.g. "header" — names each input and the add/remove buttons. */
  noun: string
  rows: HeaderRowDraft[]
  onChange: (rows: HeaderRowDraft[]) => void
  keyPlaceholder: string
  valuePlaceholder: string
}

/** Name/value rows for a flat string map (Form-First Input Principle, docs/rules/postman-ui.md)
 *  — nobody has to write or read JSON for headers or query params. */
function KeyValueField({ label, noun, rows, onChange, keyPlaceholder, valuePlaceholder }: KeyValueFieldProps) {
  const labelId = useId()

  function updateRow(id: string, patch: Partial<HeaderRowDraft>) {
    onChange(rows.map((row) => (row.id === id ? { ...row, ...patch } : row)))
  }

  return (
    <div role="group" aria-labelledby={labelId} className="flex flex-col gap-1">
      <span id={labelId} className="text-xs leading-none font-medium text-muted-foreground">{label}</span>
      {rows.map((row) => (
        <div key={row.id} className="flex items-center gap-1">
          <Input
            value={row.key}
            onChange={(e) => updateRow(row.id, { key: e.target.value })}
            placeholder={keyPlaceholder}
            aria-label={`${label}: ${noun} name`}
            className="h-7 flex-1 min-w-0 text-xs font-mono"
          />
          <Input
            value={row.value}
            onChange={(e) => updateRow(row.id, { value: e.target.value })}
            placeholder={valuePlaceholder}
            aria-label={`${label}: ${noun} value`}
            className="h-7 flex-1 min-w-0 text-xs font-mono"
          />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 w-7 p-0 shrink-0 text-muted-foreground hover:text-destructive"
            onClick={() => onChange(rows.filter((r) => r.id !== row.id))}
            aria-label={row.key.trim() ? `Remove ${noun} ${row.key.trim()}` : `Remove ${noun}`}
          >
            <X size={12} />
          </Button>
        </div>
      ))}
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="h-6 px-1.5 self-start flex items-center gap-1 text-xs text-muted-foreground"
        onClick={() => onChange([...rows, { id: crypto.randomUUID(), key: '', value: '' }])}
      >
        <Plus size={12} />
        Add {noun}
      </Button>
    </div>
  )
}

const NO_SUGGESTIONS: VariableSuggestion[] = []

interface BodyFieldProps {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  placeholder: string
  /** Raw text that isn't JSON is saved as text, not refused (the response body). */
  textAllowed?: boolean
}

/** A body typed as Form rows (each with its Sent-as type), with Raw JSON one switch away for a
 *  body the rows can't hold. Raw keeps the Readable preview (docs/rules/frontend.md "JSON Is
 *  Never the Only View"). The JSON text stays the field's value either way. */
function BodyField({ id, label, value, onChange, placeholder, textAllowed = false }: BodyFieldProps) {
  const labelId = useId()
  const [mode, setMode] = useState<'form' | 'raw'>(() => defaultBodyMode(value))
  const [rows, setRows] = useState<StepBodyRowDraft[]>(() => bodyTextToRows(value))
  // The Raw text, kept while Form shows the rows: going back to Raw without editing a row
  // restores it, so text the rows can't hold (a list, invalid JSON) is never lost on a switch.
  const [rawText, setRawText] = useState(value)
  const [rowsEdited, setRowsEdited] = useState(false)
  const [viewMode, setViewMode] = useState<JsonViewMode>('json')
  const parsed = useMemo(() => parseJsonContainer(value), [value])
  const rawParsed = useMemo(() => parseJsonContainer(rawText), [rawText])
  // A Raw body the rows can't show (text, a list): it stays what saves until a row holds a value.
  const rawOutsideRows = !!rawText.trim() && !(rawParsed.ok && !Array.isArray(rawParsed.value))
  const keptRaw = mode === 'form' && rawOutsideRows && (!rowsEdited || !bodyRowsToText(rows))

  function switchTo(next: 'form' | 'raw') {
    if (next === mode) return
    if (next === 'form') {
      // The rows become the body once one is edited; until then the Raw text stays the value, so
      // a body the rows can't hold (text, a list) isn't emptied by a look at Form and a save.
      const nextRows = bodyRowsForForm('raw', rawText, rows)
      setRows(nextRows)
      setRowsEdited(false)
      onChange(rawText)
    } else {
      const text = rowsEdited ? bodyRowsToText(rows) || rawText : rawText
      setRawText(text)
      onChange(text)
    }
    setMode(next)
  }

  function updateRows(next: StepBodyRowDraft[]) {
    setRows(next)
    setRowsEdited(true)
    // A blank row added over a kept Raw body doesn't replace it yet.
    onChange(bodyRowsToText(next) || (rawOutsideRows ? rawText : ''))
  }

  function updateRawText(next: string) {
    setRawText(next)
    onChange(next)
  }

  return (
    <div role="group" aria-labelledby={labelId} className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2">
        <Label id={labelId} htmlFor={mode === 'raw' ? id : undefined} className="text-xs text-muted-foreground">
          {label} <span className="text-[10px]">(optional)</span>
        </Label>
        <div className="flex items-center gap-2">
          {mode === 'raw' && <JsonViewModeToggle mode={viewMode} onChange={setViewMode} label={label} />}
          <div className="flex items-center" role="tablist" onKeyDown={handleTablistKeyDown} aria-label={`${label} input mode`}>
            {(['form', 'raw'] as const).map((m, i) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={mode === m}
                onClick={() => switchTo(m)}
                className={cn(
                  'h-5 px-2 text-[10px] font-medium border border-border transition-colors',
                  i === 0 ? 'rounded-l' : 'rounded-r border-l-0',
                  mode === m ? 'bg-muted/60 text-foreground' : 'bg-transparent text-muted-foreground hover:text-foreground',
                )}
              >
                {m === 'form' ? 'Fields' : 'Raw'}
              </button>
            ))}
          </div>
        </div>
      </div>
      {mode === 'form' ? (
        <>
          {keptRaw && (
            <p className="text-[11px] text-muted-foreground">
              This body can’t be shown as rows, so it’s kept as it is. Switch to Raw to edit it, or add a row to replace it.
            </p>
          )}
          <StepBodyRows rows={rows} onChange={updateRows} suggestions={NO_SUGGESTIONS} label={label} />
        </>
      ) : (
        <>
          {/* Kept mounted (hidden) in Readable mode so the Label still targets a real control. */}
          <textarea
            id={id}
            value={value}
            onChange={(e) => updateRawText(e.target.value)}
            placeholder={placeholder}
            rows={4}
            hidden={viewMode !== 'json'}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs font-mono resize-y placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          />
          {viewMode === 'readable' && (parsed.ok ? (
            <ReadableJson value={parsed.value} className="rounded-md border border-input bg-muted/30 px-3 py-2 max-h-48 overflow-auto" />
          ) : (
            <p className="rounded-md border border-input px-3 py-2 text-xs text-muted-foreground">
              {!value.trim()
                ? 'Nothing entered yet.'
                : textAllowed
                  ? 'This body isn’t JSON, so it’s saved as text — switch to JSON to see it.'
                  : 'This isn’t valid JSON yet — switch to JSON to fix it.'}
            </p>
          ))}
        </>
      )}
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

  function patch<K extends keyof FormState>(field: K, value: FormState[K]) {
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

    for (const [label, rows] of [
      ['Request Headers', form.request_headers],
      ['Query Params', form.request_query_params],
      ['Response Headers', form.response_headers],
    ] as const) {
      const duplicate = duplicateKey(rows)
      if (duplicate) {
        setFieldError(`${label} lists "${duplicate}" more than once.`)
        return
      }
    }

    const parsed = (() => {
      try {
        return {
          request_headers: rowsToRecord(form.request_headers, example?.request_headers),
          request_query_params: rowsToRecord(form.request_query_params, example?.request_query_params),
          request_body: jsonOrNull(form.request_body),
          response_headers: rowsToRecord(form.response_headers, example?.response_headers),
          ...responseBodyFields(form.response_body),
        }
      } catch {
        return null
      }
    })()

    if (!parsed) {
      setFieldError('The Request Body isn’t valid JSON — fix it before saving.')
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

          <KeyValueField
            label="Request Headers"
            noun="header"
            rows={form.request_headers}
            onChange={(rows) => patch('request_headers', rows)}
            keyPlaceholder="Authorization"
            valuePlaceholder="Bearer token"
          />

          <KeyValueField
            label="Query Params"
            noun="param"
            rows={form.request_query_params}
            onChange={(rows) => patch('request_query_params', rows)}
            keyPlaceholder="page"
            valuePlaceholder="1"
          />

          <BodyField
            id="example-req-body"
            label="Request Body"
            value={form.request_body}
            onChange={(v) => patch('request_body', v)}
            placeholder={'{\n  "email": "user@example.com"\n}'}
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

          <KeyValueField
            label="Response Headers"
            noun="response header"
            rows={form.response_headers}
            onChange={(rows) => patch('response_headers', rows)}
            keyPlaceholder="Retry-After"
            valuePlaceholder="30"
          />

          <BodyField
            id="example-res-body"
            label="Response Body"
            value={form.response_body}
            onChange={(v) => patch('response_body', v)}
            placeholder={'{\n  "id": "01J..."\n}'}
            textAllowed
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
