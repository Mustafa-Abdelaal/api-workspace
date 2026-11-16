import { Import, Unlink } from 'lucide-react'
import { formatExactTime } from '@/lib/formatTime'
import { cn } from '@/lib/utils'
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover'
import { useEndpointPresence } from '@/hooks/useEndpointPresence'
import { joinEnvironmentNames } from '@/lib/sourcePresence'
import type { Endpoint } from '@/types/endpoint'

const BADGE =
  'shrink-0 h-6 min-w-6 px-1 @min-[720px]:px-1.5 inline-flex justify-center items-center gap-1 rounded-md border text-[11px] font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring'

const WARN_BADGE =
  'border-yellow-700/40 text-yellow-700 hover:bg-yellow-700/5 dark:border-yellow-400/40 dark:text-yellow-400 dark:hover:bg-yellow-400/10'

/** One **Synced** chip on an imported endpoint (ADR 028 §3, §6; ADR 031 §7), plus "Removed from
 *  source" when the last push dropped it. The chip's popover keeps everything the separate "From
 *  OpenAPI", environment and "Contract differs" chips used to say: the source, the environments the
 *  last pushes came from and where the contract differs (owner preference 23). A project with
 *  neither an integration nor a pushing environment keeps the plain "From OpenAPI" label, since
 *  nothing there syncs. Each badge is a popover trigger rather than a `title`-only span, so its
 *  explanation is reachable by keyboard (review rule A11Y-07). Renders nothing for a hand-made
 *  endpoint. Labels show only from a 720px `@container` (the endpoint view strip); narrower, each
 *  badge is its icon plus its `aria-label`, so the strip's Save button isn't pushed out of view.
 *  `managed`: the project has an integration, so the endpoint is managed by sync and no import writes
 *  what the team added (ADR 038). */
export function EndpointSourceBadges({
  endpoint,
  managed = false,
}: {
  endpoint: Pick<Endpoint, 'project_id' | 'source'>
  managed?: boolean
}) {
  const presence = useEndpointPresence(endpoint)
  const source = endpoint.source
  if (!source) return null

  const label = managed || presence.presentIn.length > 0 ? 'Synced' : 'From OpenAPI'
  const presentNames = joinEnvironmentNames(presence.presentIn)
  const differsNames = joinEnvironmentNames(presence.differsOn)
  const differs = presence.differsOn.length > 0 && presence.reference
  const summary = [
    `${label}: imported from an OpenAPI contract`,
    presence.presentIn.length > 0 ? `On ${presentNames}` : null,
    differs ? `Contract differs on ${differsNames}` : null,
  ]
    .filter(Boolean)
    .join('. ')

  return (
    <div className="flex items-center gap-0.5 @min-[720px]:gap-1 shrink-0">
      <Popover>
        <PopoverTrigger
          className={cn(
            BADGE,
            presence.greyed || differs ? WARN_BADGE : 'border-border text-muted-foreground hover:text-foreground',
          )}
          aria-label={label}
          title={summary}
        >
          <Import size={11} className="shrink-0" aria-hidden="true" />
          <span className="hidden @min-[720px]:inline">{label}</span>
        </PopoverTrigger>
        <PopoverContent className="w-72 p-3" align="start">
          <div className="flex flex-col gap-1.5 text-xs">
            <span className="font-medium text-foreground">Imported from an OpenAPI contract</span>
            <span className="font-mono text-[11px] text-muted-foreground break-all">{source.key}</span>
            {managed ? (
              <p className="text-muted-foreground leading-relaxed">
                Managed by sync: every push writes this endpoint&apos;s contract, name, description and
                folder from the code. The values, headers, auth and examples your team adds here are kept,
                and so is its history.
              </p>
            ) : (
              <p className="text-muted-foreground leading-relaxed">
                By default the next import resets this endpoint to the contract — name, folder, auth,
                body, headers, parameters, request schema and response Resource — discarding your edits;
                its examples and history stay. An import with Override turned off only rewrites the
                method, path, parameters, request schema and response Resource when the contract changed.
              </p>
            )}
            {presence.presentIn.length > 0 && (
              <>
                <span className="font-medium text-foreground mt-1">On {presentNames}</span>
                <p className="text-muted-foreground leading-relaxed">
                  The last Source Sync push from {presence.presentIn.length === 1 ? 'this environment' : 'each of these environments'}{' '}
                  included this endpoint.
                  {presence.missingFrom.length > 0 && <> {joinEnvironmentNames(presence.missingFrom)}&rsquo;s last push didn&rsquo;t.</>}
                  {presence.greyed && presence.activeTagged && (
                    <> It&rsquo;s greyed in the sidebar because the active environment, {presence.activeTagged.name}, doesn&rsquo;t have it.</>
                  )}
                </p>
              </>
            )}
            {differs && presence.reference && (
              <>
                <span className="font-medium text-foreground mt-1">Contract differs on {differsNames}</span>
                <p className="text-muted-foreground leading-relaxed">
                  {differsNames}&rsquo;s last push has this endpoint with different query parameters, request
                  fields, response fields or response shape than {presence.reference.name}
                  {presence.reference.id === presence.activeTagged?.id ? ', the active environment' : ', the most recently synced environment'}.
                  Descriptions, examples and formats aren&rsquo;t compared.
                </p>
              </>
            )}
          </div>
        </PopoverContent>
      </Popover>
      {source.removed_at && (
        <Popover>
          <PopoverTrigger
            className={cn(BADGE, WARN_BADGE)}
            aria-label="Removed from source"
            title="Removed from source"
          >
            <Unlink size={11} className="shrink-0" aria-hidden="true" />
            <span className="hidden @min-[720px]:inline">Removed from source</span>
          </PopoverTrigger>
          <PopoverContent className="w-72 p-3" align="start">
            <div className="flex flex-col gap-1.5 text-xs">
              <span className="font-medium text-foreground">Removed from source</span>
              <p className="text-muted-foreground leading-relaxed">
                A Source Sync push on {formatExactTime(source.removed_at)} no longer
                included this endpoint. It&rsquo;s kept, with everything saved on it.{' '}
                {managed
                  ? 'It’s managed by sync, so the next push from the project’s code deletes it once no contract has it; an import that includes it again clears this mark.'
                  : 'Delete it if the route is gone for good; an import that includes it again clears this mark.'}
              </p>
            </div>
          </PopoverContent>
        </Popover>
      )}
    </div>
  )
}
