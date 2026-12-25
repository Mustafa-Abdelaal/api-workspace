import { useRef, useState, useEffect, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { Eye, EyeOff, X } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { isSecretInSuggestions } from '@/lib/secretVariables'
import { dynamicVariableHint } from '@/lib/dynamicVariables'
import { useUIStore } from '@/lib/store'
import { useGoverningEnvironment } from '@/hooks/useGoverningEnvironment'
import {
  useDeleteVariableOverride,
  useUpsertVariableOverrideIn,
  useVariableOverrideList,
} from '@/features/variables/queries/usePersonalVariables'
import { useVariableOverrideProjectId } from './variableOverrideProject'
import { emptyValueWhere } from './emptyVariableSource'
import type { VariableSuggestion } from '@/hooks/useAllVariableSuggestions'

// Chip parsing lives in variableChipParsing.ts — react-refresh requires this
// file to export only components.

export const BASE_URL_VARIABLE_HINT = 'Postboy adds the project Base URL to paths that start with /. Remove {{baseUrl}}.'

interface VariableChipSpanProps {
  varKey: string
  suggestions: VariableSuggestion[]
  /** Takes the surrounding overlay's font size instead of `text-xs` — `VariableInput` sets
   *  it from the real input, so the chip stays as wide as the text it covers. */
  inheritFontSize?: boolean
  /** The chip sits in a request URL, where an unresolved `{{baseUrl}}` is better removed
   *  (a `/path` already gets the project Base URL). Other fields — the Project Settings
   *  Base URL itself — keep the plain "not defined" line. */
  baseUrlHint?: boolean
}

const fieldClass =
  'h-6 text-xs border border-input rounded-md px-1.5 font-mono bg-input/30 placeholder:text-muted-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring'

/**
 * A single `{{varKey}}` chip: green if resolvable, amber if defined but empty (sent as an
 * empty string, UX-variable-empty-resolves-green) or set by a workflow step nothing has sent yet
 * (UX-workflow-dryrun-chain), red if not. Hovering shows the
 * resolved value plus a field for the user's own value — a shortcut that saves the same
 * personal Variable Override the Variables panel's "Your overrides" list edits (VAR-01),
 * for the active environment by default or for every environment. Used by every
 * `{{var}}`-accepting field (endpoint, Workflow and Variables panel), so the override
 * affordance is the same everywhere.
 */
export function VariableChipSpan({ varKey, suggestions, inheritFontSize = false, baseUrlHint = false }: VariableChipSpanProps) {
  const sessionOverrides = useUIStore((s) => s.sessionOverrides)
  const activeEnvironmentId = useUIStore((s) => s.activeEnvironmentId)

  const chipRef = useRef<HTMLSpanElement>(null)
  const popoverRef = useRef<HTMLDivElement>(null)
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const [open, setOpen] = useState(false)
  // A secret (the Secret switch, else a credential-looking name) is masked until the user asks, like the Variables panel
  // (owner preference 10): hovering is how people find the override field, often mid-screen-share.
  const secretLike = !dynamicVariableHint(varKey) && isSecretInSuggestions(suggestions, varKey)
  const [revealed, setRevealed] = useState(false)
  const concealed = secretLike && !revealed

  // A built-in (`{{$guid}}`, …) is reserved: it gets a new value on every Send, so nothing the
  // user types could ever win and the chip offers no value field of its own.
  const builtinHint = dynamicVariableHint(varKey)
  const isBuiltin = builtinHint !== null
  const hasSessionValue = !isBuiltin && varKey in sessionOverrides
  const suggestion = suggestions.find((s) => s.key === varKey)
  // A name an earlier Workflow step extracts beats any override inside that workflow
  // (WF-06), so its chip shows the workflow's value and offers no override to type.
  const isWorkflowValue = suggestion?.scope === 'workflow'
  const resolvedLabel = isBuiltin
    ? builtinHint
    : isWorkflowValue
      ? suggestion.value
      : hasSessionValue ? sessionOverrides[varKey] : (suggestion?.value ?? null)
  const isResolved = isBuiltin || hasSessionValue || suggestion !== undefined
  // An earlier Workflow step's value only exists at run time, so it is never "empty" here.
  const isEmpty = isResolved && !isBuiltin && !isWorkflowValue && resolvedLabel === ''
  // An earlier step sets it but nothing has sent that step yet: amber until a Send or Run gives it a value.
  const pendingStep = isWorkflowValue ? suggestion.pendingStep : undefined
  const emptyScope = hasSessionValue ? 'session' : suggestion?.scope

  const show = useCallback(() => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current)
    if (chipRef.current) setRect(chipRef.current.getBoundingClientRect())
    setOpen(true)
  }, [])

  const scheduleHide = useCallback(() => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current)
    hideTimerRef.current = setTimeout(() => {
      // Stays open while the user is typing in it — moving the mouse away mid-edit
      // must not throw the typed value away.
      if (popoverRef.current?.contains(document.activeElement)) return
      setOpen(false)
      setRevealed(false)
    }, 150)
  }, [])

  const close = useCallback(() => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current)
    setOpen(false)
    setRevealed(false)
  }, [])

  const cancelHide = useCallback(() => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current)
  }, [])

  useEffect(() => () => { if (hideTimerRef.current) clearTimeout(hideTimerRef.current) }, [])

  const tooltip =
    open && rect
      ? createPortal(
          <div
            ref={popoverRef}
            style={{ position: 'fixed', left: rect.left, top: rect.bottom + 4, minWidth: 240 }}
            className="z-50 bg-popover border border-border rounded-md shadow-lg p-2 flex flex-col gap-1.5"
            onMouseEnter={cancelHide}
            onMouseLeave={scheduleHide}
          >
            <div className="flex items-center gap-1 min-w-0 text-[10px] text-muted-foreground font-mono">
              {resolvedLabel !== null && resolvedLabel !== ''
                ? <span className="truncate">
                    {`${varKey} = ${concealed ? maskValue(resolvedLabel) : resolvedLabel}`}
                  </span>
                : <span className={cn('italic', !(baseUrlHint && varKey === 'baseUrl') && 'truncate')}>
                    {pendingStep !== undefined
                      ? `Set by step ${pendingStep} — no value yet`
                      : isWorkflowValue
                      ? `${varKey} is set by an earlier step of this workflow`
                      : isEmpty
                        ? <EmptyValueLabel varKey={varKey} scope={emptyScope} />
                      : activeEnvironmentId
                        ? baseUrlHint && varKey === 'baseUrl'
                          ? BASE_URL_VARIABLE_HINT
                          : `${varKey} is not defined in the active environment`
                        : 'No environment selected'}
                  </span>
              }
              {secretLike && (!isWorkflowValue || !!resolvedLabel) && (
                <button
                  type="button"
                  className="ml-auto h-6 w-6 shrink-0 flex items-center justify-center rounded text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  // Keeps focus in the own-value field: a blur there saves it, and a half-typed
                  // value must not be saved just because the user checked what they typed.
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setRevealed((r) => !r)}
                  onFocus={cancelHide}
                  // Keyboard focus leaving the popover closes it like a mouse-out would, so a
                  // revealed value never stays on screen.
                  onBlur={(e) => { if (!popoverRef.current?.contains(e.relatedTarget as Node | null)) scheduleHide() }}
                  aria-label={revealed ? `Hide the value of ${varKey}` : `Show the value of ${varKey}`}
                  title={revealed ? 'Hide value' : 'Show value'}
                >
                  {revealed ? <EyeOff size={12} /> : <Eye size={12} />}
                </button>
              )}
            </div>
            {isBuiltin && <p className="text-[10px] text-muted-foreground">New on each Send</p>}
            {!isWorkflowValue && !isBuiltin && (
              <OverrideField
                varKey={varKey}
                concealed={concealed}
                onFocus={cancelHide}
                onDone={close}
                onLeave={scheduleHide}
              />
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
          isEmpty || pendingStep !== undefined
            ? 'text-amber-800 dark:text-amber-400 bg-amber-500/10 decoration-amber-500/50'
            : isResolved
              ? 'text-green-800 dark:text-green-400 bg-green-500/10 decoration-green-500/50'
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

/** Where an empty variable's blank value comes from, so the user knows what to fill in. */
function EmptyValueLabel({ varKey, scope }: { varKey: string; scope: VariableSuggestion['scope'] | undefined }) {
  const projectId = useVariableOverrideProjectId()
  const { environment } = useGoverningEnvironment(projectId)
  const where = emptyValueWhere(scope, environment?.name)
  return <>{where === null ? `${varKey}'s session value is empty` : `${varKey} has no value in ${where}`}</>
}

/** Bullets in place of a secret-like value — capped, like the Variables panel's mask. */
function maskValue(value: string): string {
  return '•'.repeat(Math.min(value.length, 24))
}

interface OverrideFieldProps {
  varKey: string
  /** The value is a credential the user hasn't revealed: type it into a password field. */
  concealed: boolean
  onFocus: () => void
  /** Saved or cancelled from the keyboard — close the popover. */
  onDone: () => void
  /** Focus left the popover — let it close like a mouse-out. */
  onLeave: () => void
}

/** The hover popover's own-value field. With a project it reads and writes the user's
 *  persisted override; without one (a Scratchpad with no project selected) there is no
 *  override to save, so it keeps the in-memory session value. */
function OverrideField(props: OverrideFieldProps) {
  const projectId = useVariableOverrideProjectId()
  return projectId ? <PersonalOverrideField {...props} projectId={projectId} /> : <SessionValueField {...props} />
}

function PersonalOverrideField({ varKey, projectId, concealed, onFocus, onDone, onLeave }: OverrideFieldProps & { projectId: string }) {
  const { environmentId, environment } = useGoverningEnvironment(projectId)
  const { data: overrides = [] } = useVariableOverrideList(projectId)
  const upsert = useUpsertVariableOverrideIn(projectId)
  const remove = useDeleteVariableOverride(projectId)
  const sessionOverrides = useUIStore((s) => s.sessionOverrides)
  const clearSessionOverride = useUIStore((s) => s.clearSessionOverride)

  // The active environment is the default target; "All environments" is the explicit choice.
  const [allEnvironments, setAllEnvironments] = useState(false)
  // `null` = untouched, so the field shows whatever is saved for the chosen target.
  const [draft, setDraft] = useState<string | null>(null)

  const targetEnvironmentId = allEnvironments || !environmentId ? null : environmentId
  const targetLabel = targetEnvironmentId ? (environment?.name ?? 'this environment') : 'all environments'
  const saved = overrides.find((o) => o.key === varKey && (o.environment_id ?? null) === targetEnvironmentId)
  const everywhere = overrides.find((o) => o.key === varKey && o.environment_id == null && !!o.value)
  const savedValue = saved?.value ?? ''
  const shown = draft ?? savedValue

  // The draft being saved right now — a second commit of it (a blur racing Enter's
  // close) would try to create the same override twice.
  const inFlightRef = useRef<string | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)

  // `mutateAsync`, not `mutate` callbacks: Enter closes the popover straight away, and a
  // `mutate` callback never runs once its component has unmounted.
  function commit() {
    if (draft === null || draft === inFlightRef.current) return
    if (draft === savedValue) { setDraft(null); return }
    if (draft === '' && !saved) { setDraft(null); return }
    const value = draft
    inFlightRef.current = value
    const request = saved && value === ''
      ? remove.mutateAsync(saved.id).then(() => `Removed your {{${varKey}}} for ${targetLabel}`)
      : upsert
          .mutateAsync({ key: varKey, value, environmentId: targetEnvironmentId })
          .then(() => `Saved your {{${varKey}}} for ${targetLabel} — only you use it`)
    request
      .then((message) => {
        setDraft(null)
        toast.success(message)
      })
      // Both hooks already toast their own errors; the typed value stays in the field.
      .catch(() => {})
      .finally(() => { inFlightRef.current = null })
  }

  function removeSaved() {
    if (!saved) return
    remove.mutate(saved.id, { onSuccess: () => setDraft(null) })
  }

  return (
    <div
      className="flex flex-col gap-1.5"
      ref={containerRef}
      onBlur={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
        // Checked once focus has settled: if the whole window lost focus (say, alt-tab to a
        // password manager), don't save a half-typed or cleared secret — focus comes back here.
        setTimeout(() => {
          if (!document.hasFocus() || containerRef.current?.contains(document.activeElement)) return
          commit()
          onLeave()
        }, 0)
      }}
    >
      {environmentId && (
        <div className="flex gap-1" role="group" aria-label={`Where your value for ${varKey} applies`}>
          {([false, true] as const).map((all) => (
            <button
              key={String(all)}
              type="button"
              // A switched target starts from its own saved value: a draft typed for the other
              // target (an emptied field, say) must not delete or overwrite this one on blur.
              onClick={() => { setAllEnvironments(all); setDraft(null) }}
              onFocus={onFocus}
              aria-pressed={allEnvironments === all}
              className={cn(
                'h-6 px-2 rounded text-[10px] font-medium border transition-colors truncate max-w-[140px]',
                allEnvironments === all
                  ? 'bg-muted border-border text-foreground'
                  : 'border-border/50 text-muted-foreground hover:text-foreground hover:border-border',
              )}
              title={all ? 'Use your value in every environment of this project' : `Use your value only while ${environment?.name ?? 'this environment'} is active`}
            >
              {all ? 'All environments' : (environment?.name ?? 'This environment')}
            </button>
          ))}
        </div>
      )}
      <input
        type={concealed ? 'password' : 'text'}
        // Chromium ignores "off" on a password field; "new-password" keeps saved logins out.
        autoComplete={concealed ? 'new-password' : 'off'}
        className={fieldClass}
        placeholder={
          targetEnvironmentId && everywhere ? 'Using your all-environments value' : `Your value for ${targetLabel}…`
        }
        value={shown}
        onChange={(e) => setDraft(e.target.value)}
        onFocus={onFocus}
        onMouseEnter={onFocus}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); commit(); onDone() }
          if (e.key === 'Escape') { e.preventDefault(); setDraft(null); onDone() }
        }}
        aria-label={`Your value for ${varKey} in ${targetLabel}`}
      />
      <div className="flex items-center gap-2">
        <span className="text-[10px] text-muted-foreground leading-tight">Saved as your override · only you</span>
        {saved && (
          <button
            type="button"
            className="ml-auto flex items-center gap-0.5 text-[10px] text-muted-foreground hover:text-destructive leading-none"
            onClick={removeSaved}
            onFocus={onFocus}
            aria-label={`Remove your value for ${varKey} in ${targetLabel}`}
          >
            <X size={8} />
            remove
          </button>
        )}
        {varKey in sessionOverrides && (
          <button
            type="button"
            className="ml-auto flex items-center gap-0.5 text-[10px] text-muted-foreground hover:text-destructive leading-none"
            onClick={() => clearSessionOverride(varKey)}
            onFocus={onFocus}
            aria-label={`Clear session override for ${varKey}`}
          >
            <X size={8} />
            clear session value
          </button>
        )}
      </div>
    </div>
  )
}

function SessionValueField({ varKey, concealed, onFocus, onLeave }: OverrideFieldProps) {
  const sessionOverrides = useUIStore((s) => s.sessionOverrides)
  const setSessionOverride = useUIStore((s) => s.setSessionOverride)
  const clearSessionOverride = useUIStore((s) => s.clearSessionOverride)
  const hasValue = varKey in sessionOverrides

  return (
    <>
      <input
        type={concealed ? 'password' : 'text'}
        // Chromium ignores "off" on a password field; "new-password" keeps saved logins out.
        autoComplete={concealed ? 'new-password' : 'off'}
        className={fieldClass}
        placeholder="Session override…"
        value={sessionOverrides[varKey] ?? ''}
        onChange={(e) => setSessionOverride(varKey, e.target.value)}
        onFocus={onFocus}
        onBlur={onLeave}
        onMouseEnter={onFocus}
        aria-label={`Session override for ${varKey}`}
      />
      {hasValue && (
        <button
          className="flex items-center gap-0.5 text-[10px] text-muted-foreground hover:text-destructive self-end leading-none"
          onClick={() => clearSessionOverride(varKey)}
          aria-label={`Clear session override for ${varKey}`}
        >
          <X size={8} />
          clear
        </button>
      )}
    </>
  )
}
