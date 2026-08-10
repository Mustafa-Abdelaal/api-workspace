import { useRef, useState, useEffect, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useUIStore } from '@/lib/store'
import type { VariableSuggestion } from '@/hooks/useAllVariableSuggestions'

// ── Chip parsing ──────────────────────────────────────────────────────────────
// Shared by URLBar.tsx (its own local copy, url-specific) and VariableInput's
// opt-in `chips` mode — any field that accepts `{{var}}` templates can render
// the same hover-preview-with-local-override chip Postman-style.

type TextPart = { type: 'text'; content: string }
type VarPart = { type: 'var'; key: string }
export type VariableChipPart = TextPart | VarPart

export function parseVariableChips(value: string): VariableChipPart[] {
  const parts: VariableChipPart[] = []
  const regex = /\{\{([^}]+)}}/g
  let lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = regex.exec(value)) !== null) {
    if (match.index > lastIndex) {
      parts.push({ type: 'text', content: value.slice(lastIndex, match.index) })
    }
    parts.push({ type: 'var', key: match[1].trim() })
    lastIndex = regex.lastIndex
  }
  if (lastIndex < value.length) {
    parts.push({ type: 'text', content: value.slice(lastIndex) })
  }
  return parts
}

// ── Chip tooltip ──────────────────────────────────────────────────────────────

interface VariableChipSpanProps {
  varKey: string
  suggestions: VariableSuggestion[]
}

/**
 * A single `{{varKey}}` chip: green if resolvable, red if not. Hovering shows the
 * resolved value plus a session-override input (Postman-style local override —
 * never touches the underlying variable, cleared independently). Ported from
 * URLBar.tsx's ChipSpan so any `{{var}}`-accepting field can offer the same
 * hover-preview/override affordance, not just the URL bar.
 */
export function VariableChipSpan({ varKey, suggestions }: VariableChipSpanProps) {
  const sessionOverrides = useUIStore((s) => s.sessionOverrides)
  const setSessionOverride = useUIStore((s) => s.setSessionOverride)
  const clearSessionOverride = useUIStore((s) => s.clearSessionOverride)
  const activeEnvironmentId = useUIStore((s) => s.activeEnvironmentId)

  const chipRef = useRef<HTMLSpanElement>(null)
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const [open, setOpen] = useState(false)

  const hasOverride = varKey in sessionOverrides
  const overrideValue = sessionOverrides[varKey] ?? ''
  const suggestion = suggestions.find((s) => s.key === varKey)
  const resolvedLabel = hasOverride ? overrideValue : (suggestion?.value ?? null)
  const isResolved = hasOverride || suggestion !== undefined

  const show = useCallback(() => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current)
    if (chipRef.current) setRect(chipRef.current.getBoundingClientRect())
    setOpen(true)
  }, [])

  const scheduleHide = useCallback(() => {
    hideTimerRef.current = setTimeout(() => setOpen(false), 150)
  }, [])

  const cancelHide = useCallback(() => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current)
  }, [])

  useEffect(() => () => { if (hideTimerRef.current) clearTimeout(hideTimerRef.current) }, [])

  const tooltip =
    open && rect
      ? createPortal(
          <div
            style={{ position: 'fixed', left: rect.left, top: rect.bottom + 4, minWidth: 220 }}
            className="z-50 bg-popover border border-border rounded-md shadow-lg p-2 flex flex-col gap-1.5"
            onMouseEnter={cancelHide}
            onMouseLeave={scheduleHide}
          >
            <div className="text-[10px] text-muted-foreground font-mono truncate">
              {resolvedLabel !== null && resolvedLabel !== ''
                ? `${varKey} = ${resolvedLabel}`
                : <span className="italic">
                    {activeEnvironmentId
                      ? `${varKey} is not defined in the active environment`
                      : 'No environment selected'}
                  </span>
              }
            </div>
            <input
              className="h-6 text-xs border border-input rounded-md px-1.5 font-mono bg-input/30 outline-none focus:border-ring"
              placeholder="Session override…"
              value={overrideValue}
              onChange={(e) => setSessionOverride(varKey, e.target.value)}
              onFocus={cancelHide}
              onMouseEnter={cancelHide}
              aria-label={`Session override for ${varKey}`}
            />
            {hasOverride && (
              <button
                className="flex items-center gap-0.5 text-[10px] text-muted-foreground hover:text-destructive self-end leading-none"
                onClick={() => clearSessionOverride(varKey)}
                aria-label={`Clear session override for ${varKey}`}
              >
                <X size={8} />
                clear
              </button>
            )}
          </div>,
          document.body,
        )
      : null

  return (
    <>
      <span
        ref={chipRef}
        className={cn(
          'inline-flex items-center px-1 rounded text-[11px] font-mono border cursor-default pointer-events-auto shrink-0',
          isResolved
            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-400/30 dark:border-emerald-400/30'
            : 'bg-red-500/15 text-red-600 dark:text-red-400 border-red-400/30 dark:border-red-400/30',
        )}
        onMouseEnter={show}
        onMouseLeave={scheduleHide}
        tabIndex={-1}
        aria-hidden
      >
        {`{{${varKey}}}`}
      </span>
      {tooltip}
    </>
  )
}
