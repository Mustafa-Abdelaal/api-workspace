import { useRef, useState, useEffect, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, Check, Copy, Link2, Link2Off, Pencil, Terminal } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { useUIStore } from '@/lib/store'
import { getBasePathname, stripBaseOverlap, combineBaseAndPath } from '@/lib/urlUtils'
import { isMacPlatform } from '@/lib/platform'
import { SendButton } from '@/components/request/SendButton'
import { tryTriggerEasterEgg } from '@/lib/funMode'
import { VariableInput } from './VariableInput'
import { VariableChipSpan } from './variableChips'
import { PathParamChipSpan } from './pathParamChip'
import { parseUrlTokens } from '@/lib/urlTokens'
import { useAllVariableSuggestions } from '@/hooks/useAllVariableSuggestions'
import type { BaseUrlSource } from '@/lib/interpolation'

// ── Base URL chip ────────────────────────────────────────────────────────────
//
// Fixed-width — shows the literal label "Base URL" (or "No base URL set"), never the
// resolved value, the same convention this same bar already uses for a `{{variable}}`
// chip: the name is always visible, the real value only on hover. The value is
// identical across every endpoint in a project, so spending variable (and often large)
// bar width rendering it inline is low value; the chip's own click toggles it on/off for
// this one request — editing the actual value is a secondary action inside the hover
// popover, next to Copy, not the chip's primary click target.

interface BaseUrlChipProps {
  resolvedBaseUrl: string
  /** Which field is actually driving `resolvedBaseUrl` — governs tooltip copy and which
   * settings screen the Edit action opens (P0-1: the old always-"Project Settings" CTA
   * was wrong whenever an environment variable was the one actually winning). */
  baseUrlSource?: BaseUrlSource
  onOpenSettings?: () => void
  onOpenVariable?: () => void
  /** True when this tab's Base URL toggle is off — the request URL is sent exactly as
   * typed and no auth is injected (see `AuthPanel`'s banner). Renders a distinct "off"
   * state; clicking the chip again turns it back on. */
  disabled?: boolean
  /** Flips `disabled` for this tab — the chip's own click target. */
  onToggle?: () => void
}

const SOURCE_COPY: Record<BaseUrlSource, { tooltip: string; cta: string }> = {
  project: {
    tooltip: "From this project's Base URL field.",
    cta: 'Click to edit in Project Settings',
  },
  session: {
    tooltip: "Set by a session override on the `baseUrl` variable — overriding the project's Base URL field. Cleared on reload.",
    cta: '',
  },
  global: {
    tooltip: "Set by a global `baseUrl` variable — overriding the project's Base URL field.",
    cta: 'Click to edit in the Variables panel',
  },
  none: {
    tooltip: 'No base URL is set for this project or environment — the request below has no resolvable host.',
    cta: 'Click to set a Base URL in Project Settings',
  },
}

function BaseUrlChip({ resolvedBaseUrl, baseUrlSource = 'none', onOpenSettings, onOpenVariable, disabled = false, onToggle }: BaseUrlChipProps) {
  const chipRef = useRef<HTMLButtonElement>(null)
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState(false)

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

  function handleCopy() {
    void navigator.clipboard.writeText(resolvedBaseUrl)
    setCopied(true)
    setTimeout(() => setCopied(false), 1200)
  }

  // Driven by the actual value, not the source prop alone — a caller that only passes
  // `resolvedBaseUrl` (source left at its default) must still render a real chip, not
  // fall into the warning state just because `baseUrlSource` wasn't wired up.
  const isUnset = !resolvedBaseUrl
  const effectiveSource: BaseUrlSource = isUnset ? 'none' : baseUrlSource === 'none' ? 'project' : baseUrlSource
  const copy = SOURCE_COPY[effectiveSource]
  // Where the Edit action (in the hover popover, not the chip's own click) routes to —
  // Project Settings for the 'project'/'none' cases, the Variables panel for a Global
  // variable win, except a session override, which has no dedicated settings screen
  // (it's ephemeral and edited only via a `{{var}}` chip's own inline hover input).
  // There is no 'environment'/'project-variable' case — see `BaseUrlSource`.
  const handleEdit =
    effectiveSource === 'global'
      ? onOpenVariable
      : effectiveSource === 'session'
        ? undefined
        : onOpenSettings

  const tooltip =
    open && rect
      ? createPortal(
          <div
            style={{ position: 'fixed', left: rect.left, top: rect.bottom + 4, minWidth: 220, maxWidth: 360 }}
            className="z-50 bg-popover border border-border rounded-md shadow-lg p-2 flex flex-col gap-1.5"
            onMouseEnter={cancelHide}
            onMouseLeave={scheduleHide}
          >
            {!isUnset && (
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] text-muted-foreground font-mono break-all flex-1">
                  {resolvedBaseUrl}
                </span>
                <button
                  type="button"
                  className="shrink-0 w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground"
                  onClick={handleCopy}
                  aria-label="Copy base URL"
                  title="Copy base URL"
                >
                  {copied ? <Check size={11} className="text-emerald-500" /> : <Copy size={11} />}
                </button>
              </div>
            )}
            {disabled && (
              <span className="text-[10px] text-muted-foreground">
                Off for this request — the URL above is sent exactly as typed, and no auth
                is sent either. Click the chip to turn it back on.
              </span>
            )}
            <span className={cn('text-[10px]', isUnset ? 'text-amber-700 dark:text-amber-400' : 'text-muted-foreground')}>
              {copy.tooltip}
            </span>
            {/* Session overrides have no dedicated settings screen to route an Edit
                action to (they're ephemeral, edited only via a `{{baseUrl}}` chip's own
                inline hover input wherever it's typed) — say so instead of silently
                showing no action at all, the way every other source gets one. */}
            {effectiveSource === 'session' && (
              <span className="text-[10px] text-muted-foreground">
                Edit it via the <code className="font-mono">{'{{baseUrl}}'}</code> chip wherever you set the override.
              </span>
            )}
            {handleEdit && (
              <button
                type="button"
                className="self-start flex items-center gap-1 text-[10px] text-muted-foreground hover:text-foreground"
                onClick={handleEdit}
                aria-label="Edit Base URL"
              >
                <Pencil size={10} />
                {copy.cta}
              </button>
            )}
          </div>,
          document.body,
        )
      : null

  return (
    <>
      <button
        type="button"
        ref={chipRef}
        onClick={onToggle}
        onMouseEnter={show}
        onMouseLeave={scheduleHide}
        // Keyboard/screen-reader focus opens the same popover a mouse hover does — without
        // this, the resolved value, Copy, and Edit are only reachable with a mouse.
        onFocus={show}
        onBlur={scheduleHide}
        aria-pressed={!disabled}
        aria-label={disabled ? 'Base URL off — click to turn back on' : isUnset ? 'No base URL set — click to turn off' : `Base URL: ${resolvedBaseUrl} — click to turn off`}
        title={disabled ? 'Base URL is off for this request' : isUnset ? 'No base URL set' : resolvedBaseUrl}
        className={cn(
          // Fixed-width, content stays constant ("Base URL" / "No base URL set") — the
          // resolved value never renders inline, only in the hover popover above, so this
          // chip's width doesn't grow with (or repeat) the same value on every endpoint.
          'shrink-0 inline-flex items-center gap-1 px-1.5 h-9 rounded-lg text-[11px] font-mono border transition-colors',
          disabled
            ? 'border-dashed border-muted-foreground/30 bg-transparent text-muted-foreground/70 line-through hover:text-foreground'
            : isUnset
              ? 'border-amber-600/40 bg-amber-600/10 text-amber-700 hover:bg-amber-600/20 dark:border-amber-400/40 dark:bg-amber-400/10 dark:text-amber-400 dark:hover:bg-amber-400/20'
              : 'border-border bg-muted/40 text-muted-foreground hover:bg-muted/60',
        )}
      >
        {disabled ? <Link2Off size={11} /> : isUnset ? <AlertTriangle size={11} /> : <Link2 size={11} />}
        {/* "No base URL set" only applies to the warning styling above — once toggled off,
            the "off" story (dashed/struck) takes over regardless of isUnset, so the two
            states never contradict each other on the same label. */}
        <span className="whitespace-nowrap">{!disabled && isUnset ? 'No base URL set' : 'Base URL'}</span>
      </button>
      {tooltip}
    </>
  )
}

// ── URLBar ────────────────────────────────────────────────────────────────────

interface URLBarProps {
  tabId: string
  projectId?: string
  onSend: () => void
  isLoading: boolean
  /** Stops the request in flight; the Send button becomes Stop while one is running. */
  onCancel?: () => void
  resolvedBaseUrl?: string
  inputClassName?: string
  onCopyCurl?: () => void
  curlCopied?: boolean
  onToggleCurlPreview?: () => void
  curlPreviewOpen?: boolean
  onEditCurl?: () => void
  onOpenBaseUrlSettings?: () => void
  onOpenBaseUrlVariable?: () => void
  baseUrlSource?: BaseUrlSource
  /** True when this tab's Base URL toggle is off — see `RequestPanel.tsx`. Renders the
   * chip's "off" state and keeps it visible (even over an absolute-looking URL) so it can
   * be turned back on; suppresses the base-path dedupe and resolved-URL preview below,
   * since neither applies while the URL is sent exactly as typed. */
  baseUrlDisabled?: boolean
  onToggleBaseUrl?: () => void
}

export function URLBar({ tabId, projectId, onSend, isLoading, onCancel, resolvedBaseUrl = '', baseUrlSource = 'none', baseUrlDisabled = false, onToggleBaseUrl, inputClassName, onCopyCurl, curlCopied, onToggleCurlPreview, curlPreviewOpen, onEditCurl, onOpenBaseUrlSettings, onOpenBaseUrlVariable }: URLBarProps) {
  const url = useUIStore((s) => s.requestDrafts[tabId]?.url ?? '')
  const setDraftUrl = useUIStore((s) => s.setDraftUrl)
  const setCurlImportDialogOpen = useUIStore((s) => s.setCurlImportDialogOpen)
  const urlBarFocusTrigger = useUIStore((s) => s.urlBarFocusTrigger)
  const suggestions = useAllVariableSuggestions(projectId)
  const varInputRef = useRef<HTMLInputElement>(null)
  const wrapperRef = useRef<HTMLDivElement>(null)
  const [focused, setFocused] = useState(false)
  const [previewRect, setPreviewRect] = useState<DOMRect | null>(null)
  const [scrollLeft, setScrollLeft] = useState(0)

  // Ctrl/Cmd+L (global handler in WorkspacePage) bumps this token — focus straight to the URL bar.
  useEffect(() => {
    if (urlBarFocusTrigger === 0) return
    varInputRef.current?.focus()
  }, [urlBarFocusTrigger])

  // Mirror the real input's horizontal scroll onto the chip overlay so long URLs
  // stay aligned with the (invisible, while chip mode is active) native caret.
  useEffect(() => {
    const el = varInputRef.current
    if (!el) return
    const sync = () => setScrollLeft(el.scrollLeft)
    el.addEventListener('scroll', sync)
    el.addEventListener('click', sync)
    el.addEventListener('keyup', sync)
    el.addEventListener('input', sync)
    return () => {
      el.removeEventListener('scroll', sync)
      el.removeEventListener('click', sync)
      el.removeEventListener('keyup', sync)
      el.removeEventListener('input', sync)
    }
  }, [])

  // Show the Base URL chip whenever the path isn't already absolute — including when
  // nothing resolved, so the "No base URL set" warning state (P0-3) is visible instead
  // of the chip just disappearing and leaving the bare unresolvable path with no cue.
  // `wouldApplyBase` also gates the dedupe/preview below, which only make sense while a
  // Base URL is actually being combined with the path.
  const wouldApplyBase = !baseUrlDisabled && !url.match(/^https?:\/\//)
  // The chip itself stays visible while toggled off (regardless of the URL's own shape)
  // so its "off" state is always reachable to turn back on.
  const showPrefix = wouldApplyBase || baseUrlDisabled

  // Display-only overlap fix: when the path already repeats the base URL's own path
  // segment (import artifact — see Track D), hide the duplicate while unfocused.
  // The raw `url` in the store is untouched; this only changes what renders.
  const basePathname = wouldApplyBase ? getBasePathname(resolvedBaseUrl) : ''
  const dedupedUrl = stripBaseOverlap(url, basePathname)
  const hasOverlap = dedupedUrl !== url

  const displayUrl = !focused && hasOverlap ? dedupedUrl : url
  // URL-specific token parsing (not the shared variableChipParsing.ts) — the URL bar is
  // the one field where a bare single-brace `{token}` is a meaningful, flaggable mismatch
  // (Postman/Swagger-style path parameter) rather than incidental text (see P0-3).
  const chips = parseUrlTokens(displayUrl)
  const hasChips = chips.some((p) => p.type === 'var' || p.type === 'pathParam')
  // Chip mode: variable-token formatting is live (on regardless of focus, per Postman-grade
  // UX — no need to blur to see it); the base-path overlap dedupe is a separate, unrelated
  // display-only fix that stays blur-only (hides the duplicate only while not editing).
  const chipModeActive = hasChips || (!focused && hasOverlap)

  // Resolved-URL preview: while editing with an abbreviated base chip showing,
  // surface the exact URL that will be sent (base + path, concatenated as-sent).
  useEffect(() => {
    if (focused && wouldApplyBase && wrapperRef.current) {
      setPreviewRect(wrapperRef.current.getBoundingClientRect())
    } else {
      setPreviewRect(null)
    }
  }, [focused, wouldApplyBase])

  function handleSend() {
    if (tryTriggerEasterEgg(url)) return
    onSend()
  }

  return (
    <div ref={wrapperRef} className="flex items-center gap-2 flex-1 min-w-0">
      {/*
       * Outer wrapper is the positioning root for the chip overlay.
       * VariableInput always in DOM so getByRole('textbox') works in tests.
       * text-transparent (not opacity-0 — that would hide the caret too) only
       * applied when the chip overlay is replacing the visual text.
       */}
      {showPrefix && (
        <BaseUrlChip
          resolvedBaseUrl={resolvedBaseUrl}
          baseUrlSource={baseUrlSource}
          onOpenSettings={onOpenBaseUrlSettings}
          onOpenVariable={onOpenBaseUrlVariable}
          disabled={baseUrlDisabled}
          onToggle={onToggleBaseUrl}
        />
      )}
      <div className="relative flex-1 min-w-0">
        <VariableInput
          ref={varInputRef}
          value={url}
          onChange={(v) => setDraftUrl(tabId, v)}
          suggestions={suggestions}
          placeholder="https://api.example.com/path"
          aria-label="Request URL"
          className={cn(chipModeActive ? 'text-transparent caret-foreground' : undefined, inputClassName)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
        />

        {/* Chip overlay — rendered live whenever the (possibly de-duplicated) URL has
            {{var}} tokens, or (unfocused only) when base-path overlap was stripped for
            display. pointer-events:none lets clicks pass through to the underlying
            input. Chip spans use pointer-events:auto for tooltips. */}
        {chipModeActive && (
          <div
            className="absolute inset-0 flex items-center px-3 pointer-events-none overflow-hidden rounded-lg"
            aria-hidden
          >
            <span
              className="flex items-center overflow-hidden whitespace-nowrap"
              style={{ transform: `translateX(-${scrollLeft}px)` }}
            >
              {chips.map((part, i) => {
                if (part.type === 'text') {
                  return (
                    <span
                      key={i}
                      className="font-mono text-xs text-foreground whitespace-pre"
                    >
                      {part.content}
                    </span>
                  )
                }
                if (part.type === 'pathParam') {
                  return <PathParamChipSpan key={i} token={part.token} />
                }
                return <VariableChipSpan key={i} varKey={part.key} suggestions={suggestions} />
              })}
            </span>
          </div>
        )}
      </div>

      {previewRect &&
        createPortal(
          <div
            style={{ position: 'fixed', left: previewRect.left, top: previewRect.bottom + 4, maxWidth: 640 }}
            className="z-40 text-[10px] font-mono text-muted-foreground/80 bg-popover border border-border rounded px-2 py-1 truncate"
            aria-hidden
          >
            → {combineBaseAndPath(resolvedBaseUrl, url)}
          </div>,
          document.body,
        )}

      {!url && (
        <button
          type="button"
          className="shrink-0 h-7 px-2 flex items-center justify-center font-mono text-[10px] text-muted-foreground hover:text-muted-foreground border border-dashed border-border/50 hover:border-border rounded transition-colors"
          onClick={() => setCurlImportDialogOpen(true)}
          aria-label="Import from cURL"
          title="Paste a cURL command"
        >
          {'>_'}
        </button>
      )}
      {onCopyCurl && (onEditCurl || onToggleCurlPreview) ? (
        <DropdownMenu>
          <DropdownMenuTrigger
            className="shrink-0 h-7 w-7 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
            aria-label="cURL actions menu"
          >
            {curlCopied
              ? <Check className="h-3.5 w-3.5 text-emerald-500" />
              : <Terminal className="h-3.5 w-3.5" />
            }
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-[160px]">
            <DropdownMenuItem onClick={onCopyCurl} className="text-xs gap-2">
              <Copy size={11} />
              Copy as cURL
            </DropdownMenuItem>
            {onToggleCurlPreview && (
              <DropdownMenuItem onClick={onToggleCurlPreview} className="text-xs gap-2">
                <Terminal size={11} />
                {curlPreviewOpen ? 'Hide preview' : 'Show preview'}
              </DropdownMenuItem>
            )}
            {onEditCurl && (
              <DropdownMenuItem onClick={onEditCurl} className="text-xs gap-2">
                <Pencil size={11} />
                Edit as cURL
                <span className="ml-auto text-muted-foreground font-mono text-[10px]">{isMacPlatform() ? '⌘E' : 'Ctrl+E'}</span>
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : onCopyCurl ? (
        <button
          type="button"
          className="shrink-0 h-7 w-7 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
          onClick={onCopyCurl}
          aria-label="Copy as cURL"
          title="Copy as cURL"
        >
          {curlCopied
            ? <Check className="h-3.5 w-3.5 text-emerald-500" />
            : <Terminal className="h-3.5 w-3.5" />
          }
        </button>
      ) : null}
      <SendButton onSend={handleSend} isLoading={isLoading} onCancel={onCancel} />
    </div>
  )
}
