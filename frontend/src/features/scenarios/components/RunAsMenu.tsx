import { ChevronDown, UserRound } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuGroupLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { areaMenuLabel } from '@/lib/authAreas'
import type { AuthArea } from '@/types/authArea'

const ACTIVE = 'active'

interface RunAsMenuProps {
  areas: AuthArea[]
  value: string | null
  onChange: (loginId: string | null) => void
  disabled?: boolean
}

export function RunAsMenu({ areas, value, onChange, disabled }: RunAsMenuProps) {
  const loginName = value
    ? areas.flatMap((area) => area.logins).find((login) => login.id === value)?.name ?? null
    : null
  const ariaLabel = loginName ? `Run as ${loginName}` : 'Run as'

  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger render={<span className="inline-flex" />}>
          <DropdownMenuTrigger
            disabled={disabled}
            aria-label={ariaLabel}
            className="inline-flex h-7 items-center gap-1 rounded-md border border-input bg-background px-2 text-xs hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
          >
            <UserRound size={12} className="mr-1" aria-hidden="true" />
            Run as{' '}
            {loginName ? <span className="max-w-32 truncate">{loginName}</span> : null}
            <ChevronDown size={10} className="ml-1" aria-hidden="true" />
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent side="top" align="start">
          Send this run's steps in that login's area as that login. The saved Workflow stays unchanged.
        </TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="start" className="min-w-48">
        <DropdownMenuRadioGroup
          value={value ?? ACTIVE}
          onValueChange={(next) => onChange(next === ACTIVE ? null : next)}
        >
          <DropdownMenuRadioItem value={ACTIVE} aria-description="Each step sends its own pick, or your active login.">
            Active login
          </DropdownMenuRadioItem>
          {areas
            .filter((area) => area.logins.length > 0)
            .map((area) => (
              <DropdownMenuGroup key={area.id}>
                <DropdownMenuGroupLabel>{areaMenuLabel(area)}</DropdownMenuGroupLabel>
                {area.logins.map((login) => (
                  <DropdownMenuRadioItem key={login.id} value={login.id}>
                    {login.name}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuGroup>
            ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}