import { GitCompare, Layers } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover'
import { useEndpointPresence } from '@/hooks/useEndpointPresence'
import { joinEnvironmentNames } from '@/lib/sourcePresence'
import type { Endpoint } from '@/types/endpoint'

const BADGE =
  'shrink-0 h-6 min-w-6 px-1 @min-[720px]:px-1.5 inline-flex justify-center items-center gap-1 rounded-md border text-[11px] font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring'

/** Where an imported endpoint exists across the environments Source Sync pushes come from, and
 *  whether its contract differs between them (ADR 031 §7). Renders nothing for an untagged endpoint.
 *  Same popover-trigger and 720px `@container` collapse as `EndpointSourceBadges`. */
export function EndpointEnvironmentBadges({ endpoint }: { endpoint: Pick<Endpoint, 'project_id' | 'source'> }) {
  const presence = useEndpointPresence(endpoint)
  if (presence.presentIn.length === 0) return null

  const presentNames = joinEnvironmentNames(presence.presentIn)
  const differsNames = joinEnvironmentNames(presence.differsOn)

  return (
    <div className="flex items-center gap-0.5 @min-[720px]:gap-1 shrink-0">
      <Popover>
        <PopoverTrigger
          className={cn(
            BADGE,
            presence.greyed
              ? 'border-yellow-700/40 text-yellow-700 hover:bg-yellow-700/5 dark:border-yellow-400/40 dark:text-yellow-400 dark:hover:bg-yellow-400/10'
              : 'border-border text-muted-foreground hover:text-foreground',
          )}
          aria-label={`Environments: ${presentNames}`}
          title={`On ${presentNames}`}
        >
          <Layers size={11} className="shrink-0" aria-hidden="true" />
          <span className="hidden @min-[720px]:inline max-w-48 truncate">{presentNames}</span>
        </PopoverTrigger>
        <PopoverContent className="w-72 p-3" align="start">
          <div className="flex flex-col gap-1.5 text-xs">
            <span className="font-medium text-foreground">On {presentNames}</span>
            <p className="text-muted-foreground leading-relaxed">
              The last Source Sync push from {presence.presentIn.length === 1 ? 'this environment' : 'each of these environments'}{' '}
              included this endpoint.
              {presence.missingFrom.length > 0 && <> {joinEnvironmentNames(presence.missingFrom)}&rsquo;s last push didn&rsquo;t.</>}
              {presence.greyed && presence.activeTagged && (
                <> It&rsquo;s greyed in the sidebar because the active environment, {presence.activeTagged.name}, doesn&rsquo;t have it.</>
              )}
            </p>
          </div>
        </PopoverContent>
      </Popover>
      {presence.differsOn.length > 0 && presence.reference && (
        <Popover>
          <PopoverTrigger
            className={cn(
              BADGE,
              'border-yellow-700/40 text-yellow-700 hover:bg-yellow-700/5 dark:border-yellow-400/40 dark:text-yellow-400 dark:hover:bg-yellow-400/10',
            )}
            aria-label={`Contract differs on ${differsNames}`}
            title={`Contract differs on ${differsNames}`}
          >
            <GitCompare size={11} className="shrink-0" aria-hidden="true" />
            <span className="hidden @min-[720px]:inline max-w-56 truncate">Contract differs on {differsNames}</span>
          </PopoverTrigger>
          <PopoverContent className="w-72 p-3" align="start">
            <div className="flex flex-col gap-1.5 text-xs">
              <span className="font-medium text-foreground">Contract differs on {differsNames}</span>
              <p className="text-muted-foreground leading-relaxed">
                {differsNames}&rsquo;s last push has this endpoint with different query parameters, request
                fields, response fields or response shape than {presence.reference.name}
                {presence.reference.id === presence.activeTagged?.id ? ', the active environment' : ', the most recently synced environment'}.
                Descriptions, examples and formats aren&rsquo;t compared.
              </p>
            </div>
          </PopoverContent>
        </Popover>
      )}
    </div>
  )
}
