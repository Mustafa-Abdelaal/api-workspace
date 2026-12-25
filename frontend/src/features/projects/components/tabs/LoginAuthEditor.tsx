import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useUpdateAuthLogin } from '@/features/projects/queries/useAuthAreas'
import { useAllVariableSuggestions, withoutBuiltins } from '@/hooks/useAllVariableSuggestions'
import { VariableInput } from '@/features/request/components/VariableInput'
import { OAuth2AuthFields } from '@/features/request/components/OAuth2AuthFields'
import { migrateAuthConfig } from '@/lib/authInjector'
import { toastSaveError } from '@/lib/toastError'
import { AUTH_LOGIN_TYPE_LABELS, loginAuthConfig } from '@/lib/authAreas'
import type { AuthConfig } from '@/lib/authInjector'
import type { AuthLogin, AuthLoginAuthType } from '@/types/authArea'
import type { Project } from '@/types/project'

const AUTH_TYPE_LABELS = AUTH_LOGIN_TYPE_LABELS

const FIELD_CLASS =
  'h-8 text-xs font-mono border border-input rounded-md px-2 bg-transparent transition-colors shadow-none max-w-xs'

interface LoginAuthEditorProps {
  project: Project
  login: AuthLogin
  canEdit: boolean
  /** The project's Default login, whose OAuth 2.0 token keeps `oauth2_access_token` (see `loginAuthConfig`). */
  isDefaultLogin: boolean
  /** Focus the Auth Type control on mount: the login was just added. */
  focusOnMount?: boolean
}

/** What a login sends (ADR 039 §1): any auth type an endpoint can have, the editor the project's
 *  Default Auth had. Saves the login's `auth_type` / `auth_config`. */
export function LoginAuthEditor({ project, login, canEdit, isDefaultLogin, focusOnMount = false }: LoginAuthEditorProps) {
  const savedType = login.auth_type
  const savedConfig = migrateAuthConfig(login.auth_config as AuthConfig | null, savedType)

  const [authType, setAuthType] = useState<AuthLoginAuthType>(savedType)
  const [config, setConfig] = useState<AuthConfig>(savedConfig)
  const updateLogin = useUpdateAuthLogin(project.id)
  const suggestions = useAllVariableSuggestions()

  const typeRef = useRef<HTMLButtonElement>(null)

  // Reseed only when another login, or a different saved auth, is shown: a rename or an automation
  // save refetches the login too, and must not wipe auth edits in progress.
  const savedKey = JSON.stringify([savedType, savedConfig])
  useEffect(() => {
    const [type, saved] = JSON.parse(savedKey) as [AuthLoginAuthType, AuthConfig]
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reseed when another login, or a newer save of this one, is shown
    setAuthType(type)
    setConfig(saved)
  }, [login.id, savedKey])

  useEffect(() => {
    if (focusOnMount) typeRef.current?.focus()
  }, [focusOnMount])

  const isDirty = authType !== savedType || JSON.stringify(config) !== JSON.stringify(savedConfig)

  function patch(update: Partial<AuthConfig>) {
    setConfig((c) => ({ ...c, ...update }))
  }

  // Where Send stores this login's OAuth 2.0 token when Token Variable is empty: the login's own
  // variable, so two logins never share one (ADR 039 §4). Shown, not saved.
  const oauth2Shown: AuthConfig = {
    ...config,
    token_variable: config.token_variable || loginAuthConfig({ ...login, auth_type: 'oauth2', auth_config: null }, isDefaultLogin)?.token_variable,
  }

  function handleSave() {
    updateLogin.mutate({
      id: login.id,
      payload: {
        auth_type: authType,
        auth_config: authType === 'none' ? null : ({ ...config, type: authType } as unknown as Record<string, string>),
      },
    }, {
      // The Save button only dims while saving; say when it landed (UX-settings-save-feedback).
      onSuccess: () => toast.success(`Auth for "${login.name}" saved`),
      onError: (error) => toastSaveError(error, `Auth for "${login.name}"`),
    })
  }

  if (!canEdit) {
    return (
      <div className="flex flex-col gap-3">
        <div>
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground mb-1">Sends</p>
          <p className="text-sm text-muted-foreground">{AUTH_TYPE_LABELS[savedType]}</p>
        </div>
        {savedType === 'oauth2' && (
          <OAuth2AuthFields
            config={oauth2Shown}
            onPatch={patch}
            suggestions={suggestions}
            projectId={project.id}
            endpointId={null}
            fieldClassName="h-8 max-w-xs"
            readOnly
          />
        )}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label className="text-xs text-muted-foreground">Auth Type</Label>
        <Select
          value={authType}
          onValueChange={(v) => {
            const next = v as AuthLoginAuthType
            setAuthType(next)
            // An empty Bearer token would fall back to {{token}}, the Default login's token: point it
            // at this login's own token variable instead (the Default login's is `token` already).
            if (next === 'bearer' && !config.token) patch({ token: `{{${login.token_variable_key}}}` })
          }}
          disabled={updateLogin.isPending}
        >
          <SelectTrigger ref={typeRef} className="h-8 text-xs max-w-xs" aria-label={`Auth type of ${login.name}`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.entries(AUTH_TYPE_LABELS) as [AuthLoginAuthType, string][]).map(([value, label]) => (
              <SelectItem key={value} value={value} className="text-xs">{label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {authType === 'bearer' && (
        <div className="flex flex-col gap-1.5">
          <Label className="text-xs text-muted-foreground">Token</Label>
          <VariableInput
            className={FIELD_CLASS}
            placeholder={`{{${login.token_variable_key}}} or paste literal token`}
            value={config.token ?? ''}
            onChange={(v) => patch({ token: v || undefined })}
            suggestions={suggestions}
            aria-label="Bearer token"
          />
          <p className="text-[11px] text-muted-foreground">
            Use <code className="font-mono">{'{{variable}}'}</code> to reference an environment variable, or paste a literal token.
          </p>
        </div>
      )}

      {authType === 'basic' && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs text-muted-foreground">Username</Label>
            <VariableInput
              className={FIELD_CLASS}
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
              className={FIELD_CLASS}
              placeholder="{{password}} or literal value"
              value={config.password ?? ''}
              onChange={(v) => patch({ password: v || undefined })}
              suggestions={suggestions}
              aria-label="Basic auth password"
            />
          </div>
        </div>
      )}

      {authType === 'api_key' && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs text-muted-foreground">Key Variable</Label>
            <VariableInput
              className={FIELD_CLASS}
              placeholder="api_key"
              value={config.keyVariable ?? ''}
              onChange={(v) => patch({ keyVariable: v || undefined })}
              suggestions={withoutBuiltins(suggestions)}
              aria-label="API key variable name"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs text-muted-foreground">Header Name</Label>
            <VariableInput
              className={FIELD_CLASS}
              placeholder="X-API-Key"
              value={config.keyHeader ?? ''}
              onChange={(v) => patch({ keyHeader: v || undefined })}
              suggestions={suggestions}
              aria-label="API key header name"
            />
          </div>
        </div>
      )}

      {authType === 'oauth2' && (
        <OAuth2AuthFields
          config={oauth2Shown}
          onPatch={patch}
          suggestions={suggestions}
          projectId={project.id}
          endpointId={null}
          fieldClassName="h-8 max-w-xs"
        />
      )}

      <div>
        <Button
          size="sm"
          className="h-7 px-3 text-xs"
          onClick={handleSave}
          disabled={!isDirty || updateLogin.isPending}
        >
          {updateLogin.isPending ? 'Saving…' : 'Save auth'}
        </Button>
      </div>
    </div>
  )
}
