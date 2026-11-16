import { AlertCircle, ChevronDown, Loader2 } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuGroupLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { AreaLoginGroup } from '@/components/workspace/AreaLoginGroup'
import { useEnvironmentList } from '@/features/variables/queries/useEnvironments'
import { LOGIN_STATUS_LABEL, useLoginSwitch } from '@/hooks/useLoginSwitch'
import { activeLoginOf, areaMenuLabel } from '@/lib/authAreas'
import { loginFailureKey, useLoginSwitchStore } from '@/stores/loginSwitchStore'
import type { AuthLogin } from '@/types/authArea'

interface InheritedLoginMenuProps {
  projectId: string
  /** The area that governs the endpoint, whose logins the menu lists. */
  areaId: string
  /** `Tenant API · Seller`: the text the menu opens from. */
  label: string
}

/**
 * The `Tenant API · Seller` name in an endpoint's Auth tab, as a small menu of that area's logins
 * (ADR 039 §6), so a role is switched where the request is being looked at. It is the top-bar
 * switcher's list and behaves like it: a login with an empty token logs in first and the previous
 * one stays active when that fails. Plain text when the area has nothing to switch or log in.
 */
export function InheritedLoginMenu({ projectId, areaId, label }: InheritedLoginMenuProps) {
  const { areas, statusOf, switchTo, logInAgain, pendingLoginId, environmentId } = useLoginSwitch(projectId)
  const failures = useLoginSwitchStore((s) => s.failures)
  const { data: environments = [] } = useEnvironmentList(projectId)
  const environmentName = environments.find((e) => e.id === environmentId)?.name ?? null
  const area = areas.find((a) => a.id === areaId)
  const active = area ? activeLoginOf(area) : null

  const status = active ? statusOf(active) : null
  const pendingHere = !!area && area.logins.some((l) => l.id === pendingLoginId)
  const text = <span className="font-medium text-foreground">{label}</span>
  if (!area || !active || (area.logins.length < 2 && !status)) return text

  function failureOf(entry: AuthLogin): string | undefined {
    return failures[loginFailureKey(entry.id, environmentId)]
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="inline-flex items-center gap-0.5 rounded-sm align-baseline font-medium text-foreground underline decoration-dotted underline-offset-2 outline-none hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={`${label}${status ? `, ${LOGIN_STATUS_LABEL[status].toLowerCase()}` : ''}, switch login`}
        title="Switch login"
      >
        {label}
        {pendingHere ? (
          <Loader2 size={10} className="shrink-0 animate-spin text-muted-foreground" aria-hidden="true" />
        ) : status === 'failed' ? (
          // A shape, not just a colour, for the one status that needs action (A11Y-07).
          <AlertCircle size={10} className="shrink-0 text-red-700 dark:text-red-400" aria-hidden="true" />
        ) : (
          <ChevronDown size={10} className="shrink-0 text-muted-foreground" aria-hidden="true" />
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-60 max-w-80">
        {/* Tokens are kept per environment, so the statuses below are this environment's. */}
        <p className="px-2 pt-1 pb-1.5 text-[10px] text-muted-foreground">
          {environmentName ? `Status in ${environmentName}` : 'Pick an environment to log in'}
        </p>
        <DropdownMenuGroup>
          <DropdownMenuGroupLabel>{areaMenuLabel(area)}</DropdownMenuGroupLabel>
          <AreaLoginGroup
            area={area}
            statusOf={statusOf}
            failureOf={failureOf}
            switchTo={switchTo}
            logInAgain={logInAgain}
            pendingLoginId={pendingLoginId}
          />
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
