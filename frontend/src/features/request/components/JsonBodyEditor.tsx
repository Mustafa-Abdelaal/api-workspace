import { useMemo, useRef, useState } from 'react'
import { WandSparkles } from 'lucide-react'
import { cn } from '@/lib/utils'
import { beautifyJson } from '@/lib/beautifyJson'
import { renderHighlightedJson } from '@/lib/jsonHighlight'
import { parseJsonContainer } from '@/lib/readableJson'
import { JsonViewModeToggle, ReadableJson, type JsonViewMode } from '@/components/ReadableJson'
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip'

interface JsonBodyEditorProps {
  value: string
  onChange: (value: string) => void
  isInvalid: boolean
  placeholder?: string
  onBlur?: () => void
}

/**
 * Syntax-highlighted, line-numbered JSON textarea. No CodeMirror/Monaco —
 * a transparent-text textarea stacked over a colored <pre> overlay (same
 * tokenizer as the Raw response view), plus a scroll-synced gutter. Lines
 * render `whitespace-pre` (no soft-wrap) so one logical line is always one
 * visual line, keeping the gutter trivially correct.
 *
 * A Readable | JSON toggle swaps the editor for a read-only `ReadableJson` preview
 * of the current value (docs/rules/frontend.md "JSON Is Never the Only View") —
 * the only readable view of a nested body, which the Form rows can't represent.
 * Opens in JSON, where the body is typed.
 */
export function JsonBodyEditor({ value, onChange, isInvalid, placeholder, onBlur }: JsonBodyEditorProps) {
  const gutterRef = useRef<HTMLDivElement>(null)
  const overlayRef = useRef<HTMLPreElement>(null)
  const [mode, setMode] = useState<JsonViewMode>('json')
  const [note, setNote] = useState<{ text: string; forValue: string } | null>(null)
  const parsed = useMemo(() => (mode === 'readable' ? parseJsonContainer(value) : null), [mode, value])

  function handleBeautify() {
    if (!value.trim()) {
      setNote({ text: 'Nothing to format', forValue: value })
      return
    }
    const result = beautifyJson(value)
    if (result === null) {
      setNote({ text: 'Not valid JSON', forValue: value })
      return
    }
    if (result === value) {
      setNote({ text: 'Already formatted', forValue: value })
      return
    }
    onChange(result)
    setNote(null)
  }

  const lineCount = value.length === 0 ? 1 : value.split('\n').length

  function handleScroll(e: React.UIEvent<HTMLTextAreaElement>) {
    const { scrollTop, scrollLeft } = e.currentTarget
    if (gutterRef.current) gutterRef.current.scrollTop = scrollTop
    if (overlayRef.current) {
      overlayRef.current.scrollTop = scrollTop
      overlayRef.current.scrollLeft = scrollLeft
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <div className="flex justify-end items-center gap-1">
        {mode === 'json' && (
          <>
            <span role="status" className="text-[10px] text-muted-foreground">
              {note && note.forValue === value ? note.text : ''}
            </span>
            <Tooltip>
              <TooltipTrigger
                className="h-6 w-6 flex shrink-0 items-center justify-center rounded-md border-0 bg-transparent p-0 text-muted-foreground hover:text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label="Beautify"
                onClick={(e) => {
                  e.stopPropagation()
                  handleBeautify()
                }}
              >
                <WandSparkles size={14} aria-hidden="true" />
              </TooltipTrigger>
              <TooltipContent side="bottom" align="start">Beautify</TooltipContent>
            </Tooltip>
          </>
        )}
        <JsonViewModeToggle mode={mode} onChange={setMode} label="Request body" />
      </div>
      {parsed ? (
        parsed.ok ? (
          <ReadableJson
            value={parsed.value}
            className="w-full h-36 bg-muted/30 border border-border rounded resize-y overflow-auto px-2 py-1.5"
          />
        ) : (
          <p className="w-full rounded border border-border px-2 py-1.5 text-xs text-muted-foreground">
            {value.trim() ? 'This isn’t a valid JSON object or list yet — switch to JSON to fix it.' : 'Nothing entered yet.'}
          </p>
        )
      ) : (
        // A pure absolute-positioning stack anchored to this box's own height (not
        // its children's) — the gutter must never be in normal flow, or its full
        // (unclipped) content height would stretch the whole box to fit every
        // line instead of scrolling internally.
        <div
          className={cn(
            'relative w-full h-36 bg-muted/30 border rounded resize-y overflow-hidden focus-within:ring-1',
            isInvalid ? 'border-amber-700/50 dark:border-amber-400/50 focus-within:ring-amber-700/50 dark:focus-within:ring-amber-400/50' : 'border-border focus-within:ring-ring',
          )}
        >
          <div
            ref={gutterRef}
            aria-hidden="true"
            className="absolute inset-y-0 left-0 w-9 select-none overflow-hidden text-right pr-1.5 py-1.5 font-mono text-xs leading-5 text-muted-foreground"
          >
            {Array.from({ length: lineCount }, (_, i) => (
              <div key={i}>{i + 1}</div>
            ))}
          </div>
          <pre
            ref={overlayRef}
            aria-hidden="true"
            className="absolute inset-y-0 left-9 right-0 overflow-auto pointer-events-none px-2 py-1.5 font-mono text-xs leading-5 whitespace-pre"
          >
            {renderHighlightedJson(value)}
          </pre>
          <textarea
            className="absolute inset-y-0 left-9 right-0 bg-transparent text-transparent caret-foreground resize-none overflow-auto px-2 py-1.5 font-mono text-xs leading-5 whitespace-pre focus:outline-none placeholder:text-muted-foreground"
            placeholder={placeholder}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onBlur={onBlur}
            onScroll={handleScroll}
            aria-label="Request body"
            spellCheck={false}
            dir="auto"
          />
        </div>
      )}
    </div>
  )
}
