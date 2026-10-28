import { useEffect } from 'react'
import { AlertCircle, ChevronDown, KeyRound, Loader2, RefreshCw, Settings } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuGroupLabel,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useEnvironmentList } from '@/features/variables/queries/useEnvironments'
import { useLoginSwitch, type LoginStatus } from '@/hooks/useLoginSwitch'
import { activeLoginOf } from '@/lib/authAreas'
import { isMacPlatform } from '@/lib/platform'
import { useUIStore } from '@/lib/store'
import { cn } from '@/lib/utils'
import { loginFailureKey, useLoginSwitchStore } from '@/stores/loginSwitchStore'
import type { AuthLogin } from '@/types/authArea'

const STATUS_LABEL: Record<Exclude<LoginStatus, null>, string> = {
  'logged-in': 'Logged in',
  'not-logged-in': 'Not logged in',
  failed: 'Failed',
}

const STATUS_TEXT: Record<Exclude<LoginStatus, null>, string> = {
  'logged-in': 'text-green-700 dark:text-green-400',
  'not-logged-in': 'text-muted-foreground',
  failed: 'text-red-700 dark:text-red-400',
}

const STATUS_DOT: Record<Exclude<LoginStatus, 'failed' | null>, string> = {
  'logged-in': 'bg-green-400',
  'not-logged-in': 'bg-muted-foreground/40',
}

/**
 * The top-bar login switcher (ADR 039 §6), beside the environment picker: the active login of the
 * area that governs the active tab's endpoint, else of the first area with more than one login.
 * Its menu lists every area's logins with their status for the active environment, **Log in
 * again** on each area's active login, and **Manage logins…**. Alt+Shift+L cycles the shown area's
 * logins. Hidden while the project has one login, so such a project looks as it always did.
 */
export function LoginSwitcher() {
  const selectedProjectId = useUIStore((s) => s.selectedProjectId)
  const openTab = useUIStore((s) => s.openTab)
  const setProjectSettingsSubTab = useUIStore((s) => s.setProjectSettingsSubTab)
  const { areas, shownArea: area, statusOf, switchTo, logInAgain, pendingLoginId, environmentId } = useLoginSwitch(selectedProjectId)
  const failures = useLoginSwitchStore((s) => s.failures)
  const { data: environments = [] } = useEnvironmentList(selectedProjectId)
  const environmentName = environments.find((e) => e.id === environmentId)?.name ?? null
  const login = area ? activeLoginOf(area) : null
  const loginCount = areas.reduce((n, a) => n + a.logins.length, 0)
  const visible = loginCount > 1 && !!area && !!login

  // Alt+Shift+L: the next login of the shown area, matched by `code` like the other Alt chords
  // (Option+letter types another character on macOS), the same binding on the web and desktop.
  useEffect(() => {
    if (!visible || !area || !login || area.logins.length < 2) return
    function handleKeyDown(e: KeyboardEvent) {
      if (!e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey || e.getModifierState('AltGraph') || e.code !== 'KeyL') return
      e.preventDefault()
      if (useLoginSwitchStore.getState().pendingLoginId) return
      const index = area!.logins.findIndex((l) => l.id === login!.id)
      void switchTo(area!.logins[(index + 1) % area!.logins.length])
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [visible, area, login, switchTo])

  if (!visible || !area || !login || !selectedProjectId) return null

  const status = statusOf(login)
  const pending = pendingLoginId !== null

  function manageLogins() {
    if (!selectedProjectId) return
    setProjectSettingsSubTab(selectedProjectId, 'auth')
    openTab({ type: 'project', id: selectedProjectId, endpointId: '', projectId: selectedProjectId })
  }

  function failureOf(entry: AuthLogin): string | undefined {
    return failures[loginFailureKey(entry.id, environmentId)]
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="h-6 max-w-44 px-2 flex items-center gap-1.5 rounded-md border border-border text-xs font-mono outline-none hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={`Active login: ${login.name} (${area.name})${status ? `, ${STATUS_LABEL[status].toLowerCase()}` : ''}`}
        title={`${login.name} (${area.name})${status ? `, ${STATUS_LABEL[status].toLowerCase()}` : ''} — switch with ${isMacPlatform() ? '⌥⇧L' : 'Alt+Shift+L'}`}
      >
        <KeyRound size={12} className="shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="truncate">{login.name}</span>
        {pending ? (
          <Loader2 size={12} className="shrink-0 animate-spin text-muted-foreground" aria-hidden="true" />
        ) : status === 'failed' ? (
          // A shape, not just a colour, for the one status that needs action (A11Y-07).
          <AlertCircle size={12} className="shrink-0 text-red-700 dark:text-red-400" aria-hidden="true" />
        ) : status ? (
          <span className={cn('w-1.5 h-1.5 rounded-full shrink-0', STATUS_DOT[status])} aria-hidden="true" />
        ) : null}
        <ChevronDown size={10} className="shrink-0 text-muted-foreground" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-60 max-w-80">
        {/* Tokens are kept per environment, so the statuses below are this environment's. */}
        <p className="px-2 pt-1 pb-1.5 text-[10px] text-muted-foreground">
          {environmentName ? `Status in ${environmentName}` : 'Pick an environment to log in'}
        </p>
        {areas.filter((a) => a.logins.length > 0).map((entryArea, index) => {
          const active = activeLoginOf(entryArea)
          const activeStatus = active ? statusOf(active) : null
          return (
            <DropdownMenuGroup key={entryArea.id}>
              {index > 0 && <DropdownMenuSeparator />}
              <DropdownMenuGroupLabel>{entryArea.name}</DropdownMenuGroupLabel>
              <DropdownMenuRadioGroup
                value={active?.id ?? ''}
                onValueChange={(value: string) => {
                  const next = entryArea.logins.find((l) => l.id === value)
                  if (next) void switchTo(next)
                }}
              >
                {entryArea.logins.map((entry) => {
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
                            <span className={cn('ml-auto text-[10px]', STATUS_TEXT[entryStatus])}>{STATUS_LABEL[entryStatus]}</span>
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
            </DropdownMenuGroup>
          )
        })}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={manageLogins}>
          <Settings size={12} className="shrink-0 text-muted-foreground" aria-hidden="true" />
          Manage logins…
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
