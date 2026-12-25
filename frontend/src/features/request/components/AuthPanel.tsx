import { useUIStore } from '@/lib/store'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { AlertTriangle } from 'lucide-react'
import { useAllVariableSuggestions, withoutBuiltins } from '@/hooks/useAllVariableSuggestions'
import { VariableInput } from './VariableInput'
import { SharedSecretField } from './SharedSecretField'
import { TabSecretField } from './TabSecretField'
import { OAuth2AuthFields } from './OAuth2AuthFields'
import { InheritedLoginMenu } from './InheritedLoginMenu'
import type { Endpoint, EndpointAuthType } from '@/types/endpoint'
import { migrateAuthConfig } from '@/lib/authInjector'
import type { AuthConfig } from '@/lib/authInjector'

const AUTH_TYPES: { value: EndpointAuthType; label: string }[] = [
  { value: 'inherit', label: 'Inherit from Project' },
  { value: 'none',    label: 'No Auth' },
  { value: 'bearer',  label: 'Bearer Token' },
  { value: 'basic',   label: 'Basic Auth' },
  { value: 'api_key', label: 'API Key' },
  { value: 'oauth2',  label: 'OAuth 2.0' },
]

interface AuthPanelProps {
  /** The endpoint whose auth is edited; `null` for the Scratchpad, which has none (its auth starts at No Auth). */
  endpoint: Endpoint | null
  projectId: string
  tabId: string
  /** True when this tab's Base URL toggle is off (URLBar) — no auth is actually sent
   * with this request regardless of the config below, since a different host makes
   * this project's auth helper meaningless. The config here still edits (and Save
   * still persists) the endpoint's real Auth settings for when the toggle is back on. */
  baseUrlDisabled?: boolean
  /** The auth type `inherit` resolves to here (the active login of the endpoint's area), named in
   *  the "inherited" line when known. */
  projectDefaultAuthType?: EndpointAuthType | null
  /** `Tenant API · Seller`: the area and login `inherit` sends, once the project has more than one
   *  login (ADR 039 §6). */
  inheritedLabel?: string | null
  /** The area behind `inheritedLabel`; with it the name is a menu to switch that area's login. */
  inheritedAreaId?: string | null
  /** Only these auth types are offered (a History tab's own token has no use for Inherit or No Auth). */
  allowedTypes?: EndpointAuthType[]
  /** `false` when the panel edits a tab-only token that is never saved on the endpoint
   *  (the quick request's Auth, a History tab's own token): a literal is masked while typing
   *  with a Show button (`TabSecretField`), without the shared-value marker and the Move to my
   *  variable action. Defaults to true. */
  savesToEndpoint?: boolean
}

export function AuthPanel({ endpoint, projectId, tabId, baseUrlDisabled = false, projectDefaultAuthType, inheritedLabel: inheritedFrom = null, inheritedAreaId = null, allowedTypes, savesToEndpoint = true }: AuthPanelProps) {
  // Seeded by RequestPanel's initDraft at tab-open (2026-08-30 auto-save removal) —
  // lifted out of local state (unlike the pre-existing pattern this replaced) so an
  // edit survives switching away from the Auth sub-tab, which unmounts this component,
  // before a manual Save persists it.
  const authDraft = useUIStore((s) => s.authDrafts[tabId])
  const setAuthDraft = useUIStore((s) => s.setAuthDraft)
  const openTab = useUIStore((s) => s.openTab)
  const setProjectSettingsSubTab = useUIStore((s) => s.setProjectSettingsSubTab)
  const suggestions = useAllVariableSuggestions(projectId)

  const authType: EndpointAuthType = authDraft?.authType ?? endpoint?.auth_type ?? 'none'
  const config = authDraft?.config ?? migrateAuthConfig(endpoint?.auth_config ?? null, authType as AuthConfig['type'])

  function handleTypeChange(nextType: EndpointAuthType) {
    setAuthDraft(tabId, nextType, config)
  }

  function patch(update: Partial<AuthConfig>) {
    setAuthDraft(tabId, authType, { ...config, ...update })
  }

  const inheritedLabel = projectDefaultAuthType
    ? AUTH_TYPES.find((t) => t.value === (projectDefaultAuthType === 'inherit' ? 'none' : projectDefaultAuthType))?.label
    : undefined

  // The inherited auth lives in Project Settings, which otherwise opens only from the sidebar
  // gear (UX-settings-entry-hidden).
  function openProjectAuthSettings() {
    setProjectSettingsSubTab(projectId, 'auth')
    openTab({ type: 'project', id: projectId, endpointId: '', projectId })
  }

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <div className="flex flex-col gap-4 p-3 flex-1 overflow-y-auto min-h-0">
      {baseUrlDisabled && (
        <div className="flex items-start gap-2 rounded-sm border border-amber-600/40 bg-amber-600/10 px-2.5 py-2 dark:border-amber-400/40 dark:bg-amber-400/10">
          <AlertTriangle size={13} className="mt-0.5 shrink-0 text-amber-700 dark:text-amber-400" />
          <p className="text-xs text-amber-700 dark:text-amber-400">
            Base URL is off for this request — no auth will be sent, regardless of the
            config below. Turn the Base URL chip back on in the URL bar to re-enable it.
          </p>
        </div>
      )}
      {/* Auth type selector */}
      <div className="flex flex-col gap-1.5">
        <Label className="text-xs text-muted-foreground">Auth Type</Label>
        <div className="flex flex-wrap gap-1">
          {AUTH_TYPES.filter((t) => !allowedTypes || allowedTypes.includes(t.value)).map((t) => (
            <button
              key={t.value}
              onClick={() => handleTypeChange(t.value)}
              aria-pressed={authType === t.value}
              className={`h-7 px-2.5 rounded text-xs font-medium border transition-colors ${
                authType === t.value
                  ? 'bg-muted border-border text-foreground'
                  : 'border-border/50 text-muted-foreground hover:text-foreground hover:border-border'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Bearer Token */}
      {authType === 'bearer' && (
        <div className="flex flex-col gap-1.5">
          <Label className="text-xs text-muted-foreground">Token</Label>
          {savesToEndpoint ? (
            <SharedSecretField
              key={tabId}
              projectId={projectId}
              value={config.token ?? ''}
              onChange={(v) => patch({ token: v || undefined })}
              suggestions={suggestions}
              label="Bearer token"
              nameBase="bearer_token"
              placeholder="{{access_token}} or paste literal token"
              className="h-7 text-xs font-mono border border-input rounded-md px-2 bg-transparent transition-colors shadow-none"
            />
          ) : (
            <TabSecretField
              key={tabId}
              className="h-7 text-xs font-mono border border-input rounded-md px-2 bg-transparent transition-colors shadow-none"
              placeholder="{{access_token}} or paste literal token"
              value={config.token ?? ''}
              onChange={(v) => patch({ token: v || undefined })}
              suggestions={suggestions}
              label="Bearer token"
            />
          )}
          <p className="text-[10px] text-muted-foreground">
            Appends <code className="font-mono">Authorization: Bearer &lt;value&gt;</code> to every request. Use <code className="font-mono">{'{{variable}}'}</code> to reference an environment variable.
          </p>
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs text-muted-foreground">Scheme</Label>
            <Input
              className="h-7 text-xs font-mono"
              placeholder="Bearer"
              value={config.scheme ?? ''}
              onChange={(e) => patch({ scheme: e.target.value || undefined })}
              aria-label="Bearer auth scheme"
            />
            <p className="text-[10px] text-muted-foreground">
              Prefix sent before the token (e.g. <code className="font-mono">Token</code>, <code className="font-mono">ApiKey</code>). Defaults to <code className="font-mono">Bearer</code>.
            </p>
          </div>
        </div>
      )}

      {/* Basic Auth */}
      {authType === 'basic' && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs text-muted-foreground">Username</Label>
            <VariableInput
              className="h-7 text-xs font-mono border border-input rounded-md px-2 bg-transparent transition-colors shadow-none"
              placeholder="{{username}} or literal value"
              value={config.username ?? ''}
              onChange={(v) => patch({ username: v || undefined })}
              suggestions={suggestions}
              aria-label="Basic auth username"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs text-muted-foreground">Password</Label>
            {savesToEndpoint ? (
              <SharedSecretField
                key={tabId}
                projectId={projectId}
                value={config.password ?? ''}
                onChange={(v) => patch({ password: v || undefined })}
                suggestions={suggestions}
                label="Basic auth password"
                nameBase="basic_password"
                placeholder="{{password}} or literal value"
                className="h-7 text-xs font-mono border border-input rounded-md px-2 bg-transparent transition-colors shadow-none"
              />
            ) : (
              <TabSecretField
                key={tabId}
                className="h-7 text-xs font-mono border border-input rounded-md px-2 bg-transparent transition-colors shadow-none"
                placeholder="{{password}} or literal value"
                value={config.password ?? ''}
                onChange={(v) => patch({ password: v || undefined })}
                suggestions={suggestions}
                label="Basic auth password"
              />
            )}
          </div>
          <p className="text-[10px] text-muted-foreground">
            Base64-encodes username:password and sends as <code className="font-mono">Authorization: Basic &lt;encoded&gt;</code>.
          </p>
        </div>
      )}

      {/* API Key */}
      {authType === 'api_key' && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs text-muted-foreground">Key Variable</Label>
            <VariableInput
              className="h-7 text-xs font-mono border border-input rounded-md px-2 bg-transparent transition-colors shadow-none"
              placeholder="api_key"
              value={config.keyVariable ?? ''}
              onChange={(v) => patch({ keyVariable: v || undefined })}
              suggestions={withoutBuiltins(suggestions)}
              aria-label="API key variable name"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs text-muted-foreground">Send Via</Label>
            <div className="flex flex-wrap gap-1">
              {(['header', 'query'] as const).map((loc) => (
                <button
                  key={loc}
                  onClick={() => patch({ keyLocation: loc === 'header' ? undefined : loc })}
                  aria-pressed={(config.keyLocation ?? 'header') === loc}
                  className={`h-7 px-2.5 rounded text-xs font-medium border transition-colors ${
                    (config.keyLocation ?? 'header') === loc
                      ? 'bg-muted border-border text-foreground'
                      : 'border-border/50 text-muted-foreground hover:text-foreground hover:border-border'
                  }`}
                >
                  {loc === 'header' ? 'Header' : 'Query Param'}
                </button>
              ))}
            </div>
          </div>
          {(config.keyLocation ?? 'header') === 'header' ? (
            <div className="flex flex-col gap-1.5">
              <Label className="text-xs text-muted-foreground">Header Name</Label>
              <VariableInput
                className="h-7 text-xs font-mono border border-input rounded-md px-2 bg-transparent transition-colors shadow-none"
                placeholder="X-API-Key"
                value={config.keyHeader ?? ''}
                onChange={(v) => patch({ keyHeader: v || undefined })}
                suggestions={suggestions}
                aria-label="API key header name"
              />
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              <Label className="text-xs text-muted-foreground">Query Param Name</Label>
              <VariableInput
                className="h-7 text-xs font-mono border border-input rounded-md px-2 bg-transparent transition-colors shadow-none"
                placeholder="api_key"
                value={config.keyParamName ?? ''}
                onChange={(v) => patch({ keyParamName: v || undefined })}
                suggestions={suggestions}
                aria-label="API key query param name"
              />
            </div>
          )}
        </div>
      )}

      {authType === 'oauth2' && (
        <OAuth2AuthFields
          config={config}
          onPatch={patch}
          suggestions={suggestions}
          projectId={projectId}
          endpointId={endpoint?.id ?? null}
          fieldClassName="h-7"
          showSignInNotice={false}
        />
      )}

      {authType === 'inherit' && (
        <p className="text-xs text-muted-foreground">
          {inheritedFrom ? (
            <>
              Inherits{' '}
              {inheritedAreaId
                ? <InheritedLoginMenu projectId={projectId} areaId={inheritedAreaId} label={inheritedFrom} />
                : <span className="font-medium text-foreground">{inheritedFrom}</span>}
              {inheritedLabel ? ` (${inheritedLabel})` : ''}, your active login for this endpoint, set in{' '}
            </>
          ) : (
            <>
              Auth settings are inherited from the project&apos;s default auth
              {inheritedLabel ? ` (${inheritedLabel})` : ''}, set in{' '}
            </>
          )}
          <button
            type="button"
            className="underline underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
            onClick={openProjectAuthSettings}
          >
            Project Settings → Auth
          </button>
          .
        </p>
      )}

      {authType === 'none' && (
        <p className="text-xs text-muted-foreground">
          No authentication headers will be sent with this request.
        </p>
      )}
      </div>
    </div>
  )
}
