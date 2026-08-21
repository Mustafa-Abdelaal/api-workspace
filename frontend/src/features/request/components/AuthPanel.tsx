import { useEffect, useRef, useState } from 'react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useUIStore } from '@/lib/store'
import { useUpdateEndpoint } from '@/features/endpoints/queries/useEndpointMutations'
import { useAllVariableSuggestions } from '@/hooks/useAllVariableSuggestions'
import { VariableInput } from './VariableInput'
import type { Endpoint, EndpointAuthType } from '@/types/endpoint'
import { migrateAuthConfig } from '@/lib/authInjector'
import type { AuthConfig } from '@/lib/authInjector'

const AUTH_TYPES: { value: EndpointAuthType; label: string }[] = [
  { value: 'inherit', label: 'Inherit from Project' },
  { value: 'none',    label: 'No Auth' },
  { value: 'bearer',  label: 'Bearer Token' },
  { value: 'basic',   label: 'Basic Auth' },
  { value: 'api_key', label: 'API Key' },
]

interface AuthPanelProps {
  endpoint: Endpoint
  projectId: string
  tabId: string
}

export function AuthPanel({ endpoint, projectId, tabId }: AuthPanelProps) {
  const [authType, setAuthType] = useState<EndpointAuthType>(endpoint.auth_type)
  const [config, setConfig] = useState<AuthConfig>(() =>
    migrateAuthConfig(endpoint.auth_config, endpoint.auth_type as AuthConfig['type']),
  )
  const updateEndpoint = useUpdateEndpoint(projectId)
  const setSaveStatus = useUIStore((s) => s.setSaveStatus)
  const suggestions = useAllVariableSuggestions(projectId)

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
  }, [])

  // Debounced autosave, matching ParamsEditor/HeadersEditor — replaces the previous
  // explicit "Save Auth" button so all four endpoint-persisting editors agree on one
  // save model (2026-08-20 UX audit P2-2).
  function scheduleSave(nextType: EndpointAuthType, nextConfig: AuthConfig) {
    setSaveStatus(tabId, 'unsaved')
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    saveTimerRef.current = setTimeout(() => {
      setSaveStatus(tabId, 'saving')
      updateEndpoint.mutate(
        {
          id: endpoint.id,
          payload: {
            auth_type: nextType,
            auth_config: nextType === 'none' || nextType === 'inherit'
              ? null
              : { ...nextConfig, type: nextType as AuthConfig['type'] },
          },
        },
        {
          onSuccess: () => setSaveStatus(tabId, 'saved'),
          onError: () => setSaveStatus(tabId, 'unsaved'),
        },
      )
    }, 500)
  }

  function handleTypeChange(nextType: EndpointAuthType) {
    setAuthType(nextType)
    scheduleSave(nextType, config)
  }

  function patch(update: Partial<AuthConfig>) {
    setConfig((c) => {
      const next = { ...c, ...update }
      scheduleSave(authType, next)
      return next
    })
  }

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <div className="flex flex-col gap-4 p-3 flex-1 overflow-y-auto min-h-0">
      {/* Auth type selector */}
      <div className="flex flex-col gap-1.5">
        <Label className="text-xs text-muted-foreground">Auth Type</Label>
        <div className="flex flex-wrap gap-1">
          {AUTH_TYPES.map((t) => (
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
          <VariableInput
            className="h-7 text-xs font-mono border border-input rounded-md px-2 bg-transparent focus:outline-none focus:border-ring/60 transition-colors shadow-none focus-visible:ring-0"
            placeholder="{{access_token}} or paste literal token"
            value={config.token ?? ''}
            onChange={(v) => patch({ token: v || undefined })}
            suggestions={suggestions}
            aria-label="Bearer token"
          />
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
              className="h-7 text-xs font-mono border border-input rounded-md px-2 bg-transparent focus:outline-none focus:border-ring/60 transition-colors shadow-none focus-visible:ring-0"
              placeholder="{{username}} or literal value"
              value={config.username ?? ''}
              onChange={(v) => patch({ username: v || undefined })}
              suggestions={suggestions}
              aria-label="Basic auth username"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs text-muted-foreground">Password</Label>
            <VariableInput
              className="h-7 text-xs font-mono border border-input rounded-md px-2 bg-transparent focus:outline-none focus:border-ring/60 transition-colors shadow-none focus-visible:ring-0"
              placeholder="{{password}} or literal value"
              value={config.password ?? ''}
              onChange={(v) => patch({ password: v || undefined })}
              suggestions={suggestions}
              aria-label="Basic auth password"
            />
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
              className="h-7 text-xs font-mono border border-input rounded-md px-2 bg-transparent focus:outline-none focus:border-ring/60 transition-colors shadow-none focus-visible:ring-0"
              placeholder="api_key"
              value={config.keyVariable ?? ''}
              onChange={(v) => patch({ keyVariable: v || undefined })}
              suggestions={suggestions}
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
                className="h-7 text-xs font-mono border border-input rounded-md px-2 bg-transparent focus:outline-none focus:border-ring/60 transition-colors shadow-none focus-visible:ring-0"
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
                className="h-7 text-xs font-mono border border-input rounded-md px-2 bg-transparent focus:outline-none focus:border-ring/60 transition-colors shadow-none focus-visible:ring-0"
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

      {authType === 'inherit' && (
        <p className="text-xs text-muted-foreground">
          Auth settings are inherited from the project's default configuration.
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
