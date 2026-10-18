import { useEffect, useState } from 'react'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { AlertTriangle, X } from 'lucide-react'
import { unwrapVariableKey } from '@/lib/interpolation'
import { useGoverningEnvironment } from '@/hooks/useGoverningEnvironment'
import { useEndpointList } from '@/features/endpoints/queries/useEndpointList'
import { useEnvironmentAuthConfig, useUpdateEnvironmentAuthConfig } from '@/features/variables/queries/useEnvironments'
import { useRefreshAuthToken } from '@/hooks/useRefreshAuthToken'
import { useAllVariableSuggestions } from '@/hooks/useAllVariableSuggestions'
import { VariableInput } from '@/features/request/components/VariableInput'
import { TokenPathPicker } from '@/features/variables/components/TokenPathPicker'
import { EndpointPicker } from '@/features/scenarios/components/EndpointPicker'
import type { Project } from '@/types/project'

interface LoginTokenAutomationSectionProps {
  project: Project
  canEdit: boolean
}

interface FormState {
  login_endpoint_id: string | null
  token_path: string
  username: string
  password: string
  username_field: string
  password_field: string
  token_variable_key: string
}

function formFromConfig(config: {
  login_endpoint_id: string | null
  token_path: string | null
  username: string | null
  password: string | null
  username_field: string
  password_field: string
  token_variable_key: string
} | undefined): FormState {
  return {
    login_endpoint_id: config?.login_endpoint_id ?? null,
    token_path: config?.token_path ?? '',
    username: config?.username ?? '',
    password: config?.password ?? '',
    username_field: config?.username_field ?? 'username',
    password_field: config?.password_field ?? 'password',
    token_variable_key: config?.token_variable_key ?? 'token',
  }
}

export function LoginTokenAutomationSection({ project, canEdit }: LoginTokenAutomationSectionProps) {
  // Resolved against this section's own `project`, not the raw global
  // `activeEnvironmentId` — otherwise opening Project Settings for Project B while
  // Project A's environment is globally active would read/write Project A's auth
  // config under Project B's UI (F-V3).
  const { environmentId: activeEnvironmentId } = useGoverningEnvironment(project.id)
  const suggestions = useAllVariableSuggestions()

  const { data: config, isLoading: isConfigLoading } = useEnvironmentAuthConfig(activeEnvironmentId)
  const { data: endpoints } = useEndpointList(project.id)
  const updateConfig = useUpdateEnvironmentAuthConfig(activeEnvironmentId)

  const [form, setForm] = useState<FormState>(() => formFromConfig(config))

  useEffect(() => {
    // Intentional setState in effect: activeEnvironmentId/config change means a
    // different environment's auth config is now active — same pattern AuthTab
    // already uses for project switches.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setForm(formFromConfig(config))
  }, [activeEnvironmentId, config])

  const selectedEndpoint = endpoints?.find((e) => e.id === form.login_endpoint_id) ?? null

  const { refresh, isPending: isRefreshing, error: refreshError } = useRefreshAuthToken({
    projectId: project.id,
    environmentId: activeEnvironmentId,
    projectBaseUrl: project.base_url ?? '',
    authConfig: config,
  })

  if (!activeEnvironmentId) {
    return (
      <div className="flex flex-col gap-1 pt-2 border-t border-border">
        <p className="text-[10px] uppercase tracking-wide text-muted-foreground mb-1">Login Token Automation</p>
        <p className="text-xs text-muted-foreground">No Environment selected — activate an environment to configure token automation.</p>
      </div>
    )
  }

  const isDirty = JSON.stringify(form) !== JSON.stringify(formFromConfig(config))

  function patch(update: Partial<FormState>) {
    setForm((f) => ({ ...f, ...update }))
  }

  function handleSave() {
    updateConfig.mutate({
      login_endpoint_id: form.login_endpoint_id,
      token_path: form.token_path || null,
      username: form.username || null,
      password: form.password || null,
      username_field: form.username_field.trim() || 'username',
      password_field: form.password_field.trim() || 'password',
      token_variable_key: unwrapVariableKey(form.token_variable_key) || 'token',
    })
  }

  // Sync deleted the login endpoint (ADR 037 §5): automation is off until someone picks another.
  const deletedLoginEndpoint = config?.login_endpoint_detached_from ?? null
  const deletedNote = deletedLoginEndpoint && !form.login_endpoint_id && (
    <p className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-400">
      <AlertTriangle size={12} className="mt-0.5 shrink-0" aria-hidden="true" />
      <span>
        Its login endpoint <span className="font-mono">{deletedLoginEndpoint}</span> was deleted by sync.
        {canEdit ? ' Pick another.' : ' Someone who can edit the project needs to pick another.'}
      </span>
    </p>
  )

  if (!canEdit) {
    return (
      <div className="flex flex-col gap-1 pt-2 border-t border-border">
        <p className="text-[10px] uppercase tracking-wide text-muted-foreground mb-1">Login Token Automation</p>
        {deletedNote || (
          <p className="text-sm text-muted-foreground">
            {selectedEndpoint ? `${selectedEndpoint.method} ${selectedEndpoint.path}` : 'No login endpoint configured'}
          </p>
        )}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4 pt-2 border-t border-border">
      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Login Token Automation</p>

      <div className="flex flex-col gap-1.5">
        <Label className="text-xs text-muted-foreground">Login Endpoint</Label>
        <div className="flex items-center gap-1.5 max-w-md">
          <EndpointPicker
            projectId={project.id}
            value={form.login_endpoint_id}
            onSelect={(endpoint) => patch({ login_endpoint_id: endpoint.id })}
            disabled={updateConfig.isPending || isConfigLoading}
            ariaLabel="Login Endpoint"
            className="flex-1 min-w-0"
            inputClassName="h-8"
          />
          {form.login_endpoint_id && (
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="h-8 w-8 shrink-0"
              onClick={() => patch({ login_endpoint_id: null })}
              disabled={updateConfig.isPending}
              aria-label="Clear login endpoint"
              title="Clear login endpoint"
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
        {deletedNote}
      </div>

      <div className="flex flex-col gap-1.5">
        <Label className="text-xs text-muted-foreground">Response Token Path</Label>
        <TokenPathPicker
          projectId={project.id}
          endpoint={selectedEndpoint ?? null}
          value={form.token_path}
          onChange={(path) => patch({ token_path: path })}
          disabled={updateConfig.isPending}
        />
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-1.5">
          <Label className="text-xs text-muted-foreground">Username</Label>
          <div className="flex items-center gap-1.5 max-w-xs">
            <VariableInput
              className="h-8 text-xs font-mono border border-input rounded-md px-2 bg-transparent transition-colors shadow-none flex-1 min-w-0"
              placeholder="Independent of the login endpoint's own body/params"
              value={form.username}
              onChange={(v) => patch({ username: v })}
              suggestions={suggestions}
              aria-label="Login username"
            />
            <Input
              className="h-8 w-28 shrink-0 text-xs font-mono"
              placeholder="username"
              value={form.username_field}
              onChange={(e) => patch({ username_field: e.target.value })}
              aria-label="JSON field name the username is sent as"
              title="JSON field name the login request sends this value as — some login endpoints expect email, name, or identifier instead of username"
            />
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label className="text-xs text-muted-foreground">Password</Label>
          <div className="flex items-center gap-1.5 max-w-xs">
            <VariableInput
              className="h-8 text-xs font-mono border border-input rounded-md px-2 bg-transparent transition-colors shadow-none flex-1 min-w-0"
              placeholder="Independent of the login endpoint's own body/params"
              value={form.password}
              onChange={(v) => patch({ password: v })}
              suggestions={suggestions}
              aria-label="Login password"
            />
            <Input
              className="h-8 w-28 shrink-0 text-xs font-mono"
              placeholder="password"
              value={form.password_field}
              onChange={(e) => patch({ password_field: e.target.value })}
              aria-label="JSON field name the password is sent as"
              title="JSON field name the login request sends this value as"
            />
          </div>
          <p className="text-[11px] text-muted-foreground">
            The field names on the right are the JSON body keys sent to the login endpoint — override
            them when it expects something other than <code className="font-mono">username</code>/
            <code className="font-mono">password</code> (e.g. <code className="font-mono">email</code>,{' '}
            <code className="font-mono">identifier</code>).
          </p>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label className="text-xs text-muted-foreground">Token Variable</Label>
          <VariableInput
            className="h-8 text-xs font-mono border border-input rounded-md px-2 bg-transparent transition-colors shadow-none max-w-xs"
            placeholder="token"
            value={form.token_variable_key}
            onChange={(v) => patch({ token_variable_key: v })}
            suggestions={suggestions}
            aria-label="Token variable key"
          />
          <p className="text-[11px] text-muted-foreground">
            Environment variable that Refresh Token writes into — reference it as{' '}
            <code className="font-mono">{`{{${unwrapVariableKey(form.token_variable_key) || 'token'}}}`}</code>.
          </p>
        </div>
      </div>

      {refreshError && (
        <p className="text-xs text-red-700 dark:text-red-400 leading-tight" role="alert">{refreshError}</p>
      )}

      <div className="flex items-center gap-2">
        <Button
          size="sm"
          className="h-7 px-3 text-xs"
          onClick={handleSave}
          disabled={!isDirty || updateConfig.isPending}
        >
          {updateConfig.isPending ? 'Saving…' : 'Save'}
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="h-7 px-3 text-xs"
          onClick={() => void refresh()}
          disabled={isDirty || isRefreshing || !config?.login_endpoint_id}
        >
          {isRefreshing ? 'Refreshing…' : 'Refresh Token'}
        </Button>
      </div>
    </div>
  )
}
