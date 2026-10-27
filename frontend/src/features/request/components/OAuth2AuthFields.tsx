import { useState } from 'react'
import { Eye, EyeOff, KeyRound, Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { CopyValueButton } from '@/components/CopyValueButton'
import { VariableInput } from './VariableInput'
import { OAuth2SignInNotice } from './OAuth2SignInNotice'
import { useOAuth2Token } from '@/hooks/useOAuth2Token'
import { DEFAULT_OAUTH2_TOKEN_VARIABLE, oauth2TokenVariable } from '@/lib/oauth2'
import { oauth2RedirectUri } from '@/lib/oauth2Authorize'
import type { AuthConfig } from '@/lib/authInjector'
import type { VariableSuggestion } from '@/hooks/useAllVariableSuggestions'

const VARIABLE_ONLY_RE = /^\s*\{\{[^{}]+\}\}\s*$/

const GRANTS = [
  { value: 'client_credentials', label: 'Client Credentials' },
  { value: 'authorization_code', label: 'Authorization Code (PKCE)' },
] as const

const TOGGLE_CLASS = 'h-7 px-2.5 rounded text-xs font-medium border transition-colors'
const TOGGLE_ON = 'bg-muted border-border text-foreground'
const TOGGLE_OFF = 'border-border/50 text-muted-foreground hover:text-foreground hover:border-border'

/** What happens when no token is stored, per grant and where the fields are shown (ADR 026 §3). */
function grantSummary(grant: 'client_credentials' | 'authorization_code', context: 'request' | 'step'): string {
  if (grant === 'authorization_code') {
    return context === 'step'
      ? "A Workflow Run can't sign in for you: get a token here first, or the Run won't start"
      : "When no token is stored, Send opens the provider's sign-in first"
  }
  return context === 'step'
    ? "When no token is stored, the Workflow Run fetches one before any thread fires (the step's own Send doesn't)"
    : 'When no token is stored, Send fetches one first'
}

interface OAuth2AuthFieldsProps {
  config: AuthConfig
  onPatch: (update: Partial<AuthConfig>) => void
  suggestions: VariableSuggestion[]
  projectId: string | null
  /** The endpoint whose History records a **Get new token** request; `null` records it
   *  in the client-only journal (project Default Auth). */
  endpointId: string | null
  /** Field height/width classes — the request panel is denser than Project Settings. */
  fieldClassName: string
  /** Read-only view: fields are hidden, only the token controls remain. */
  readOnly?: boolean
  /** Where the fields are shown: an endpoint or Default Auth (Send fetches a token), or a
   *  Workflow step (a Run fetches one in its pre-flight; the step's own Send never does). */
  context?: 'request' | 'step'
  /** Disables the toggles, plain inputs and token buttons, e.g. while a step save is pending. */
  disabled?: boolean
  /** Off inside the request panel, whose Response pane already shows the waiting sign-in —
   *  one status and one **Cancel sign-in** per screen. */
  showSignInNotice?: boolean
  /** Off for a login nothing sends yet (a non-default login before AUTH-AREAS-3): hides what
   *  Send does with the token and the **Get new token** / **Clear token** controls. */
  showTokenControls?: boolean
}

/**
 * Editor for the `oauth2` auth type (ADR 026 §1, §4, §5) — Client Credentials or
 * Authorization Code + PKCE — shared by an endpoint's Auth tab, the project's Default Auth
 * and a Workflow step, plus the token controls: **Get new token** fetches with the config on
 * screen (signing in first for Authorization Code) and **Clear token** deletes the stored token.
 */
export function OAuth2AuthFields({
  config,
  onPatch,
  suggestions,
  projectId,
  endpointId,
  fieldClassName,
  readOnly = false,
  context = 'request',
  disabled = false,
  showSignInNotice = true,
  showTokenControls = true,
}: OAuth2AuthFieldsProps) {
  const [secretRevealed, setSecretRevealed] = useState(false)
  const { fetchToken, clearToken, storedToken, isPending, error } = useOAuth2Token({ projectId, endpointId })

  const oauth2Config: AuthConfig = { ...config, type: 'oauth2' }
  const tokenVariable = oauth2TokenVariable(oauth2Config)
  const hasToken = !!storedToken(oauth2Config)
  const clientAuth = config.client_auth ?? 'basic'
  const grant = config.grant_type ?? 'client_credentials'
  const isAuthCode = grant === 'authorization_code'
  const redirectUri = oauth2RedirectUri()
  const secret = config.client_secret ?? ''
  const secretIsLiteral = secret.trim() !== '' && !VARIABLE_ONLY_RE.test(secret)
  const variableInputClass = cn(
    'text-xs font-mono border border-input rounded-md px-2 bg-transparent transition-colors shadow-none',
    fieldClassName,
  )

  return (
    <div className="flex flex-col gap-3">
      {!readOnly && (
        <>
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs text-muted-foreground">Grant Type</Label>
            <div className="flex flex-wrap gap-1">
              {GRANTS.map((g) => (
                <button
                  key={g.value}
                  type="button"
                  onClick={() => onPatch({ grant_type: g.value })}
                  aria-pressed={grant === g.value}
                  disabled={disabled}
                  className={cn(TOGGLE_CLASS, grant === g.value ? TOGGLE_ON : TOGGLE_OFF)}
                >
                  {g.label}
                </button>
              ))}
            </div>
          </div>
          {showTokenControls && (
            <p className="text-[11px] text-muted-foreground">
              {grantSummary(grant, context)}, then it's sent as{' '}
              <code className="font-mono">Authorization: {config.scheme?.trim() || 'Bearer'} &lt;token&gt;</code>.
            </p>
          )}
          {isAuthCode && (
            <>
              <div className="flex flex-col gap-1.5">
                <Label className="text-xs text-muted-foreground">Auth URL</Label>
                <VariableInput
                  className={variableInputClass}
                  placeholder="https://auth.example.com/oauth/authorize"
                  value={config.auth_url ?? ''}
                  onChange={(v) => onPatch({ auth_url: v || undefined })}
                  suggestions={suggestions}
                  chips={context === 'step'}
                  aria-label="OAuth2 auth URL"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label className="text-xs text-muted-foreground">Callback URL</Label>
                <span className="group flex items-center gap-1 min-w-0">
                  <code className="font-mono text-xs truncate" aria-label="OAuth2 callback URL">{redirectUri}</code>
                  <CopyValueButton value={redirectUri} label="callback URL" className="opacity-100" />
                </span>
                <p className="text-[10px] text-muted-foreground">
                  Register this redirect URI with your provider. The {window.electronAPI ? 'web app' : 'desktop app'} uses a different one — register both if your team uses both.
                </p>
              </div>
            </>
          )}
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs text-muted-foreground">Token URL</Label>
            <VariableInput
              className={variableInputClass}
              placeholder="https://auth.example.com/oauth/token"
              value={config.token_url ?? ''}
              onChange={(v) => onPatch({ token_url: v || undefined })}
              suggestions={suggestions}
              chips={context === 'step'}
              aria-label="OAuth2 token URL"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs text-muted-foreground">Client ID</Label>
            <VariableInput
              className={variableInputClass}
              placeholder="{{client_id}} or literal value"
              value={config.client_id ?? ''}
              onChange={(v) => onPatch({ client_id: v || undefined })}
              suggestions={suggestions}
              chips={context === 'step'}
              aria-label="OAuth2 client ID"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs text-muted-foreground">
              Client Secret{isAuthCode && <span className="font-normal"> (optional for a public client)</span>}
            </Label>
            {/* A `{{variable}}` reference isn't the secret itself, so only a literal is masked. */}
            {secretIsLiteral && !secretRevealed ? (
              <span className={cn('flex items-center gap-1 font-mono text-xs text-muted-foreground', fieldClassName)}>
                <span className="truncate flex-1 min-w-0">{'•'.repeat(Math.min(secret.length, 24))}</span>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 w-7 p-0 shrink-0 text-muted-foreground hover:text-foreground"
                  onClick={() => setSecretRevealed(true)}
                  aria-label="Show client secret"
                >
                  <Eye size={12} />
                </Button>
              </span>
            ) : (
              <span className="flex items-center gap-1">
                <VariableInput
                  className={variableInputClass}
                  placeholder="{{client_secret}} or literal value"
                  value={secret}
                  onChange={(v) => { setSecretRevealed(true); onPatch({ client_secret: v || undefined }) }}
                  suggestions={suggestions}
                  chips={context === 'step'}
                  aria-label="OAuth2 client secret"
                />
                {secretIsLiteral && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 w-7 p-0 shrink-0 text-muted-foreground hover:text-foreground"
                    onClick={() => setSecretRevealed(false)}
                    aria-label="Hide client secret"
                  >
                    <EyeOff size={12} />
                  </Button>
                )}
              </span>
            )}
            {secretIsLiteral && (
              <p className="text-[10px] text-amber-700 dark:text-amber-400">
                Everyone in this project can read a literal secret. Put it in a variable — for example your own override — to keep it to yourself.
              </p>
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs text-muted-foreground">Client Authentication</Label>
            <div className="flex flex-wrap gap-1">
              {(['basic', 'body'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onPatch({ client_auth: mode })}
                  aria-pressed={clientAuth === mode}
                  disabled={disabled}
                  className={cn(TOGGLE_CLASS, clientAuth === mode ? TOGGLE_ON : TOGGLE_OFF)}
                >
                  {mode === 'basic' ? 'Basic Auth header' : 'In request body'}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs text-muted-foreground">Scope</Label>
            <VariableInput
              className={variableInputClass}
              placeholder="read write (optional)"
              value={config.scope ?? ''}
              onChange={(v) => onPatch({ scope: v || undefined })}
              suggestions={suggestions}
              chips={context === 'step'}
              aria-label="OAuth2 scope"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs text-muted-foreground">Token Variable</Label>
            <Input
              className={cn('text-xs font-mono', fieldClassName)}
              placeholder={DEFAULT_OAUTH2_TOKEN_VARIABLE}
              value={config.token_variable ?? ''}
              onChange={(e) => onPatch({ token_variable: e.target.value || undefined })}
              aria-label="OAuth2 token variable name"
              disabled={disabled}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs text-muted-foreground">Header Prefix</Label>
            <Input
              className={cn('text-xs font-mono', fieldClassName)}
              placeholder="Bearer"
              value={config.scheme ?? ''}
              onChange={(e) => onPatch({ scheme: e.target.value || undefined })}
              aria-label="OAuth2 header prefix"
              disabled={disabled}
            />
          </div>
        </>
      )}

      {showTokenControls && (
        <div className="flex flex-col gap-1.5">
          <Label className="text-xs text-muted-foreground">Access Token</Label>
          <p className="text-[11px] text-muted-foreground">
            {hasToken
              ? 'A token is stored'
              : isAuthCode
                ? context === 'step'
                  ? 'No token yet — use Get new token to sign in. It’s stored'
                  : 'No token yet — Send has you sign in, then stores it'
                : context === 'step'
                  ? 'No token yet — a Workflow Run fetches one (a step’s Send doesn’t), or use Get new token. It’s stored'
                  : 'No token yet — Send fetches one and stores it'}{' '}
            in your own override{' '}
            <code className="font-mono">{`{{${tokenVariable}}}`}</code>, visible only to you.
          </p>
          <div className="flex flex-wrap gap-1.5">
            <Button
              variant="outline"
              size="sm"
              className="h-7 px-2.5 text-xs gap-1.5"
              onClick={() => { void fetchToken(oauth2Config) }}
              disabled={isPending || disabled}
            >
              <KeyRound size={12} />
              {isPending ? 'Getting token…' : 'Get new token'}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2.5 text-xs gap-1.5 text-muted-foreground hover:text-foreground"
              onClick={() => { void clearToken(oauth2Config) }}
              disabled={!hasToken || isPending || disabled}
            >
              <Trash2 size={12} />
              Clear token
            </Button>
          </div>
          {showSignInNotice && <OAuth2SignInNotice />}
          {error && (
            <p role="alert" className="text-[11px] text-red-700 dark:text-red-400">{error}</p>
          )}
        </div>
      )}
    </div>
  )
}
