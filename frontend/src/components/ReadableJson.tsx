import { useMemo, useState, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { humanizeKey, isJsonContainer, parseJsonContainer } from '@/lib/readableJson'

/**
 * Human-readable rendering of JSON (docs/rules/frontend.md "JSON Is Never the Only View").
 * Objects become labelled rows, nested objects indented sections, lists of plain values
 * inline chips, and lists of objects numbered items — so a user can read a saved request
 * or response without parsing braces and quotes. The exact JSON is always one toggle away.
 */

export type JsonViewMode = 'readable' | 'json'

// Same size guard as ResponseBodyView — past this, the readable tree would render
// synchronously on every toggle, so a large body opens in the cheap JSON view instead.
const LARGE_JSON_THRESHOLD_BYTES = 300_000

function Muted({ children }: { children: ReactNode }) {
  return <span className="text-muted-foreground italic">{children}</span>
}

function PrimitiveValue({ value }: { value: unknown }) {
  if (value === null || value === undefined) return <Muted>None</Muted>
  if (typeof value === 'boolean') return <span>{value ? 'Yes' : 'No'}</span>
  if (typeof value === 'number') return <span className="tabular-nums">{value}</span>
  const text = String(value)
  if (text === '') return <Muted>(empty)</Muted>
  return <span className="whitespace-pre-wrap break-words">{text}</span>
}

function ReadableValue({ value }: { value: unknown }) {
  if (!isJsonContainer(value)) return <PrimitiveValue value={value} />

  if (Array.isArray(value)) {
    if (value.length === 0) return <Muted>None</Muted>
    if (value.every((item) => !isJsonContainer(item))) {
      return (
        <ul className="flex flex-wrap gap-1">
          {value.map((item, i) => (
            // Index keys: a read-only snapshot with no per-item identity, never reordered
            // in place (same approach as JsonTreeNode's `item-N` keys).
            <li key={`item-${i}`} className="rounded bg-muted px-1.5 leading-5">
              <PrimitiveValue value={item} />
            </li>
          ))}
        </ul>
      )
    }
    return (
      <ol className="flex flex-col gap-2">
        {value.map((item, i) => (
          <li key={`item-${i}`} className="flex flex-col gap-1">
            <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Item {i + 1}</span>
            <div className="border-l border-border pl-3">
              <ReadableValue value={item} />
            </div>
          </li>
        ))}
      </ol>
    )
  }

  const entries = Object.entries(value)
  if (entries.length === 0) return <Muted>No fields</Muted>
  return (
    <dl className="flex flex-col gap-1">
      {entries.map(([key, child]) =>
        isJsonContainer(child) && !(Array.isArray(child) && child.every((item) => !isJsonContainer(item))) ? (
          <div key={key} className="flex flex-col gap-1">
            <dt className="font-medium text-muted-foreground" title={key}>{humanizeKey(key)}</dt>
            <dd className="border-l border-border pl-3">
              <ReadableValue value={child} />
            </dd>
          </div>
        ) : (
          <div key={key} className="grid grid-cols-[minmax(0,10rem)_minmax(0,1fr)] gap-3">
            <dt className="truncate text-muted-foreground" title={key}>{humanizeKey(key)}</dt>
            <dd className="min-w-0 text-foreground">
              <ReadableValue value={child} />
            </dd>
          </div>
        ),
      )}
    </dl>
  )
}

/** Readable rendering of an already-parsed JSON value. */
export function ReadableJson({ value, className }: { value: unknown; className?: string }) {
  return (
    <div className={cn('text-xs text-foreground', className)}>
      <ReadableValue value={value} />
    </div>
  )
}

interface JsonViewModeToggleProps {
  mode: JsonViewMode
  onChange: (mode: JsonViewMode) => void
  /** What is being viewed, e.g. "Request body" — names the control for screen readers. */
  label: string
}

export function JsonViewModeToggle({ mode, onChange, label }: JsonViewModeToggleProps) {
  // Same strip as the Form | Raw toggles (docs/rules/postman-ui.md "Form-First Input Principle").
  return (
    <div role="tablist" aria-label={`${label} view`} className="flex items-stretch shrink-0">
      {(['readable', 'json'] as const).map((m, i) => (
        <button
          key={m}
          type="button"
          role="tab"
          aria-selected={mode === m}
          onClick={(e) => { e.stopPropagation(); onChange(m) }}
          className={cn(
            'h-5 px-2 text-[10px] font-medium border border-border transition-colors',
            i === 0 ? 'rounded-l' : 'rounded-r border-l-0',
            mode === m ? 'bg-muted/60 text-foreground' : 'bg-transparent text-muted-foreground hover:text-foreground',
          )}
        >
          {m === 'readable' ? 'Readable' : 'JSON'}
        </button>
      ))}
    </div>
  )
}

interface JsonBlockProps {
  /** The body as text. JSON objects/arrays get the Readable/JSON toggle; anything else renders
   *  verbatim. The JSON view always shows this text as-is — never re-serialized, which would
   *  silently round big integer IDs past 2^53 and drop trailing zeros. */
  text: string
  /** Names the toggle for screen readers, e.g. "Response body". */
  label: string
  /** Tailwind max-height class shared by both views. */
  maxHeightClassName?: string
}

/** A read-only body display that opens in the readable view, with the exact JSON one click away. */
export function JsonBlock({ text, label, maxHeightClassName = 'max-h-32' }: JsonBlockProps) {
  const parsed = useMemo(() => parseJsonContainer(text), [text])
  const isLarge = useMemo(() => new TextEncoder().encode(text).length > LARGE_JSON_THRESHOLD_BYTES, [text])
  const [mode, setMode] = useState<JsonViewMode>(isLarge ? 'json' : 'readable')

  const raw = (
    <pre className={cn('font-mono text-xs text-foreground bg-muted/30 rounded p-2 overflow-auto whitespace-pre-wrap break-all', maxHeightClassName)}>
      {text}
    </pre>
  )

  if (!parsed.ok) return raw

  return (
    <div className="flex flex-col gap-1">
      <div className="flex justify-end">
        <JsonViewModeToggle mode={mode} onChange={setMode} label={label} />
      </div>
      {mode === 'readable' ? (
        <ReadableJson value={parsed.value} className={cn('bg-muted/30 rounded p-2 overflow-auto', maxHeightClassName)} />
      ) : raw}
    </div>
  )
}
