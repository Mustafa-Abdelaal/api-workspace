import { useRef, useState, useEffect, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/utils'

interface PathParamChipSpanProps {
  token: string
}

/**
 * A bare single-brace `{token}` segment in the URL bar — always rendered with the
 * same red/unresolved treatment `VariableChipSpan` uses for an unset `{{var}}`,
 * since this syntax never resolves to anything in this app (see P0-3): there is no
 * separate "Path Variables" subsystem, only the `{{var}}` interpolation system.
 */
export function PathParamChipSpan({ token }: PathParamChipSpanProps) {
  const chipRef = useRef<HTMLSpanElement>(null)
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const [open, setOpen] = useState(false)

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
            style={{ position: 'fixed', left: rect.left, top: rect.bottom + 4, minWidth: 220, maxWidth: 320 }}
            className="z-50 bg-popover border border-border rounded-md shadow-lg p-2"
            onMouseEnter={cancelHide}
            onMouseLeave={scheduleHide}
          >
            <div className="text-[10px] text-muted-foreground">
              <span className="font-mono">{`{${token}}`}</span> isn't a recognized variable —
              use <span className="font-mono">{`{{${token}}}`}</span> and set a value in the
              Variables panel.
            </div>
          </div>,
          document.body,
        )
      : null

  return (
    <>
      <span
        ref={chipRef}
        className={cn(
          'font-mono text-xs rounded-[3px] cursor-default pointer-events-auto underline decoration-dotted underline-offset-2',
          'text-red-600 dark:text-red-400 bg-red-500/10 decoration-red-500/50',
        )}
        onMouseEnter={show}
        onMouseLeave={scheduleHide}
        tabIndex={-1}
        aria-hidden
      >
        {`{${token}}`}
      </span>
      {tooltip}
    </>
  )
}
