import { useEffect, useState } from 'react'
import { AlertTriangle, CheckCircle2, KeyRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { RefreshAuthTokenResult } from '@/hooks/useRefreshAuthToken'

interface LoginTokenRejectedNoticeProps {
  /** Logs in with Login Token Automation; resolves with whether a new token landed, and why not. */
  onRefresh: () => Promise<RefreshAuthTokenResult>
  isRefreshing: boolean
}

const REJECTED = 'The token was rejected. Refresh it with Login Token Automation, then run again.'
const REFRESHED = 'Token refreshed. Run again to use it.'

/** Shown under a step whose every thread got a 401 while it sent Login Token Automation's token
 * (UX-workflow-login-automation-ignored). Refreshing never re-runs anything: threads aren't
 * retried, since a retry would change a race's timing; the user runs again. */
export function LoginTokenRejectedNotice({ onRefresh, isRefreshing }: LoginTokenRejectedNoticeProps) {
  // Only this notice's own refresh result is shown, never an error left from an earlier pre-flight.
  const [result, setResult] = useState<RefreshAuthTokenResult | null>(null)
  // The live region mounts empty and is filled after mount, so screen readers announce it (A11Y-07).
  const [announceReady, setAnnounceReady] = useState(false)
  useEffect(() => {
    const id = setTimeout(() => setAnnounceReady(true), 0)
    return () => clearTimeout(id)
  }, [])

  async function refresh() {
    setResult(null)
    setResult(await onRefresh())
  }

  const outcome = isRefreshing || !result ? null : result.ok ? REFRESHED : `Couldn't refresh the token: ${result.error}`

  return (
    <div className="flex flex-col gap-1 rounded-sm border border-amber-500/40 bg-amber-500/10 px-2 py-1.5 max-w-3xl">
      <span className="sr-only" role="status">
        {announceReady ? outcome ?? REJECTED : ''}
      </span>
      <div className="flex flex-wrap items-center gap-2">
        <p className="flex items-start gap-1.5 text-xs text-amber-800 dark:text-amber-400">
          <AlertTriangle size={12} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{REJECTED}</span>
        </p>
        <Button variant="outline" size="xs" onClick={() => void refresh()} disabled={isRefreshing}>
          <KeyRound aria-hidden="true" />
          {isRefreshing ? 'Refreshing…' : 'Refresh token'}
        </Button>
      </div>
      {outcome && result?.ok && (
        <p className="flex items-center gap-1.5 text-xs text-green-700 dark:text-green-400">
          <CheckCircle2 size={12} className="shrink-0" aria-hidden="true" />
          {outcome}
        </p>
      )}
      {outcome && result && !result.ok && <p className="text-xs text-red-700 dark:text-red-400">{outcome}</p>}
    </div>
  )
}
