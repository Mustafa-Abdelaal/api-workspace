import { useId, useState, useRef } from 'react'
import { ChevronRight, ChevronDown, Copy, Lock, MoreHorizontal, PencilLine, Trash2 } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { ProductionTag } from '@/components/ProductionTag'
import { ApiError } from '@/lib/api'
import { isProductionLikeEnvironment } from '@/lib/environmentName'
import { formatExactTime, formatRelativeTime } from '@/lib/formatTime'
import type { Environment } from '@/types/variable'

/** "expires in 23 hours" for a local environment; "expires soon" in its last minute and once it is
 *  past due but the hourly purge hasn't run yet (ADR 037 §4). */
function formatExpiry(expiresAt: string, now: number = Date.now()): string {
  const left = new Date(expiresAt).getTime() - now
  if (left <= 60 * 1000) return 'expires soon'
  const hour = 60 * 60 * 1000
  // Whole hours, capped at 23: at 24 hours `formatRelativeTime` would say "tomorrow".
  if (left >= hour) {
    const hours = Math.min(23, Math.floor(left / hour))
    return `expires in ${hours} ${hours === 1 ? 'hour' : 'hours'}`
  }
  return `expires ${formatRelativeTime(expiresAt, now)}`
}

/** The message to show under the rename field for a refused name: the first `name` error, else the
 *  first message of any other field, else the payload's own message. Covers every 422 a rename returns. */
function renameErrorMessage(err: ApiError): string {
  const errors = err.payload.errors
  const nameMessage = errors?.name?.[0]
  if (nameMessage) return nameMessage
  const otherMessage = errors ? Object.values(errors)[0]?.[0] : undefined
  if (otherMessage) return otherMessage
  return err.payload.message
}

interface EnvironmentRowProps {
  env: Environment
  isExpanded: boolean
  isActive: boolean
  canEdit: boolean
  onToggle: () => void
  onActivate: () => void
  onRename: (name: string) => Promise<unknown>
  onDuplicate: () => void
  onDelete: () => void
}

/** One environment in the Project tab. A click on the row opens it; the name is renamed by
 *  double-click, F2 or the "…" menu (which also holds Duplicate and Delete). */
export function EnvironmentRow({ env, isExpanded, isActive, canEdit, onToggle, onActivate, onRename, onDuplicate, onDelete }: EnvironmentRowProps) {
  const [renaming, setRenaming] = useState(false)
  // The server's message for a refused name (a 422), shown under the field while the editor stays open.
  const [renameError, setRenameError] = useState<string | null>(null)
  const renameErrorId = useId()
  // Set once the editor has been committed or cancelled, so the blur that follows its unmounting
  // doesn't commit a second time (or commit what Escape cancelled).
  const closedRef = useRef(false)
  const renameFromMenuRef = useRef(false)
  // The text that last failed, so Enter or blur on the unchanged text sends nothing again while the
  // error shows; and a guard so a rename in flight can't be sent twice (Enter then the blur it causes).
  const failedTextRef = useRef<string | null>(null)
  const inFlightRef = useRef(false)
  // Rename needs edit rights, so the "…" menu trigger exists whenever a rename can start; it is the
  // always-visible control focus returns to when the name field closes.
  const menuTriggerRef = useRef<HTMLButtonElement>(null)
  // A private local environment is always named `local` (ADR 037 §3): no rename.
  const canRename = canEdit && !env.is_local

  function startRename() {
    if (!canRename) return
    closedRef.current = false
    failedTextRef.current = null
    setRenameError(null)
    setRenaming(true)
  }

  // `returnFocus` is true for Enter and Escape: the field unmounts and focus would otherwise fall to
  // <body>. A blur (the user clicked or tabbed elsewhere) leaves focus where they put it.
  function closeRename(returnFocus = false) {
    if (closedRef.current) return
    closedRef.current = true
    setRenaming(false)
    setRenameError(null)
    failedTextRef.current = null
    if (returnFocus) requestAnimationFrame(() => menuTriggerRef.current?.focus())
  }

  // Commit the typed name. Empty or unchanged closes as before; a 422 keeps the editor open with the
  // server's message; any other failure closes it (the hook toasts those).
  async function commitRename(value: string, returnFocus = false) {
    if (closedRef.current) return
    const name = value.trim()
    if (!name || name === env.name) {
      closeRename(returnFocus)
      return
    }
    if (inFlightRef.current) return
    if (renameError && name === failedTextRef.current) return
    inFlightRef.current = true
    try {
      await onRename(name)
      closeRename(returnFocus)
    } catch (err) {
      // A 422 (or any failure) that lands after the editor was closed must not set state on a closed
      // row: the message lives in the `renaming` branch, but the row's error padding would still switch on.
      if (closedRef.current) return
      if (err instanceof ApiError && err.status === 422) {
        failedTextRef.current = name
        setRenameError(renameErrorMessage(err))
        // The field never unmounts, so focus stays in it.
      } else {
        closeRename(returnFocus)
      }
    } finally {
      inFlightRef.current = false
    }
  }

  return (
    <div
      // Not role="button": this row hosts several real interactive descendants (select circle,
      // rename Input, expand toggle, actions menu) — a button role here would nest them inside
      // another interactive element, an invalid ARIA/HTML content model (WCAG 4.1.2). The onClick
      // below is a mouse-only convenience; the chevron button is the keyboard-operable control.
      className={`flex items-center gap-1 px-2 cursor-pointer ${renameError ? 'min-h-8 py-1' : 'h-8'} ${isExpanded ? 'bg-muted/30' : 'hover:bg-muted/20'}`}
      onClick={(e) => {
        // Menu popups are portaled out of the row but still bubble their React events here.
        if (!e.currentTarget.contains(e.target as Node)) return
        if ((e.target as HTMLElement).closest('input, button')) return
        onToggle()
      }}
      onKeyDown={(e) => {
        if (e.key === 'F2' && !renaming) {
          e.preventDefault()
          startRename()
        }
      }}
    >
      <button
        className="group w-6 h-6 shrink-0 flex items-center justify-center rounded-full"
        onClick={(e) => { e.stopPropagation(); onActivate() }}
        aria-label={isActive ? `Deactivate ${env.name}` : `Activate ${env.name}`}
        title={isActive ? `${env.name} is the active environment. Click to deactivate it.` : `Make ${env.name} the active environment`}
      >
        <span
          aria-hidden="true"
          className={`w-3 h-3 rounded-full border transition-colors ${isActive ? 'bg-green-500 border-green-500' : 'border-muted-foreground group-hover:border-green-500'}`}
        />
      </button>
      {renaming ? (
        <div className="flex-1 min-w-0">
          <Input
            autoFocus
            className="h-7 font-mono text-xs px-1"
            defaultValue={env.name}
            onBlur={(e) => void commitRename(e.target.value)}
            onChange={() => setRenameError(null)}
            onKeyDown={(e) => {
              e.stopPropagation()
              if (e.key === 'Enter') void commitRename((e.target as HTMLInputElement).value, true)
              if (e.key === 'Escape') closeRename(true)
            }}
            aria-label="Environment name"
            aria-invalid={renameError ? true : undefined}
            aria-describedby={renameError ? renameErrorId : undefined}
          />
          {renameError && (
            <p role="alert" id={renameErrorId} className="text-[11px] leading-tight px-1 text-red-700 dark:text-red-400">
              {renameError}
            </p>
          )}
        </div>
      ) : (
        <span
          className="flex-1 min-w-0 h-7 flex items-center gap-1 font-mono text-xs px-1"
          title={env.is_local ? 'Your private local environment: only you see it, and its name is fixed' : env.name}
          onDoubleClick={startRename}
        >
          <span className="truncate">{env.name}</span>
          {env.is_local && (
            <>
              <Lock size={10} className="shrink-0 text-muted-foreground" aria-hidden="true" />
              <span className="sr-only"> (private)</span>
              {/* Deleted 24 hours after its last push (ADR 037 §4); the next push restarts the clock. */}
              {env.expires_at && (
                <span
                  className="shrink-0 font-sans text-[10px] text-muted-foreground"
                  title={`Deleted ${formatExactTime(env.expires_at)}, 24 hours after your last push. Pushing again restarts the 24 hours.`}
                >
                  · {formatExpiry(env.expires_at)}
                </span>
              )}
            </>
          )}
          {isProductionLikeEnvironment(env.name) && <ProductionTag />}
          {isActive && <span className="shrink-0 font-sans text-[10px] text-green-700 dark:text-green-400">active</span>}
        </span>
      )}
      <button
        className="shrink-0 w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground"
        onClick={(e) => { e.stopPropagation(); onToggle() }}
        aria-label={isExpanded ? 'Collapse' : 'Expand'}
        aria-expanded={isExpanded}
      >
        {isExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
      </button>
      {canEdit && (
        <DropdownMenu>
          <DropdownMenuTrigger
            ref={menuTriggerRef}
            className="shrink-0 w-6 h-6 flex items-center justify-center rounded-sm text-muted-foreground hover:text-foreground"
            aria-label={`Actions for ${env.name}`}
            title={env.is_local ? 'Delete' : 'Rename, duplicate or delete'}
            onClick={(e) => e.stopPropagation()}
          >
            <MoreHorizontal size={13} />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            // After "Rename", focus belongs to the name field the menu just opened, not back on the trigger.
            finalFocus={() => {
              const toNameField = renameFromMenuRef.current
              renameFromMenuRef.current = false
              return !toNameField
            }}
          >
            {canRename && (
              <DropdownMenuItem onClick={() => { renameFromMenuRef.current = true; startRename() }}>
                <PencilLine size={12} />
                Rename
              </DropdownMenuItem>
            )}
            {!env.is_local && (
              <DropdownMenuItem onClick={onDuplicate}>
                <Copy size={12} />
                Duplicate
              </DropdownMenuItem>
            )}
            <DropdownMenuItem className="text-destructive" onClick={onDelete}>
              <Trash2 size={12} />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  )
}
