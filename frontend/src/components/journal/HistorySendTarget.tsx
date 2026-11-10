import { Send } from 'lucide-react'
import { isProductionLikeEnvironment } from '@/lib/environmentName'
import { cn } from '@/lib/utils'
import { describeSettingsAdded, type HistorySendMode } from '@/lib/historySettings'

/** The address without its query string: a typed API key or token must not be printed here. */
function addressWithoutQuery(address: string): string {
  const cut = address.search(/[?#]/)
  return cut === -1 ? address : address.slice(0, cut)
}

interface HistorySendTargetProps {
  /** The address Send will use, as `buildRequestPreview` resolves it; `null` before the tab has a draft. */
  address: string | null
  /** The project environment that owns the address's host, when one does. */
  environmentName: string | null
  /** What Send goes out with; the sentence after the address says what that adds. */
  mode: HistorySendMode
  /** With the current settings: who sends the authentication (`describeAuthSource`), `null` when none is added. */
  authSource: string | null
  /** With the current settings: whether the project has an enabled default header Send adds. */
  hasDefaultHeaders: boolean
}

/** Under a History tab's address bar: where Send goes, before the user presses it. As recorded, the request
 *  goes out as the tab holds it, to the recorded address; with the current settings, to the address of the
 *  selected environment. Either way this names the address Send will use (and its environment, when one owns
 *  the host: that is where the production confirmation looks) and what Send adds. */
export function HistorySendTarget({ address, environmentName, mode, authSource, hasDefaultHeaders }: HistorySendTargetProps) {
  const hasHost = !!address && /^https?:\/\/[^/\s]/i.test(address)
  const production = environmentName !== null && isProductionLikeEnvironment(environmentName)
  return (
    <p className="flex items-start gap-1.5 px-3 py-1 border-b border-border/50 shrink-0 text-[11px] leading-snug text-muted-foreground">
      <Send size={11} className="shrink-0 mt-0.5" aria-hidden="true" />
      {hasHost ? (
        <span>
          Send goes to <span className="font-mono text-foreground break-all">{addressWithoutQuery(address)}</span>
          {environmentName !== null && (
            <>
              {' '}(the <span className={cn('font-medium', production ? 'text-red-700 dark:text-red-400' : 'text-foreground')}>{environmentName}</span> environment)
            </>
          )}
          .{' '}
          {mode === 'current'
            ? describeSettingsAdded(authSource, hasDefaultHeaders)
            : 'It goes exactly as shown here: no Base URL, default headers or login are added.'}
        </span>
      ) : (
        <span>
          {mode === 'current'
            ? 'This address has no host, so Send has nowhere to go. Select an environment that has an address, or type the full address, starting with https://.'
            : 'This address has no host, so Send has nowhere to go. Type the full address, starting with https://.'}
        </span>
      )}
    </p>
  )
}
