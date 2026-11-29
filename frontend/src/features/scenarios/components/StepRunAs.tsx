import { useMemo } from 'react'
import { Label } from '@/components/ui/label'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useAuthAreas } from '@/features/projects/queries/useAuthAreas'
import { useInheritedAuth } from '@/hooks/useInheritedAuth'
import { areaMenuLabel, runAsGroups } from '@/lib/authAreas'

/** The sentinel for "no pick": the select can't hold an empty string. */
const ACTIVE = 'active'

interface StepRunAsProps {
  /** Stable per step, so two steps' labels never share an id. */
  stepKey: string
  projectId: string
  /** The step's endpoint; `null` for a custom-URL step, which lists every login. */
  endpointId: string | null
  /** The step's Auth is Inherit from Project; otherwise only a hint is shown. */
  inherits: boolean
  value: string | null
  onChange: (authLoginId: string | null) => void
  disabled?: boolean
}

/**
 * A Workflow step's **Run as** (ADR 039 §7): the login this step's `Inherit` sends. Left on the default,
 * the step sends the runner's active login in its endpoint's area, as a run always did; picking one sends
 * that login whoever runs it and whichever is active, so a flow can go Seller → Buyer → Admin. The step
 * endpoint's area is listed first, then the others; a custom-URL step lists them all. Shown only once the
 * project has more than one login, since otherwise there is nothing to pick; a step with its own auth gets a
 * disabled "Own auth" control whose tooltip says how to enable the pick.
 */
export function StepRunAs({ stepKey, projectId, endpointId, inherits, value, onChange, disabled }: StepRunAsProps) {
  const { data: areas } = useAuthAreas(projectId)
  // Without a pick: the governing area and the login a run would send.
  const active = useInheritedAuth(projectId, endpointId)
  const groups = useMemo(() => runAsGroups(areas ?? [], endpointId ? active.area : null), [areas, endpointId, active.area])
  const loginCount = groups.reduce((n, area) => n + area.logins.length, 0)
  if (loginCount < 2) return null
  if (!inherits) {
    // The reason lives in a tooltip on a disabled control, so the step shows no sentence of its own.
    return (
      <div className="flex items-center gap-2">
        <Label id={`step-${stepKey}-run-as-label`} className="text-[10px] text-muted-foreground shrink-0">
          Run as
        </Label>
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                aria-disabled="true"
                aria-labelledby={`step-${stepKey}-run-as-label`}
                className="inline-flex h-6 min-w-40 cursor-not-allowed items-center rounded-md border border-input px-2 text-left text-[11px] text-muted-foreground opacity-50"
              />
            }
          >
            Own auth
          </TooltipTrigger>
          <TooltipContent side="top" align="start">
            Set Auth to Inherit from Project to pick which login this step runs as.
          </TooltipContent>
        </Tooltip>
      </div>
    )
  }

  const known = groups.some((area) => area.logins.some((login) => login.id === value))
  const labelId = `step-${stepKey}-run-as-label`

  return (
    <div className="flex items-center gap-2">
      <Label id={labelId} className="text-[10px] text-muted-foreground shrink-0">
        Run as
      </Label>
      <Select
        value={value && known ? value : ACTIVE}
        onValueChange={(next) => onChange(next === ACTIVE || next === null ? null : String(next))}
        disabled={disabled}
      >
        <SelectTrigger size="sm" className="h-6 min-w-40 text-[11px]" aria-labelledby={labelId}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent className="min-w-72">
          <SelectItem
            value={ACTIVE}
            label={active.label ? `Active login (${active.label})` : 'Active login'}
            className="text-xs"
          >
            Active login{active.label ? ` (${active.label})` : ''}
          </SelectItem>
          {groups.map((area) => (
            <SelectGroup key={area.id}>
              <SelectLabel>{areaMenuLabel(area)}</SelectLabel>
              {area.logins.map((login) => (
                <SelectItem key={login.id} value={login.id} label={`${areaMenuLabel(area)} · ${login.name}`} className="text-xs">
                  {login.name}
                </SelectItem>
              ))}
            </SelectGroup>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
