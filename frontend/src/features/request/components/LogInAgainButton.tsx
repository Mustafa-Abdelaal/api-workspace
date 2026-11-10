import { LogIn } from 'lucide-react'
import { useLoginSwitch } from '@/hooks/useLoginSwitch'
import { activeLoginOf } from '@/lib/authAreas'

/** Beside a 401 response from the tab's own Send with the current login: logs that login in again (its token
 *  may have expired), exactly as the login menu's own "Log in again" does; the user then presses Send. Nothing
 *  when the area has no login. */
export function LogInAgainButton({ projectId, areaId }: { projectId: string; areaId: string }) {
  const { areas, logInAgain, pendingLoginId } = useLoginSwitch(projectId)
  const area = areas.find((a) => a.id === areaId)
  const active = area ? activeLoginOf(area) : null
  if (!active) return null
  return (
    <button
      type="button"
      className="h-7 px-2 text-xs font-medium text-primary bg-primary/6 dark:bg-primary/10 hover:ring-1 hover:ring-inset hover:ring-primary/40 dark:hover:bg-primary/15 rounded-sm transition-colors inline-flex items-center gap-1.5 disabled:opacity-50"
      disabled={pendingLoginId === active.id}
      onClick={() => void logInAgain(active)}
      title="Log in again, then press Send"
    >
      <LogIn className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      Log in again
    </button>
  )
}
