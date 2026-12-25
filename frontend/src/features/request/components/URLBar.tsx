import { useId, useRef, useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { toast } from 'sonner'
import type { CompareTarget } from '@/hooks/useCompareSend'
import { AlertTriangle, Check, ChevronDown, ClipboardPaste, Copy, Info, Link2, Link2Off, Pencil, Terminal } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Input } from '@/components/ui/input'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useUpdateProject } from '@/features/projects/queries/useProjectMutations'
import { cn } from '@/lib/utils'
import { useUIStore } from '@/lib/store'
import { getBasePathname, stripBaseOverlap, combineBaseAndPath, formatBaseUrlHost, hasUnresolvedVariable } from '@/lib/urlUtils'
import { isMacPlatform } from '@/lib/platform'
import { SendButton } from '@/components/request/SendButton'
import { tryTriggerEasterEgg } from '@/lib/funMode'
import { playEffect } from '@/lib/sakuga'
import { caretPoint } from '@/lib/sakuga/caret'
import { levelRank } from '@/lib/sakuga/registry'
import { useUnresolvedVariablesForActiveRequest } from '@/hooks/useUnresolvedVariablesForActiveRequest'
import { useVariableScopesLoading } from '@/hooks/useVariableScopes'
import { VariableInput } from './VariableInput'
import { VariableChipSpan } from './variableChips'
import { PathParamChipSpan } from './pathParamChip'
import { parseUrlTokens } from '@/lib/urlTokens'
import { parseCurl, type ParsedCurl } from '@/lib/parseCurl'
import { useAllVariableSuggestions } from '@/hooks/useAllVariableSuggestions'
import type { BaseUrlSource } from '@/lib/interpolation'
import { copyToClipboard } from '@/lib/clipboard'

// ── Base URL chip ────────────────────────────────────────────────────────────
//
// Shows the host the request will hit — the resolved base URL without its scheme
// (`api.staging.example.com/v1`), muted and truncated, full value in `title` and the
// accessible name — so the destination is on screen at Send, and switching Staging →
// Production visibly changes it (2026-10-05 UX audit, UX-endpoint-base-url-hidden; this
// reverses the earlier label-only "Base URL" chip). An empty value reads "No base URL"
// and a value with an unresolved `{{variable}}` is shown as written, never as a fake
// host. The chip's click opens a popover with the full value, Copy, Edit, and the
// explicit per-request on/off control — the chip's click no longer toggles silently.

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
   * state; the popover's toggle turns it back on. */
  disabled?: boolean
  /** Flips `disabled` for this tab — the popover's "Turn off / Turn back on" control. */
  onToggle?: () => void
  /** Project the "No base URL" field saves to; without it (or without `canEdit`) the popover only offers Send as typed. */
  projectId?: string
  /** The member may edit the project, so may set its Base URL. */
  canEdit?: boolean
}

/** The "No base URL" popover's body: a field that saves the project's Base URL, and Send as typed.
 *  The Base URL is one value per project (`project.base_url`), so it applies to every environment. */
function NoBaseUrlForm({ projectId, canEdit, onSendAsTyped, onSaved }: {
  projectId?: string
  canEdit: boolean
  onSendAsTyped?: () => void
  onSaved: () => void
}) {
  const fieldId = useId()
  const [value, setValue] = useState('')
  const updateProject = useUpdateProject()
  const trimmed = value.trim()
  const canSave = canEdit && !!projectId

  function handleSave(e: React.FormEvent) {
    e.preventDefault()
    if (!projectId || !trimmed) return
    updateProject.mutate({ id: projectId, payload: { base_url: trimmed } }, { onSuccess: onSaved })
  }

  return (
    <div className="flex flex-col gap-1.5">
      {canSave ? (
        <form onSubmit={handleSave} className="flex flex-col gap-1">
          <div className="flex items-center gap-1 text-muted-foreground">
            <label htmlFor={fieldId}>Base URL</label>
            <Tooltip>
              <TooltipTrigger
                className="h-4 w-4 flex items-center justify-center rounded-sm border-0 bg-transparent p-0 hover:text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label="Saved for this project, same in every environment"
              >
                <Info size={11} aria-hidden="true" />
              </TooltipTrigger>
              <TooltipContent side="bottom" align="start">Saved for this project, same in every environment</TooltipContent>
            </Tooltip>
          </div>
          <div className="flex items-center gap-1.5">
            <Input
              id={fieldId}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder="https://api.example.com"
              className="h-7 text-xs font-mono"
              autoComplete="off"
              spellCheck={false}
            />
            <button
              type="submit"
              disabled={!trimmed || updateProject.isPending}
              className="shrink-0 h-7 px-2.5 rounded-md bg-primary text-primary-foreground text-xs font-medium disabled:opacity-50 outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Save
            </button>
          </div>
          {updateProject.isError && <span role="alert" className="text-red-700 dark:text-red-400">Could not save the Base URL. Try again.</span>}
        </form>
      ) : null}
      {onSendAsTyped && (
        <button
          type="button"
          className="self-start h-6 rounded-sm text-muted-foreground underline underline-offset-2 hover:text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={onSendAsTyped}
        >
          Send as typed
        </button>
      )}
    </div>
  )
}

const SOURCE_COPY: Record<BaseUrlSource, { tooltip: string; cta: string }> = {
  project: {
    tooltip: "From this project's Base URL field.",
    cta: 'Edit in Project Settings',
  },
  session: {
    tooltip: "Set by a session override on the `baseUrl` variable — overriding the project's Base URL field. Cleared on reload.",
    cta: '',
  },
  global: {
    tooltip: "Set by a global `baseUrl` variable — overriding the project's Base URL field.",
    cta: 'Edit in the Variables panel',
  },
  none: {
    tooltip: 'No base URL is set for this project or environment — the request below has no resolvable host.',
    cta: 'Set a Base URL in Project Settings',
  },
}

function BaseUrlChip({ resolvedBaseUrl, baseUrlSource = 'none', onOpenSettings, onOpenVariable, disabled = false, onToggle, projectId, canEdit = false }: BaseUrlChipProps) {
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => () => { if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current) }, [])

  async function handleCopy(anchor: Element) {
    if (!(await copyToClipboard(resolvedBaseUrl, anchor))) return
    setCopied(true)
    if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current)
    copiedTimerRef.current = setTimeout(() => setCopied(false), 1200)
  }

  // Driven by the actual value, not the source prop alone — a caller that only passes
  // `resolvedBaseUrl` (source left at its default) must still render a real chip, not
  // fall into the warning state just because `baseUrlSource` wasn't wired up.
  const isUnset = !resolvedBaseUrl.trim()
  const isUnresolved = !isUnset && hasUnresolvedVariable(resolvedBaseUrl)
  const host = isUnset ? '' : formatBaseUrlHost(resolvedBaseUrl)
  const effectiveSource: BaseUrlSource = isUnset ? 'none' : baseUrlSource === 'none' ? 'project' : baseUrlSource
  const copy = SOURCE_COPY[effectiveSource]
  // Where the Edit action routes to — Project Settings for the 'project'/'none' cases,
  // the Variables panel for a Global variable win, except a session override, which has
  // no dedicated settings screen (it's ephemeral and edited only via a `{{var}}` chip's
  // own inline hover input). There is no 'environment'/'project-variable' case — see
  // `BaseUrlSource`.
  const handleEdit =
    effectiveSource === 'global'
      ? onOpenVariable
      : effectiveSource === 'session'
        ? undefined
        : onOpenSettings

  const warn = !disabled && (isUnset || isUnresolved)
  // Nothing to edit but a field: the popover is the form (set it here, or send the URL as typed).
  const showNoBaseForm = isUnset && !disabled
  const label = isUnset ? 'No base URL' : host
  const accessibleName = disabled
    ? `Base URL off${isUnset ? '' : `: ${host}`} — not used for this request`
    : isUnset
      ? 'No base URL set'
      : `Base URL: ${resolvedBaseUrl}`

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={accessibleName}
        title={disabled ? 'Base URL is off for this request' : isUnset ? 'No base URL set' : resolvedBaseUrl}
        className={cn(
          'shrink min-w-12 max-w-60 inline-flex items-center gap-1 px-1.5 h-9 rounded-lg text-[11px] font-mono border transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
          disabled
            ? 'border-dashed border-muted-foreground/30 bg-transparent text-muted-foreground hover:text-foreground'
            : warn
              ? 'border-amber-600/40 bg-amber-600/10 text-amber-800 hover:bg-amber-600/20 dark:border-amber-400/40 dark:bg-amber-400/10 dark:text-amber-400 dark:hover:bg-amber-400/20'
              : 'border-border bg-muted/40 text-muted-foreground hover:bg-muted/60',
        )}
      >
        {disabled
          ? <Link2Off size={11} className="shrink-0" aria-hidden="true" />
          : warn
            ? <AlertTriangle size={11} className="shrink-0" aria-hidden="true" />
            : <Link2 size={11} className="shrink-0" aria-hidden="true" />}
        <span className={cn('truncate', disabled && 'line-through')}>{label}</span>
      </PopoverTrigger>
      <PopoverContent className="w-80 p-2" align="start">
        <div className="flex flex-col gap-1.5 text-[11px]">
          {!isUnset && (
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-foreground font-mono break-all flex-1">
                {resolvedBaseUrl}
              </span>
              <button
                type="button"
                className="shrink-0 w-6 h-6 flex items-center justify-center rounded-sm text-muted-foreground hover:text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onClick={(e) => void handleCopy(e.currentTarget)}
                aria-label="Copy base URL"
                title="Copy base URL"
              >
                {copied ? <Check size={11} className="text-emerald-500" /> : <Copy size={11} />}
              </button>
            </div>
          )}
          {isUnresolved && !disabled && (
            <span className="text-amber-800 dark:text-amber-400">
              Has a variable with no value — Send stops until it has one.
            </span>
          )}
          {!showNoBaseForm && (
            <span className="text-muted-foreground">
              {copy.tooltip}
            </span>
          )}
          {/* Session overrides have no dedicated settings screen to route an Edit
              action to (they're ephemeral, edited only via a `{{baseUrl}}` chip's own
              inline hover input wherever it's typed) — say so instead of silently
              showing no action at all, the way every other source gets one. */}
          {effectiveSource === 'session' && (
            <span className="text-muted-foreground">
              Edit it via the <code className="font-mono">{'{{baseUrl}}'}</code> chip wherever you set the override.
            </span>
          )}
          {showNoBaseForm && (
            <NoBaseUrlForm
              projectId={projectId}
              canEdit={canEdit}
              onSendAsTyped={onToggle ? () => { setOpen(false); onToggle() } : undefined}
              onSaved={() => setOpen(false)}
            />
          )}
          {handleEdit && !showNoBaseForm && (
            <button
              type="button"
              className="self-start flex items-center gap-1 h-6 rounded-sm text-muted-foreground hover:text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => { setOpen(false); handleEdit() }}
              aria-label="Edit Base URL"
            >
              <Pencil size={10} aria-hidden="true" />
              {copy.cta}
            </button>
          )}
          {onToggle && !showNoBaseForm && (
            <div className="flex flex-col gap-1 border-t border-border pt-1.5">
              <span className="text-muted-foreground">
                {disabled
                  ? 'Off for this request — the URL is sent exactly as typed, and no auth is sent either.'
                  : 'Turning it off sends the URL exactly as typed, with no auth, for this request only.'}
              </span>
              <button
                type="button"
                className="self-start inline-flex items-center gap-1 h-6 px-2 rounded-md border border-border text-foreground hover:bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onClick={onToggle}
              >
                {disabled ? <Link2 size={11} aria-hidden="true" /> : <Link2Off size={11} aria-hidden="true" />}
                {disabled ? 'Turn base URL back on' : 'Turn off for this request'}
              </button>
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}


// ── Variable names in the typed URL ──────────────────────────────────────────

/** The `{{names}}` in `url`, in order, trimmed the way the unresolved-variables hook trims them. */
function variableNames(url: string): string[] {
  return Array.from(url.matchAll(/\{\{([^}]+)}}/g), (match) => match[1].trim())
}

/** What is in `now` beyond `before`, counting repeats (a second `{{a}}` is a new one). */
function appeared(now: string[], before: string[]): string[] {
  const left = [...before]
  return now.filter((name) => {
    const at = left.indexOf(name)
    if (at === -1) return true
    left.splice(at, 1)
    return false
  })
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
  /** `anchor` is the button the copy came from, so the copy effect plays on it. */
  onCopyCurl?: (anchor?: Element | null) => void
  curlCopied?: boolean
  onToggleCurlPreview?: () => void
  curlPreviewOpen?: boolean
  onEditCurl?: () => void
  /** A cURL command pasted into an empty or fully selected address fills the request through
   *  the panel's Apply path, with its query string kept in the URL. */
  onPasteCurl?: (parsed: ParsedCurl) => void
  /** Copies the resolved request as a fetch call (`'fetch'`) or a Python requests script (`'python'`). */
  onCopySnippet?: (format: 'fetch' | 'python', anchor?: Element | null) => void
  onOpenBaseUrlSettings?: () => void
  onOpenBaseUrlVariable?: () => void
  baseUrlSource?: BaseUrlSource
  /** True when this tab's Base URL toggle is off — see `RequestPanel.tsx`. Renders the
   * chip's "off" state and keeps it visible (even over an absolute-looking URL) so it can
   * be turned back on; suppresses the base-path dedupe and resolved-URL preview below,
   * since neither applies while the URL is sent exactly as typed. */
  baseUrlDisabled?: boolean
  onToggleBaseUrl?: () => void
  /** Id of a caption describing the URL field (e.g. the "Not saved: managed by sync" hint). */
  inputDescribedBy?: string
  /** A History tab's Send goes to the address exactly as typed: no Base URL chip, toggle or "→ base + path" preview. */
  hideBaseUrl?: boolean
  /** The member may edit the project, so the "No base URL" popover can save one. */
  canEditBaseUrl?: boolean
  /** The `▾` beside Send: send to a second environment as well (endpoint tabs). */
  alsoSendTo?: { targets: CompareTarget[]; onSend: (target: CompareTarget) => void }
}

export function URLBar({ alsoSendTo, tabId, projectId, onSend, isLoading, onCancel, resolvedBaseUrl = '', baseUrlSource = 'none', baseUrlDisabled = false, onToggleBaseUrl, inputClassName, onCopyCurl, curlCopied, onToggleCurlPreview, curlPreviewOpen, onEditCurl, onPasteCurl, onCopySnippet, onOpenBaseUrlSettings, onOpenBaseUrlVariable, inputDescribedBy, hideBaseUrl = false, canEditBaseUrl = false }: URLBarProps) {
  const url = useUIStore((s) => s.requestDrafts[tabId]?.url ?? '')
  const setDraftUrl = useUIStore((s) => s.setDraftUrl)
  const setCurlImportDialogOpen = useUIStore((s) => s.setCurlImportDialogOpen)
  const urlBarFocusTrigger = useUIStore((s) => s.urlBarFocusTrigger)
  const pendingUrlBarFocusTabId = useUIStore((s) => s.pendingUrlBarFocusTabId)
  const setPendingUrlBarFocusTabId = useUIStore((s) => s.setPendingUrlBarFocusTabId)
  const suggestions = useAllVariableSuggestions(projectId)
  const varInputRef = useRef<HTMLInputElement>(null)
  const wrapperRef = useRef<HTMLDivElement>(null)
  const curlMenuRef = useRef<HTMLButtonElement>(null)
  const fieldRef = useRef<HTMLDivElement>(null)
  // The counter value this bar saw when it mounted — a bar that appears after Ctrl+L was
  // pressed (a new tab, a note) must not grab focus on its own.
  const seenFocusTrigger = useRef(urlBarFocusTrigger)
  const [focused, setFocused] = useState(false)
  const [previewRect, setPreviewRect] = useState<DOMRect | null>(null)
  const [scrollLeft, setScrollLeft] = useState(0)

  // Anime effects: a `{{variable}}` the user just typed in turns up resolved (`var-resolve`) or without a
  // value (`var-missing`). Only a typed change counts for a new name, so opening a tab or restoring a
  // draft never fires; and only a name that was not in the URL (or not unresolved) a moment ago does,
  // so typing inside a name that stays unresolved, or any later keystroke, stays quiet.
  const unresolved = useUnresolvedVariablesForActiveRequest()
  // `unresolved` only covers the active endpoint, example or scratchpad tab (not a History tab), and is only right once
  // the variable queries behind it have loaded: an environment not seen yet has no values until they arrive.
  const variableTab = useUIStore((s) => (s.activeTabId === tabId ? s.openTabs.find((t) => t.id === tabId) : undefined))
  const variablesCovered = variableTab?.type === 'endpoint' || variableTab?.type === 'example' || variableTab?.type === 'scratchpad'
  const variablesLoading = useVariableScopesLoading(variableTab && variableTab.type !== 'scratchpad' ? variableTab.projectId : null)
  const typedRef = useRef(false)
  const seenRef = useRef<{ tabId: string; url: string; names: string[]; missing: Set<string> } | null>(null)
  useEffect(() => {
    const names = variableNames(url)
    const missing = new Set(names.filter((name) => unresolved.includes(name)))
    const before = seenRef.current
    const typed = typedRef.current
    typedRef.current = false
    seenRef.current = { tabId, url, names, missing }
    // Nothing fires while the values load or where the check does not cover the tab; the baseline still moves on,
    // so what settles afterwards is not "new".
    if (!variablesCovered || variablesLoading) return
    if (!before || before.tabId !== tabId || levelRank(useUIStore.getState().animeLevel) < levelRank('bold')) return
    let newMissing: string[]
    let newResolved: string[] = []
    if (before.url !== url) {
      // A change the user did not type (an import, a restored draft) is not theirs to celebrate; deleting or editing in place adds no name.
      if (!typed || names.length <= before.names.length) return
      const fresh = appeared(names, before.names)
      newMissing = fresh.filter((name) => missing.has(name))
      newResolved = fresh.filter((name) => !missing.has(name))
    } else {
      // The URL is the same: an environment switch or a variable edit took a value away.
      newMissing = Array.from(missing).filter((name) => !before.missing.has(name))
    }
    const kind = newMissing.length > 0 ? 'var-missing' : newResolved.length > 0 ? 'var-resolve' : null
    const input = varInputRef.current
    const field = fieldRef.current
    if (!kind || !input || !field) return
    void playEffect(document.activeElement === input ? caretPoint(input) : field, kind, { shake: kind === 'var-missing' ? field : null })
  }, [url, unresolved, tabId, variablesCovered, variablesLoading])

  // Ctrl/Cmd+L (global handler in WorkspacePage) bumps this token — focus straight to the URL bar.
  // Only a bump seen while the bar is mounted focuses it; the counter value at mount is ignored.
  useEffect(() => {
    if (seenFocusTrigger.current === urlBarFocusTrigger) return
    seenFocusTrigger.current = urlBarFocusTrigger
    varInputRef.current?.focus()
  }, [urlBarFocusTrigger])

  // One-shot focus for Search everywhere: when the palette opens/activates a tab,
  // it sets pendingUrlBarFocusTabId to that tab's id. The matching URLBar focuses
  // and clears the pending id. This prevents focus from jumping into the URL bar
  // on every subsequent tab open (which happened when the shared trigger was used).
  useEffect(() => {
    if (pendingUrlBarFocusTabId !== tabId) return
    varInputRef.current?.focus()
    setPendingUrlBarFocusTabId(null)
  }, [pendingUrlBarFocusTabId, tabId, setPendingUrlBarFocusTabId])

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
  const wouldApplyBase = !hideBaseUrl && !baseUrlDisabled && !url.match(/^https?:\/\//)
  // The chip itself stays visible while toggled off (regardless of the URL's own shape)
  // so its "off" state is always reachable to turn back on.
  const showPrefix = !hideBaseUrl && (wouldApplyBase || baseUrlDisabled)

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

  // A full address typed into a project with no Base URL: offer its origin as the project's Base URL.
  const typedOrigin = (() => {
    if (hideBaseUrl || !canEditBaseUrl || !projectId || resolvedBaseUrl.trim() || hasUnresolvedVariable(url)) return null
    if (!/^https?:\/\//i.test(url.trim())) return null
    try {
      return new URL(url.trim()).origin
    } catch {
      return null
    }
  })()
  const updateProject = useUpdateProject()

  function handleSend() {
    if (tryTriggerEasterEgg(url)) return
    onSend()
  }

  function handleUrlKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter') return
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
    // Safari fires keyDown with keyCode 229 during composition; ignore that Enter.
    if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return
    // Ignore repeated Enter from holding the key down.
    if (e.repeat) return
    if (isLoading) return
    e.preventDefault()
    handleSend()
  }

  function handlePaste(e: React.ClipboardEvent<HTMLDivElement>) {
    const input = varInputRef.current
    if (!onPasteCurl || !input || e.target !== input) return
    const text = e.clipboardData.getData('text')
    if (!/^curl\s/.test(text.trim())) return
    // Only an empty address or one that is fully selected gives way to the command.
    if (input.selectionStart !== 0 || input.selectionEnd !== input.value.length) return
    try {
      const parsed = parseCurl(text)
      if (!parsed.url) return
      onPasteCurl({ ...parsed, url: parsed.rawUrl })
      e.preventDefault()
      toast.success('Filled from cURL')
    } catch {
      // Not a command we can apply: let the native paste go ahead.
    }
  }

  return (
    <div ref={wrapperRef} className="flex items-center gap-2 flex-1 min-w-0">
      {/*
       * Outer wrapper is the positioning root for the chip overlay.
       * VariableInput always in DOM so getByRole('combobox') works in tests.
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
          projectId={projectId}
          canEdit={canEditBaseUrl}
        />
      )}
      {/* The URL field keeps a floor; when the row is tight the Base URL chip gives way first and
          truncates its host (the full value stays in the chip's title and popover). */}
      <div ref={fieldRef} className="relative flex-1 min-w-20" onPaste={handlePaste}>
        <VariableInput
          ref={varInputRef}
          value={url}
          onChange={(v) => {
            typedRef.current = true
            setDraftUrl(tabId, v)
          }}
          suggestions={suggestions}
          placeholder="https://api.example.com/path"
          aria-label="Request URL"
          aria-describedby={inputDescribedBy}
          className={cn(chipModeActive ? 'text-transparent caret-foreground' : undefined, inputClassName)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyDown={handleUrlKeyDown}
          enterEffect={!isLoading}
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
                return <VariableChipSpan key={i} varKey={part.key} suggestions={suggestions} baseUrlHint />
              })}
            </span>
          </div>
        )}
      </div>

      {previewRect &&
        createPortal(
          <div
            style={{ position: 'fixed', left: previewRect.left, top: previewRect.bottom + 4, maxWidth: 640 }}
            className="pointer-events-none z-40 text-[10px] font-mono text-muted-foreground bg-popover border border-border rounded px-2 py-1 truncate"
            aria-hidden
          >
            → {combineBaseAndPath(resolvedBaseUrl, url)}
          </div>,
          document.body,
        )}

      {typedOrigin && projectId && (
        <button
          type="button"
          className="shrink-0 max-w-56 truncate h-7 px-2 text-[11px] text-muted-foreground hover:text-foreground border border-dashed border-border/60 hover:border-border rounded transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
          disabled={updateProject.isPending}
          onClick={() => updateProject.mutate({ id: projectId, payload: { base_url: typedOrigin } })}
          title={`Save ${typedOrigin} as this project's Base URL, so a path like /users works`}
        >
          Use {typedOrigin} for this project
        </button>
      )}
      {onCopyCurl && (onEditCurl || onToggleCurlPreview) ? (
        <DropdownMenu>
          <DropdownMenuTrigger
            ref={curlMenuRef}
            className="shrink-0 h-7 w-7 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
            aria-label="cURL actions menu"
          >
            {curlCopied
              ? <Check className="h-3.5 w-3.5 text-emerald-500" />
              : <Terminal className="h-3.5 w-3.5" />
            }
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-[160px]">
            <DropdownMenuItem onClick={() => onCopyCurl(curlMenuRef.current)} className="text-xs gap-2">
              <Copy size={11} />
              Copy as cURL
            </DropdownMenuItem>
            {onCopySnippet && (
              <>
                <DropdownMenuItem onClick={() => onCopySnippet('fetch', curlMenuRef.current)} className="text-xs gap-2">
                  <Copy size={11} />
                  Copy as fetch
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => onCopySnippet('python', curlMenuRef.current)} className="text-xs gap-2">
                  <Copy size={11} />
                  Copy as Python
                </DropdownMenuItem>
              </>
            )}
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
            {/* Replaces the bare `>_` button and keeps its rule: offered only while the address is empty. It opens the global cURL import dialog. */}
            {!url && (
              <DropdownMenuItem onClick={() => setCurlImportDialogOpen(true)} className="text-xs gap-2">
                <ClipboardPaste size={11} />
                Import from cURL
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : onCopyCurl ? (
        <button
          type="button"
          className="shrink-0 h-7 w-7 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
          onClick={(e) => onCopyCurl(e.currentTarget)}
          aria-label="Copy as cURL"
          title="Copy as cURL"
        >
          {curlCopied
            ? <Check className="h-3.5 w-3.5 text-emerald-500" />
            : <Terminal className="h-3.5 w-3.5" />
          }
        </button>
      ) : null}
      <div className="flex items-center gap-px shrink-0">
        <SendButton onSend={handleSend} isLoading={isLoading} onCancel={onCancel} tabId={tabId} />
        {alsoSendTo && alsoSendTo.targets.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger
              className="h-7 w-6 flex items-center justify-center rounded-md bg-primary text-primary-foreground hover:bg-primary/90 outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              aria-label="Send options"
              title="Send options"
              disabled={isLoading}
            >
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-[180px]">
              {alsoSendTo.targets.map((target) => (
                <DropdownMenuItem key={target.id} onClick={() => alsoSendTo.onSend(target)} className="text-xs">
                  Also send to: {target.name}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </div>
  )
}
