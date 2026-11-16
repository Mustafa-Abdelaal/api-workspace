import { AlertCircle, Loader2, RefreshCw } from 'lucide-react'
import {
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from '@/components/ui/dropdown-menu'
import { LOGIN_STATUS_LABEL, type LoginStatus } from '@/hooks/useLoginSwitch'
import { activeLoginOf } from '@/lib/authAreas'
import { cn } from '@/lib/utils'
import type { AuthArea, AuthLogin } from '@/types/authArea'

const STATUS_DOT: Record<Exclude<LoginStatus, 'failed' | null>, string> = {
  'logged-in': 'bg-green-600 dark:bg-green-400',
  'not-logged-in': 'bg-muted-foreground/40',
}

interface AreaLoginGroupProps {
  area: AuthArea
  statusOf: (login: AuthLogin) => LoginStatus
  /** Why the login's last attempt failed, shown under its name. */
  failureOf: (login: AuthLogin) => string | undefined
  switchTo: (login: AuthLogin) => Promise<boolean>
  logInAgain: (login: AuthLogin) => Promise<void>
  pendingLoginId: string | null
}

/**
 * One area's logins as menu items: each with its status for the active environment (a dot, or an alert icon for a failed login), the active one
 * ticked, and **Log in again** on the active login. Shared by the top-bar switcher and the endpoint
 * Auth tab's inline menu (ADR 039 §6), so both list and switch the same way.
 */
export function AreaLoginGroup({ area, statusOf, failureOf, switchTo, logInAgain, pendingLoginId }: AreaLoginGroupProps) {
  const active = activeLoginOf(area)
  const activeStatus = active ? statusOf(active) : null
  const pending = pendingLoginId !== null
  return (
    <>
      <DropdownMenuRadioGroup
        value={active?.id ?? ''}
        onValueChange={(value: string) => {
          const next = area.logins.find((l) => l.id === value)
          if (next) void switchTo(next)
        }}
      >
        {area.logins.map((entry) => {
          const entryStatus = statusOf(entry)
          // Why the last attempt failed stays readable after its toast is gone, without hovering.
          const failure = entryStatus === 'failed' ? failureOf(entry) : undefined
          return (
            <DropdownMenuRadioItem key={entry.id} value={entry.id} disabled={pending} title={failure ?? entry.name}>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="flex items-center gap-2">
                  <span className="truncate">{entry.name}</span>
                  {pendingLoginId === entry.id ? (
                    <span className="ml-auto flex items-center gap-1 text-[10px] text-muted-foreground">
                      <Loader2 size={10} className="animate-spin" aria-hidden="true" />
                      Logging in…
                    </span>
                  ) : entryStatus ? (
                    <span className="ml-auto flex items-center" title={LOGIN_STATUS_LABEL[entryStatus]}>
                      {entryStatus === 'failed' ? (
                        // A shape, not just a colour, for the one status that needs action (A11Y-07).
                        <AlertCircle size={12} className="text-red-700 dark:text-red-400" aria-hidden="true" />
                      ) : (
                        <span className={cn('w-1.5 h-1.5 rounded-full', STATUS_DOT[entryStatus])} aria-hidden="true" />
                      )}
                      <span className="sr-only">{LOGIN_STATUS_LABEL[entryStatus]}</span>
                    </span>
                  ) : null}
                </span>
                {failure && <span className="truncate text-[10px] text-muted-foreground">{failure}</span>}
              </span>
            </DropdownMenuRadioItem>
          )
        })}
      </DropdownMenuRadioGroup>
      {active && activeStatus && (
        <DropdownMenuItem disabled={pending} onClick={() => void logInAgain(active)}>
          <RefreshCw size={12} className="shrink-0 text-muted-foreground" aria-hidden="true" />
          Log in again as {active.name}
        </DropdownMenuItem>
      )}
    </>
  )
}
