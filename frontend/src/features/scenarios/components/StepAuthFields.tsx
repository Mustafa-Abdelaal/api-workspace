import { Label } from '@/components/ui/label'
import { VariableInput } from '@/features/request/components/VariableInput'
import type { AuthConfig } from '@/lib/authInjector'
import type { VariableSuggestion } from '@/hooks/useAllVariableSuggestions'
import type { EndpointAuthType } from '@/types/endpoint'

const AUTH_TYPES: { value: EndpointAuthType; label: string }[] = [
  { value: 'none', label: 'No Auth' },
  { value: 'inherit', label: 'Inherit from Project' },
  { value: 'bearer', label: 'Bearer Token' },
  { value: 'basic', label: 'Basic Auth' },
  { value: 'api_key', label: 'API Key' },
]

interface StepAuthFieldsProps {
  authType: EndpointAuthType
  authConfig: AuthConfig | null
  onChange: (patch: { authType: EndpointAuthType; authConfig: AuthConfig | null }) => void
  suggestions: VariableSuggestion[]
  disabled?: boolean
}

/**
 * Local, props-driven auth type selector + fields for a Scenario Step — mirrors
 * `AuthPanel`'s type-selector/field UX (Finding 11) without its `useUpdateEndpoint`
 * mutation coupling, since a step's auth is a value in the form's own `StepDraft`
 * state, not a persisted Endpoint record (same rationale as `StepHeaderRows` vs.
 * `HeadersEditor`). `'inherit'` means "use the project's default auth", identical
 * to what it means on an Endpoint — a step is not a live join to its source
 * Endpoint, so there is no separate "inherit from endpoint" value here; picking
 * an Endpoint instead snapshots its auth into these same fields at select-time.
 */
export function StepAuthFields({ authType, authConfig, onChange, suggestions, disabled }: StepAuthFieldsProps) {
  function setType(type: EndpointAuthType) {
    const isConfigurable = type === 'bearer' || type === 'basic' || type === 'api_key'
    onChange({
      authType: type,
      authConfig: isConfigurable ? { ...authConfig, type } : null,
    })
  }

  function patchConfig(update: Partial<AuthConfig>) {
    if (authType !== 'bearer' && authType !== 'basic' && authType !== 'api_key') return
    onChange({ authType, authConfig: { ...authConfig, ...update, type: authType } })
  }

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap gap-1">
        {AUTH_TYPES.map((t) => (
          <button
            key={t.value}
            type="button"
            onClick={() => setType(t.value)}
            className={`h-6 px-2 rounded text-[10px] font-medium border transition-colors ${
              authType === t.value
                ? 'bg-muted border-border text-foreground'
                : 'border-border/50 text-muted-foreground hover:text-foreground hover:border-border'
            }`}
            disabled={disabled}
          >
            {t.label}
          </button>
        ))}
      </div>

      {authType === 'bearer' && (
        <div className="flex flex-col gap-1">
          <Label className="text-[10px] text-muted-foreground/60">Token</Label>
          <VariableInput
            className="h-6 text-[11px] font-mono border border-input rounded-md px-2 bg-transparent focus:outline-none focus:border-ring/60 transition-colors shadow-none focus-visible:ring-0"
            placeholder="{{access_token}} or paste literal token"
            value={authConfig?.token ?? ''}
            onChange={(v) => patchConfig({ token: v || undefined })}
            suggestions={suggestions}
            aria-label="Bearer token"
          />
        </div>
      )}

      {authType === 'basic' && (
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-col gap-1">
            <Label className="text-[10px] text-muted-foreground/60">Username</Label>
            <VariableInput
              className="h-6 text-[11px] font-mono border border-input rounded-md px-2 bg-transparent focus:outline-none focus:border-ring/60 transition-colors shadow-none focus-visible:ring-0"
              placeholder="{{username}} or literal value"
              value={authConfig?.username ?? ''}
              onChange={(v) => patchConfig({ username: v || undefined })}
              suggestions={suggestions}
              aria-label="Basic auth username"
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label className="text-[10px] text-muted-foreground/60">Password</Label>
            <VariableInput
              className="h-6 text-[11px] font-mono border border-input rounded-md px-2 bg-transparent focus:outline-none focus:border-ring/60 transition-colors shadow-none focus-visible:ring-0"
              placeholder="{{password}} or literal value"
              value={authConfig?.password ?? ''}
              onChange={(v) => patchConfig({ password: v || undefined })}
              suggestions={suggestions}
              aria-label="Basic auth password"
            />
          </div>
        </div>
      )}

      {authType === 'api_key' && (
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-col gap-1">
            <Label className="text-[10px] text-muted-foreground/60">Key Variable</Label>
            <VariableInput
              className="h-6 text-[11px] font-mono border border-input rounded-md px-2 bg-transparent focus:outline-none focus:border-ring/60 transition-colors shadow-none focus-visible:ring-0"
              placeholder="api_key"
              value={authConfig?.keyVariable ?? ''}
              onChange={(v) => patchConfig({ keyVariable: v || undefined })}
              suggestions={suggestions}
              aria-label="API key variable name"
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label className="text-[10px] text-muted-foreground/60">Header Name</Label>
            <VariableInput
              className="h-6 text-[11px] font-mono border border-input rounded-md px-2 bg-transparent focus:outline-none focus:border-ring/60 transition-colors shadow-none focus-visible:ring-0"
              placeholder="X-API-Key"
              value={authConfig?.keyHeader ?? ''}
              onChange={(v) => patchConfig({ keyHeader: v || undefined })}
              suggestions={suggestions}
              aria-label="API key header name"
            />
          </div>
        </div>
      )}

      {authType === 'inherit' && (
        <p className="text-[10px] text-muted-foreground/60">Uses the project's default auth configuration.</p>
      )}
    </div>
  )
}
