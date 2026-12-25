import { AlertTriangle, ChevronDown } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { VariableInput } from '@/features/request/components/VariableInput'
import { OAuth2AuthFields } from '@/features/request/components/OAuth2AuthFields'
import { MissingValueGuard, loneVariableKey } from '@/features/request/components/SharedSecretField'
import type { AuthConfig } from '@/lib/authInjector'
import { withoutBuiltins, type VariableSuggestion } from '@/hooks/useAllVariableSuggestions'
import type { EndpointAuthType } from '@/types/endpoint'

const PRIMARY_AUTH_TYPES: { value: EndpointAuthType; label: string }[] = [
  { value: 'none', label: 'No Auth' },
  { value: 'inherit', label: 'Inherit from Project' },
  { value: 'bearer', label: 'Bearer Token' },
]

// Long-tail auth types, collapsed behind a "More" overflow menu rather than rendered as
// flat equal-weight buttons — a Workflow step card already stacks method/URL/headers/
// body/assertions/extract-rules, and 4 such cards render at once, so the primary row
// stays within the ≤4-visible-options working-memory guideline (Phase 6.2 impeccable
// critique, cognitive-load finding). `AuthPanel.tsx`'s single-request Auth tab isn't
// repeated per-card the same way, so it keeps its original flat 5-button row unchanged.
const OVERFLOW_AUTH_TYPES: { value: EndpointAuthType; label: string }[] = [
  { value: 'basic', label: 'Basic Auth' },
  { value: 'api_key', label: 'API Key' },
  { value: 'oauth2', label: 'OAuth 2.0' },
]

interface StepAuthFieldsProps {
  authType: EndpointAuthType
  authConfig: AuthConfig | null
  onChange: (patch: { authType: EndpointAuthType; authConfig: AuthConfig | null }) => void
  suggestions: VariableSuggestion[]
  /** The Workflow's project — where **Get new token** stores an OAuth 2.0 token. */
  projectId: string
  /** What `inherit` sends, named like the endpoint's Auth tab (`Tenant API · Seller`); `null` while
   *  the project has one login. */
  inheritedLabel?: string | null
  /** A login is picked in **Run as**, so `inheritedLabel` names that login instead of the area's active one. */
  runAsPinned?: boolean
  disabled?: boolean
}

/**
 * Local, props-driven auth type selector + fields for a Scenario Step — mirrors
 * `AuthPanel`'s type-selector/field UX (Finding 11) without its `useUpdateEndpoint`
 * mutation coupling, since a step's auth is a value in the form's own `StepDraft`
 * state, not a persisted Endpoint record (same rationale as `StepHeaderRows` vs.
 * `HeadersEditor`). `'inherit'` means "use the active login of the endpoint's auth area"
 * (ADR 039), identical to what it means on an Endpoint — a step is not a live join to its source
 * Endpoint, so there is no separate "inherit from endpoint" value here; picking
 * an Endpoint instead snapshots its auth into these same fields at select-time.
 */

/** True when the value is a non-empty literal (no {{...}} placeholder). */
function isLiteralSecret(value: string | undefined): boolean {
  return value !== undefined && value !== '' && !value.includes('{{')
}

/** Amber warning marker shown beside a literal Bearer token or Basic password. */
function SharedSecretMarker() {
  const tooltipText = 'Saved in clear in this workflow, which the whole team can read. Use a {{variable}} instead.'
  return (
    <Tooltip>
      <TooltipTrigger
        className="inline-flex items-center gap-0.5 rounded-sm border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/30 px-1 text-[10px] font-sans text-amber-700 dark:text-amber-400 cursor-default"
        aria-label={'Shared: ' + tooltipText}
      >
        <AlertTriangle size={10} className="shrink-0" aria-hidden="true" />
        Shared
      </TooltipTrigger>
      <TooltipContent side="bottom" align="end" className="max-w-sm">
        {tooltipText}
      </TooltipContent>
    </Tooltip>
  )
}

export function StepAuthFields({ authType, authConfig, onChange, suggestions, projectId, inheritedLabel = null, runAsPinned = false, disabled }: StepAuthFieldsProps) {
  function setType(type: EndpointAuthType) {
    const isConfigurable = type === 'bearer' || type === 'basic' || type === 'api_key' || type === 'oauth2'
    onChange({
      authType: type,
      authConfig: isConfigurable ? { ...authConfig, type } : null,
    })
  }

  function patchConfig(update: Partial<AuthConfig>) {
    if (authType !== 'bearer' && authType !== 'basic' && authType !== 'api_key' && authType !== 'oauth2') return
    onChange({ authType, authConfig: { ...authConfig, ...update, type: authType } })
  }

  const overflowSelected = OVERFLOW_AUTH_TYPES.find((t) => t.value === authType)
  // A lone `{{variable}}` in the secret fields — the guard fetches variable lists only for these.
  const tokenKey = loneVariableKey(authConfig?.token ?? '')
  const passwordKey = loneVariableKey(authConfig?.password ?? '')

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap gap-2">
        {PRIMARY_AUTH_TYPES.map((t) => (
          <button
            key={t.value}
            type="button"
            onClick={() => setType(t.value)}
            aria-pressed={authType === t.value}
            className={`h-7 px-2 rounded text-[10px] font-medium border transition-colors ${
              authType === t.value
                ? 'bg-muted border-border text-foreground'
                : 'border-border/50 text-muted-foreground hover:text-foreground hover:border-border'
            }`}
            disabled={disabled}
          >
            {t.label}
          </button>
        ))}
        <DropdownMenu>
          <DropdownMenuTrigger
            className={`h-7 px-2 rounded text-[10px] font-medium border transition-colors inline-flex items-center gap-0.5 ${
              overflowSelected
                ? 'bg-muted border-border text-foreground'
                : 'border-border/50 text-muted-foreground hover:text-foreground hover:border-border'
            }`}
            disabled={disabled}
            aria-label="More auth types"
          >
            {overflowSelected?.label ?? 'More'}
            <ChevronDown size={10} />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="min-w-[140px]">
            {OVERFLOW_AUTH_TYPES.map((t) => (
              <DropdownMenuItem key={t.value} onClick={() => setType(t.value)} className="text-xs">
                {t.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {authType === 'bearer' && (
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-1">
              <Label className="text-[10px] text-muted-foreground">Token</Label>
              {isLiteralSecret(authConfig?.token) && <SharedSecretMarker />}
            </div>
            <VariableInput
              className="h-6 text-[11px]"
              placeholder="{{access_token}} or paste literal token"
              value={authConfig?.token ?? ''}
              onChange={(v) => patchConfig({ token: v || undefined })}
              suggestions={suggestions}
              chips
              aria-label="Bearer token"
            />
            {tokenKey !== null && (
              <MissingValueGuard projectId={projectId} varKey={tokenKey} suggestions={suggestions} />
            )}
          </div>
          <div className="flex flex-col gap-1">
            <Label className="text-[10px] text-muted-foreground">Scheme</Label>
            <Input
              className="h-6 text-[11px] font-mono"
              placeholder="Bearer"
              value={authConfig?.scheme ?? ''}
              onChange={(e) => patchConfig({ scheme: e.target.value || undefined })}
              aria-label="Bearer auth scheme"
              disabled={disabled}
            />
          </div>
        </div>
      )}

      {authType === 'basic' && (
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-col gap-1">
            <Label className="text-[10px] text-muted-foreground">Username</Label>
            <VariableInput
              className="h-6 text-[11px]"
              placeholder="{{username}} or literal value"
              value={authConfig?.username ?? ''}
              onChange={(v) => patchConfig({ username: v || undefined })}
              suggestions={suggestions}
              chips
              aria-label="Basic auth username"
            />
          </div>
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-1">
              <Label className="text-[10px] text-muted-foreground">Password</Label>
              {isLiteralSecret(authConfig?.password) && <SharedSecretMarker />}
            </div>
            <VariableInput
              className="h-6 text-[11px]"
              placeholder="{{password}} or literal value"
              value={authConfig?.password ?? ''}
              onChange={(v) => patchConfig({ password: v || undefined })}
              suggestions={suggestions}
              chips
              aria-label="Basic auth password"
            />
            {passwordKey !== null && (
              <MissingValueGuard projectId={projectId} varKey={passwordKey} suggestions={suggestions} />
            )}
          </div>
        </div>
      )}

      {authType === 'api_key' && (
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-col gap-1">
            <Label className="text-[10px] text-muted-foreground">Key Variable</Label>
            <VariableInput
              className="h-6 text-[11px]"
              placeholder="api_key"
              value={authConfig?.keyVariable ?? ''}
              onChange={(v) => patchConfig({ keyVariable: v || undefined })}
              suggestions={withoutBuiltins(suggestions)}
              chips
              aria-label="API key variable name"
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label className="text-[10px] text-muted-foreground">Send Via</Label>
            <div className="flex flex-wrap gap-1">
              {(['header', 'query'] as const).map((loc) => (
                <button
                  key={loc}
                  type="button"
                  onClick={() => patchConfig({ keyLocation: loc === 'header' ? undefined : loc })}
                  aria-pressed={(authConfig?.keyLocation ?? 'header') === loc}
                  className={`h-6 px-2 rounded text-[10px] font-medium border transition-colors ${
                    (authConfig?.keyLocation ?? 'header') === loc
                      ? 'bg-muted border-border text-foreground'
                      : 'border-border/50 text-muted-foreground hover:text-foreground hover:border-border'
                  }`}
                  disabled={disabled}
                >
                  {loc === 'header' ? 'Header' : 'Query Param'}
                </button>
              ))}
            </div>
          </div>
          {(authConfig?.keyLocation ?? 'header') === 'header' ? (
            <div className="flex flex-col gap-1">
              <Label className="text-[10px] text-muted-foreground">Header Name</Label>
              <VariableInput
                className="h-6 text-[11px]"
                placeholder="X-API-Key"
                value={authConfig?.keyHeader ?? ''}
                onChange={(v) => patchConfig({ keyHeader: v || undefined })}
                suggestions={suggestions}
                chips
                aria-label="API key header name"
              />
            </div>
          ) : (
            <div className="flex flex-col gap-1">
              <Label className="text-[10px] text-muted-foreground">Query Param Name</Label>
              <VariableInput
                className="h-6 text-[11px]"
                placeholder="api_key"
                value={authConfig?.keyParamName ?? ''}
                onChange={(v) => patchConfig({ keyParamName: v || undefined })}
                suggestions={suggestions}
                chips
                aria-label="API key query param name"
              />
            </div>
          )}
        </div>
      )}

      {authType === 'oauth2' && (
        <OAuth2AuthFields
          config={authConfig ?? { type: 'oauth2' }}
          onPatch={patchConfig}
          suggestions={suggestions}
          projectId={projectId}
          endpointId={null}
          fieldClassName="h-6 text-[11px]"
          context="step"
          disabled={disabled}
        />
      )}

      {authType === 'inherit' && (
        <p className="text-[10px] text-muted-foreground">
          {inheritedLabel
            ? runAsPinned
              ? <>Runs as <span className="font-medium text-foreground">{inheritedLabel}</span>, picked below, whichever login is active.</>
              : <>Inherits <span className="font-medium text-foreground">{inheritedLabel}</span>, the login this step&apos;s area sends, set in Project Settings → Auth.</>
            : "Uses the project's default auth configuration."}
        </p>
      )}
    </div>
  )
}
