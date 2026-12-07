import { useState, useEffect, useRef } from 'react'
import { Check, X } from 'lucide-react'
import { Textarea } from '@/components/ui/textarea'
import { Button } from '@/components/ui/button'
import { parseCurl } from '@/lib/parseCurl'
import type { ParsedCurl } from '@/lib/parseCurl'

interface CurlEditModeProps {
  initialCurl: string
  onApply: (parsed: ParsedCurl) => void
  onCancel: () => void
  onSend: (parsed: ParsedCurl) => void
  /** False in the pane that doesn't have focus in a split: its Ctrl+Enter and Esc then do nothing. */
  isFocusedPane?: boolean
}

type ParseState =
  | { ok: true; parsed: ParsedCurl; summary: string }
  | { ok: false; error: string }
  | null

export function CurlEditMode({ initialCurl, onApply, onCancel, onSend, isFocusedPane = true }: CurlEditModeProps) {
  const [value, setValue] = useState(initialCurl)
  const [parseState, setParseState] = useState<ParseState>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  function runParse(raw: string) {
    if (!raw.trim()) { setParseState(null); return }
    try {
      const parsed = parseCurl(raw)
      const summary = `${parsed.method} ${parsed.url}`
      setParseState({ ok: true, parsed, summary })
    } catch (err) {
      setParseState({ ok: false, error: err instanceof Error ? err.message : 'Parse error' })
    }
  }

  // Parse on mount with initial value
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- mount-only parse; runParse is called once to seed the indicator, no cascading renders
    runParse(initialCurl)
    textareaRef.current?.focus()
    textareaRef.current?.select()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Ctrl+Enter fires from this mode
  useEffect(() => {
    if (!isFocusedPane) return
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault()
        e.stopPropagation()
        if (parseState?.ok) onSend(parseState.parsed)
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        onCancel()
      }
    }
    document.addEventListener('keydown', handleKeyDown, true)
    return () => document.removeEventListener('keydown', handleKeyDown, true)
  }, [parseState, onSend, onCancel, isFocusedPane])

  function handleChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    const raw = e.target.value
    setValue(raw)
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => runParse(raw), 300)
  }

  useEffect(() => () => { if (timerRef.current) clearTimeout(timerRef.current) }, [])

  return (
    <div className="flex flex-col gap-2 px-3 py-2 border-b border-border">
      <Textarea
        ref={textareaRef}
        value={value}
        onChange={handleChange}
        className="font-mono text-xs resize-none min-h-[120px]"
        placeholder="curl -X POST 'https://api.example.com/...' \&#10;  -H 'Content-Type: application/json' \&#10;  -d '{...}'"
        spellCheck={false}
        aria-label="Edit as cURL"
      />

      {/* Parse indicator */}
      {parseState !== null && (
        <div className={`flex items-center gap-1.5 text-[11px] font-mono ${parseState.ok ? 'text-emerald-700 dark:text-emerald-500' : 'text-amber-700 dark:text-amber-400'}`}>
          {parseState.ok ? (
            <>
              <Check size={11} />
              <span>Valid — {parseState.summary}</span>
            </>
          ) : (
            <>
              <X size={11} />
              <span>{parseState.error}</span>
            </>
          )}
        </div>
      )}

      <div className="flex items-center gap-2 justify-end">
        <Button
          variant="ghost"
          size="sm"
          className="h-7 px-3 text-xs"
          onClick={onCancel}
        >
          Cancel
        </Button>
        <Button
          size="sm"
          className="h-7 px-3 text-xs"
          disabled={!parseState?.ok}
          onClick={() => { if (parseState?.ok) onApply(parseState.parsed) }}
        >
          Apply &amp; Exit
        </Button>
      </div>
    </div>
  )
}
