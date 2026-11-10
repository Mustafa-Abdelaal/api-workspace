import { useEffect, useRef } from 'react'
import { AlertTriangle, History, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { RequestChangeList } from './RequestChangeList'
import type { RequestChangeLine } from '@/lib/requestChanges'

interface HistoryLoadNoteProps {
  lines: RequestChangeLine[]
  /** The path warnings that used to be toasts — "sent to a different path" and the path
   *  variable warning. Rendered as amber lines inside the note instead. */
  pathWarnings: string[]
  /** Whether the tab already has a recorded response (the one shown below the panel). */
  hasResponse: boolean
  /** The status of that recorded response, used for the 401 hint. */
  lastStatus: number | null
  /** Whether the tab's effective auth is the current login (`inherit`) — only then does the
   *  401 hint point at logging in again. */
  authIsLogin?: boolean
  /** Whether the top-bar login menu is shown (the project has more than one login). With one login
   *  the 401 hint points at the Auth tab instead, which is where its Log in again lives. */
  loginSwitcherShown?: boolean
  /** True for a note that was just created by a load: it takes focus once, then calls `onFocused`. */
  autoFocus?: boolean
  onFocused?: () => void
  onDismiss: () => void
}

/**
 * The History "Load into Run" note, shown at the top of the Run view. Tells the owner
 * what changed, what it kept and why (hidden values named, never shown), or that nothing
 * changed — so a load never looks like a silent no-op again (UX-history-load-into-run-noop).
 */
export function HistoryLoadNote({ lines, pathWarnings, hasResponse, lastStatus, authIsLogin = true, loginSwitcherShown = true, autoFocus = false, onFocused, onDismiss }: HistoryLoadNoteProps) {
  const root = useRef<HTMLDivElement>(null)
  // Focus the note once, when a load creates it, so screen-reader users land on the summary —
  // not each time it re-mounts (switching tabs or views while it is up).
  useEffect(() => {
    if (!autoFocus) return
    root.current?.focus()
    onFocused?.()
  }, [autoFocus, onFocused])

  // The Dismiss button disappears with the note, so hand focus to the URL field instead of <body>.
  const dismiss = () => {
    const urlField = root.current?.parentElement?.querySelector<HTMLElement>('[aria-label="Request URL"]')
    onDismiss()
    urlField?.focus()
  }

  const changeLines = lines.filter((line) => line.kind !== 'kept')
  const keptLines = lines.filter((line) => line.kind === 'kept')

  let summary: string
  if (changeLines.length > 0) {
    summary = `Loaded from History: ${changeLines.length} ${changeLines.length === 1 ? 'change' : 'changes'}.`
  } else if (keptLines.length > 0) {
    summary = 'Loaded from History: no changes, but some hidden values were kept.'
  } else {
    summary = 'Loaded from History. It matches your tab exactly, so nothing changed.'
  }

  return (
    <div
      ref={root}
      tabIndex={-1}
      role="status"
      aria-live="polite"
      className="flex flex-col gap-2 rounded-sm border border-primary/50 bg-primary/10 px-3 py-2 mx-3 mb-2 dark:border-primary/40 dark:bg-primary/20"
    >
      <div className="flex items-start gap-2">
        <History size={14} className="mt-0.5 shrink-0 text-primary" />
        <p className="flex-1 text-xs font-medium text-foreground leading-relaxed">{summary}</p>
        <Button type="button" variant="ghost" size="icon-xs" onClick={dismiss} aria-label="Dismiss the History load note">
          <X size={12} />
        </Button>
      </div>
      {(changeLines.length > 0 || keptLines.length > 0) && (
        // A load that changes many rows scrolls here instead of squeezing the request panel.
        <div role="region" aria-label="History load details" tabIndex={0} className="flex max-h-40 flex-col gap-2 overflow-y-auto">
          {changeLines.length > 0 && <RequestChangeList lines={changeLines} label="What changed" />}
          {keptLines.length > 0 && (
            <RequestChangeList lines={keptLines} label="Kept from your tab" />
          )}
        </div>
      )}
      {pathWarnings.map((warning, i) => (
        <p key={i} className="flex items-start gap-2 text-xs text-amber-800 dark:text-amber-400 leading-relaxed">
          <AlertTriangle size={12} className="mt-0.5 shrink-0 text-amber-800 dark:text-amber-400" aria-hidden={true} />
          {warning}
        </p>
      ))}
      {hasResponse && (
        <div className="flex flex-col gap-1">
          <p className="text-xs text-muted-foreground">
            The response below is from your last Send. Nothing is sent until you press Send.
          </p>
          {lastStatus === 401 && (
            <p className="text-xs text-muted-foreground">
              {authIsLogin
                ? loginSwitcherShown
                  ? 'Your last Send got 401 Unauthorized: if your login has expired, choose Log in again in the login menu at the top.'
                  : "Your last Send got 401 Unauthorized: if your login has expired, open the Auth tab and choose Log in again from your login's name, or check its credentials in Project Settings → Auth."
                : 'Your last Send got 401 Unauthorized: check the credentials in the Auth tab.'}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
