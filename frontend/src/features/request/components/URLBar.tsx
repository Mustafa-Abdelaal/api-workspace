import { useRef, useState, useEffect, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, Pencil, Terminal, X } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { useUIStore } from '@/lib/store'
import { SendButton } from '@/components/request/SendButton'
import { VariableInput } from './VariableInput'
import { useAllVariableSuggestions } from '@/hooks/useAllVariableSuggestions'
import type { VariableSuggestion } from '@/hooks/useAllVariableSuggestions'

// ── Chip parsing ──────────────────────────────────────────────────────────────

type TextPart = { type: 'text'; content: string }
type VarPart  = { type: 'var';  key: string }
type UrlPart  = TextPart | VarPart

function parseChips(value: string): UrlPart[] {
  const parts: UrlPart[] = []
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

interface ChipSpanProps {
  varKey: string
  suggestions: VariableSuggestion[]
}

function ChipSpan({ varKey, suggestions }: ChipSpanProps) {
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

// ── URLBar ────────────────────────────────────────────────────────────────────

interface URLBarProps {
  tabId: string
  onSend: () => void
  isLoading: boolean
  resolvedBaseUrl?: string
  inputClassName?: string
  onCopyCurl?: () => void
  curlCopied?: boolean
  onToggleCurlPreview?: () => void
  curlPreviewOpen?: boolean
  onEditCurl?: () => void
}

export function URLBar({ tabId, onSend, isLoading, resolvedBaseUrl = '', inputClassName, onCopyCurl, curlCopied, onToggleCurlPreview, curlPreviewOpen, onEditCurl }: URLBarProps) {
  const url = useUIStore((s) => s.requestDrafts[tabId]?.url ?? '')
  const setDraftUrl = useUIStore((s) => s.setDraftUrl)
  const setCurlImportDialogOpen = useUIStore((s) => s.setCurlImportDialogOpen)
  const suggestions = useAllVariableSuggestions()
  const varInputRef = useRef<HTMLInputElement>(null)
  const [focused, setFocused] = useState(false)

  const chips = parseChips(url)
  const hasChips = chips.some((p) => p.type === 'var')
  // Chip mode: only active when not focused AND the URL actually contains {{vars}}.
  // Plain text URLs show the input normally — no chip overlay, no duplicate DOM text.
  const chipModeActive = !focused && hasChips

  // Show base URL prefix when: a base URL is resolved, the path doesn't start with http(s)://
  const showPrefix = !!resolvedBaseUrl && !url.match(/^https?:\/\//)

  return (
    <div className="flex items-center gap-2 flex-1 min-w-0">
      {/*
       * Outer wrapper is the positioning root for the chip overlay.
       * VariableInput always in DOM so getByRole('textbox') works in tests.
       * opacity-0 only applied when chip overlay replaces the visual input.
       */}
      {showPrefix && (
        <span
          className="shrink-0 text-xs font-mono text-muted-foreground/60 bg-muted/30 border border-border rounded-lg px-2 h-9 flex items-center whitespace-nowrap select-none"
          title={`Base URL: ${resolvedBaseUrl}`}
          aria-label="Base URL prefix"
        >
          {resolvedBaseUrl}
        </span>
      )}
      <div className="relative flex-1 min-w-0">
        <VariableInput
          ref={varInputRef}
          value={url}
          onChange={(v) => setDraftUrl(tabId, v)}
          suggestions={suggestions}
          placeholder="https://api.example.com/path"
          aria-label="Request URL"
          className={cn(chipModeActive ? 'opacity-0' : undefined, inputClassName)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
        />

        {/* Chip overlay — only rendered when the URL has {{var}} tokens and is not focused.
            pointer-events:none lets clicks pass through to the underlying input.
            Chip spans use pointer-events:auto so hover tooltips still work. */}
        {chipModeActive && (
          <div
            className="absolute inset-0 flex items-center px-3 pointer-events-none overflow-hidden rounded-lg"
            aria-hidden
          >
            <span className="flex items-center gap-0.5 overflow-hidden">
              {chips.map((part, i) =>
                part.type === 'text' ? (
                  <span
                    key={i}
                    className="font-mono text-xs text-foreground whitespace-pre shrink-0"
                  >
                    {part.content}
                  </span>
                ) : (
                  <ChipSpan key={i} varKey={part.key} suggestions={suggestions} />
                ),
              )}
            </span>
          </div>
        )}
      </div>

      {!url && (
        <button
          type="button"
          className="shrink-0 h-7 px-2 flex items-center justify-center font-mono text-[10px] text-muted-foreground/50 hover:text-muted-foreground border border-dashed border-border/50 hover:border-border rounded transition-colors"
          onClick={() => setCurlImportDialogOpen(true)}
          aria-label="Import from cURL"
          title="Paste a cURL command"
        >
          {'>_'}
        </button>
      )}
      {onCopyCurl && (
        <div className="shrink-0 flex items-center">
          <button
            type="button"
            className="h-7 w-7 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
            onClick={onCopyCurl}
            aria-label="Copy as cURL"
            title="Copy as cURL"
          >
            {curlCopied
              ? <Check className="h-3.5 w-3.5 text-emerald-500" />
              : <Terminal className="h-3.5 w-3.5" />
            }
          </button>
          {onEditCurl ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                className="h-7 w-4 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
                aria-label="cURL actions menu"
              >
                <ChevronDown className="h-3 w-3" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-[160px]">
                {onToggleCurlPreview && (
                  <DropdownMenuItem onClick={onToggleCurlPreview} className="text-xs gap-2">
                    <Terminal size={11} />
                    {curlPreviewOpen ? 'Hide preview' : 'Show preview'}
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onClick={onEditCurl} className="text-xs gap-2">
                  <Pencil size={11} />
                  Edit as cURL
                  <span className="ml-auto text-muted-foreground/60 font-mono text-[10px]">⌘E</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : onToggleCurlPreview ? (
            <button
              type="button"
              className={cn(
                'h-7 w-4 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors',
                curlPreviewOpen && 'text-foreground',
              )}
              onClick={onToggleCurlPreview}
              aria-label="Toggle cURL preview"
              title="Show cURL preview"
            >
              <ChevronDown className={cn('h-3 w-3 transition-transform', curlPreviewOpen && 'rotate-180')} />
            </button>
          ) : null}
        </div>
      )}
      <SendButton onSend={onSend} isLoading={isLoading} />
    </div>
  )
}
