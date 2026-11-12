import { useId } from 'react'
import { Lock } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

export type RestrictedResource = 'variables' | 'contracts' | 'default headers' | 'auth areas and logins'

const stillDo: Record<RestrictedResource, string> = {
  variables:
    'You can still use your own value for any variable: Use my own value on a row, or Override a shared variable on the Global tab. Only you get it.',
  contracts: 'You can still read every contract and send requests.',
  'default headers': "You can still send requests; edit a request's own headers in its tab (not saved).",
  'auth areas and logins': 'You can still read every area, switch your login and get a new token.',
}

const restriction = (resource: RestrictedResource) =>
  `You can view this project's ${resource}, not change them. Ask the project owner for edit access.`

/** Shared marker for read-only surfaces gated by the viewer's edit right (`my_can_edit`) —
 *  a lock icon + "View only" label with a tooltip explaining the restriction and what the member can still do. */
export function RestrictedAccessNotice({ resource }: { resource: RestrictedResource }) {
  const id = useId()
  const descId = `${id}-desc`
  const fullText = `${restriction(resource)} ${stillDo[resource]}`

  return (
    <>
      <Tooltip>
        <TooltipTrigger
          aria-label="View only"
          aria-describedby={descId}
          className="inline-flex self-start items-center gap-1 text-[11px] text-muted-foreground border-0 bg-transparent p-0 cursor-default"
        >
          <Lock size={12} aria-hidden="true" />
          View only
        </TooltipTrigger>
        <TooltipContent side="bottom" align="start" className="max-w-sm">
          <p className="text-xs text-muted-foreground">{restriction(resource)}</p>
          <p className="text-xs text-muted-foreground mt-1">{stillDo[resource]}</p>
        </TooltipContent>
      </Tooltip>
      {/* The tooltip popup isn't linked to its trigger for assistive tech; this copy is. */}
      <span id={descId} className="sr-only">
        {fullText}
      </span>
    </>
  )
}
