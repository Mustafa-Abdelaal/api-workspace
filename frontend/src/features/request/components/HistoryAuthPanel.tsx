import { useId } from 'react'
import { AlertTriangle, Ban, KeyRound, LogIn } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useUIStore } from '@/lib/store'
import type { WorkspaceTab } from '@/lib/store'
import type { Endpoint } from '@/types/endpoint'
import { OWN_TOKEN_TYPES, type HistoryAuthMode } from '@/lib/historySettings'
import type { useHistoryAuth } from '@/hooks/useHistoryAuth'
import { useChangeMarks } from '@/components/journal/HistoryChangesContext'
import { AuthPanel } from './AuthPanel'
import { InheritedLoginMenu } from './InheritedLoginMenu'
import { RecordedLoginMismatch } from './RecordedLoginMismatch'

interface HistoryAuthPanelProps {
  tab: WorkspaceTab
  endpoint: Endpoint
  auth: ReturnType<typeof useHistoryAuth>
}

/**
 * The Auth tab of a History tab: what credential this Send carries, on the tab's own scratch draft (never
 * saved to the endpoint, never shown). The current login is the endpoint's own auth with the active login;
 * a token of your own is set here; or no auth: nothing is added and only the headers and parameters the tab holds
 * go out. A recording's own credential is hidden in History, so the tab starts on the current login when it can
 * be sent to this address, and on a token of your own when it cannot.
 */
export function HistoryAuthPanel({ tab, endpoint, auth }: HistoryAuthPanelProps) {
  const name = useId()
  const authDraft = useUIStore((s) => s.authDrafts[tab.id])
  const setAuthDraft = useUIStore((s) => s.setAuthDraft)
  const { mode, setMode, loginAvailable, loginBlockedByAddress, inherited, recordedLoginName } = auth
  // The final address (after interpolation and session overrides) can still be one the login may not go to.
  const heldBack = useChangeMarks()?.loginHeldBack ?? false

  const loginLabel = endpoint.auth_type === 'inherit' ? 'Current login' : "Endpoint's auth"
  const loginHint = loginAvailable
    ? endpoint.auth_type === 'inherit'
      ? 'Sends your active login for this endpoint. Its token is never shown.'
      : "Sends the endpoint's own authentication."
    : loginBlockedByAddress
      ? "The login is only sent to an address of one of your environments, and this address is not one. Use a token of your own, or an address that belongs to an environment."
      : 'This endpoint adds no authentication.'
  const notSentHint = loginAvailable && heldBack ? 'The address this request goes to is not one of your environments (by scheme, host and port), so your login is not sent to it.' : loginHint
  const options: Array<{ value: HistoryAuthMode; label: string; hint: string; disabled: boolean; Icon: typeof LogIn }> = [
    { value: 'login', label: loginLabel, hint: loginHint, disabled: !loginAvailable, Icon: LogIn },
    { value: 'own', label: 'My own token', hint: 'Set a token here for this tab only. It is never saved.', disabled: false, Icon: KeyRound },
    { value: 'none', label: 'No auth', hint: 'Adds nothing; only the headers and parameters the tab holds are sent.', disabled: false, Icon: Ban },
  ]

  function choose(next: HistoryAuthMode) {
    setMode(next)
    // The tab opens with an empty Bearer as its own auth; a draft that is not a token type (Inherit, No Auth)
    // is put back to one, so a token of your own can be typed at once.
    if (next === 'own' && (!authDraft || !OWN_TOKEN_TYPES.includes(authDraft.authType))) {
      setAuthDraft(tab.id, 'bearer', { type: 'bearer' })
    }
  }

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2 border-b border-border/50 shrink-0">
        <div role="radiogroup" aria-label="Send with" className="flex items-center gap-1">
          {options.map(({ value, hint }) => (
            <span key={`${value}-hint`} id={`${name}-${value}`} className="sr-only">{hint}</span>
          ))}
          {options.map(({ value, label, hint, disabled, Icon }) => (
            <label
              key={value}
              title={hint}
              className={cn(
                'relative inline-flex items-center gap-1 h-6 px-2 rounded text-xs font-medium transition-colors',
                'has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring',
                disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer',
                mode === value ? 'bg-muted text-foreground' : 'text-muted-foreground hover:text-foreground/80 hover:bg-muted/50',
              )}
            >
              <input
                type="radio"
                name={name}
                value={value}
                checked={mode === value}
                disabled={disabled}
                onChange={() => choose(value)}
                aria-describedby={`${name}-${value}`}
                className="sr-only"
              />
              <Icon size={11} aria-hidden="true" />
              {label}
            </label>
          ))}
        </div>
        {mode === 'login' && loginAvailable && !heldBack && endpoint.auth_type === 'inherit' && inherited.label && (
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground" title="Switch the login this tab sends with">
            <KeyRound size={11} aria-hidden="true" />
            {inherited.area
              ? <InheritedLoginMenu projectId={tab.projectId} areaId={inherited.area.id} label={inherited.label} />
              : <span className="font-medium text-foreground">{inherited.label}</span>}
          </span>
        )}
        {mode === 'login' && loginAvailable && !heldBack && endpoint.auth_type === 'inherit' && inherited.label && inherited.area && (
          <RecordedLoginMismatch
            projectId={tab.projectId}
            areaId={inherited.area.id}
            recordedName={recordedLoginName}
            activeName={inherited.login?.name ?? null}
          />
        )}
        {mode === 'login' && (!loginAvailable || heldBack) && (
          <span className="inline-flex items-center gap-1 text-xs text-amber-700 dark:text-amber-400" title={notSentHint}>
            <AlertTriangle size={11} aria-hidden="true" />
            Not sent
            <span className="sr-only">{notSentHint}</span>
          </span>
        )}
      </div>
      {mode === 'own' && (
        <AuthPanel
          endpoint={endpoint}
          projectId={tab.projectId}
          tabId={tab.id}
          allowedTypes={OWN_TOKEN_TYPES}
          savesToEndpoint={false}
        />
      )}
    </div>
  )
}
