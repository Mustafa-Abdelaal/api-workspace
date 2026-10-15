import { useRef, useState, useEffect, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useUIStore } from '@/lib/store'
import type { VariableSuggestion } from '@/hooks/useAllVariableSuggestions'

// Chip parsing lives in variableChipParsing.ts — react-refresh requires this
// file to export only components.

interface VariableChipSpanProps {
  varKey: string
  suggestions: VariableSuggestion[]
  /** Takes the surrounding overlay's font size instead of `text-xs` — `VariableInput` sets
   *  it from the real input, so the chip stays as wide as the text it covers. */
  inheritFontSize?: boolean
}

/**
 * A single `{{varKey}}` chip: green if resolvable, red if not. Hovering shows the
 * resolved value plus a session-override input (Postman-style local override —
 * never touches the underlying variable, cleared independently). Ported from
 * URLBar.tsx's ChipSpan so any `{{var}}`-accepting field can offer the same
 * hover-preview/override affordance, not just the URL bar.
 */
export function VariableChipSpan({ varKey, suggestions, inheritFontSize = false }: VariableChipSpanProps) {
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
  // A name an earlier Workflow step extracts beats a session override inside that workflow
  // (WF-06), so its chip shows the workflow's value and offers no override to type.
  const isWorkflowValue = suggestion?.scope === 'workflow'
  const resolvedLabel = isWorkflowValue ? suggestion.value : hasOverride ? overrideValue : (suggestion?.value ?? null)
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
                    {isWorkflowValue
                      ? `${varKey} is set by an earlier step of this workflow`
                      : activeEnvironmentId
                        ? `${varKey} is not defined in the active environment`
                        : 'No environment selected'}
                  </span>
              }
            </div>
            {!isWorkflowValue && (
              <input
                className="h-6 text-xs border border-input rounded-md px-1.5 font-mono bg-input/30 placeholder:text-muted-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring"
                placeholder="Session override…"
                value={overrideValue}
                onChange={(e) => setSessionOverride(varKey, e.target.value)}
                onFocus={cancelHide}
                onMouseEnter={cancelHide}
                aria-label={`Session override for ${varKey}`}
              />
            )}
            {!isWorkflowValue && hasOverride && (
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
      {/*
       * Zero-footprint styling on purpose: no padding/border/margin, so this span's
       * rendered width exactly matches the plain-text width of the same characters in
       * the real (invisible) <input> beneath it — required for the overlay to stay
       * pixel-aligned with the native caret while the field has focus (see VariableInput).
       * Distinctness comes from color + background tint + dotted underline instead.
       */}
      <span
        ref={chipRef}
        className={cn(
          'font-mono rounded-[3px] cursor-default pointer-events-auto underline decoration-dotted underline-offset-2',
          !inheritFontSize && 'text-xs',
          isResolved
            ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 decoration-emerald-500/50'
            : 'text-red-700 dark:text-red-400 bg-red-500/10 decoration-red-500/50',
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
