import { useEffect, useState } from 'react'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { AlertTriangle, X } from 'lucide-react'
import { toast } from 'sonner'
import { unwrapVariableKey } from '@/lib/interpolation'
import { useGoverningEnvironment } from '@/hooks/useGoverningEnvironment'
import { useEndpointList } from '@/features/endpoints/queries/useEndpointList'
import { useEnvironmentAuthConfig } from '@/features/variables/queries/useEnvironments'
import { useUpdateAuthLogin } from '@/features/projects/queries/useAuthAreas'
import { useRefreshAuthToken } from '@/hooks/useRefreshAuthToken'
import { useAllVariableSuggestions } from '@/hooks/useAllVariableSuggestions'
import { VariableInput } from '@/features/request/components/VariableInput'
import { TokenPathPicker } from '@/features/variables/components/TokenPathPicker'
import { EndpointPicker } from '@/features/scenarios/components/EndpointPicker'
import { toastSaveError } from '@/lib/toastError'
import type { AuthLogin } from '@/types/authArea'
import type { Project } from '@/types/project'

interface LoginTokenAutomationSectionProps {
  project: Project
  /** The login whose automation this edits (ADR 039 §1: ADR 016's fields live on each login). */
  login: AuthLogin
  canEdit: boolean
  /** Whether Send uses this login today: only the Default login until AUTH-AREAS-3, so only it
   *  logs in by itself and offers **Refresh Token**. */
  sendsToday: boolean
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

function formFromLogin(login: AuthLogin): FormState {
  return {
    login_endpoint_id: login.login_endpoint_id,
    token_path: login.token_path ?? '',
    username: login.username ?? '',
    password: login.password ?? '',
    username_field: login.username_field || 'username',
    password_field: login.password_field || 'password',
    token_variable_key: login.token_variable_key,
  }
}

/** What the section does, under its heading: nothing else on screen says it runs by itself
 *  (UX-token-automation-silent). Mirrors `useExecuteRequest` (any Send while the token is empty,
 *  one retry after a 401) and `useRunScenarioSuite` (before threads fire, only for runs that use
 *  it; no retry). */
function AutomationSummary({ tokenKey, configured, canRefresh }: { tokenKey: string; configured: boolean; canRefresh: boolean }) {
  return (
    <p className="text-[11px] text-muted-foreground">
      {configured ? 'Logs in for you' : 'Once you pick a login endpoint, Postboy logs in for you'} and saves the token
      in <code className="font-mono">{`{{${tokenKey}}}`}</code>: while it&apos;s empty, before you send a request or
      run a Workflow that uses it, and again when a sent request gets a 401 (a Workflow run offers Refresh token
      instead).
      {canRefresh && <>{' '}<span className="font-medium">Refresh Token</span> logs in now.</>}
    </p>
  )
}

/** Since ADR 039 one login setup serves every environment and every member, whichever environment is
 *  active while it's edited. */
function SharedSetupNote() {
  return (
    <p className="text-[11px] text-muted-foreground">
      One setup for every environment and everyone on the project. Put what differs (each environment&apos;s
      account, your own login) in <code className="font-mono">{'{{variables}}'}</code>.
    </p>
  )
}

export function LoginTokenAutomationSection({ project, login, canEdit, sendsToday }: LoginTokenAutomationSectionProps) {
  // Resolved against this section's own `project`, not the raw global
  // `activeEnvironmentId` — otherwise opening Project Settings for Project B while
  // Project A's environment is globally active would log in against Project A's
  // environment under Project B's UI (F-V3).
  const { environmentId: activeEnvironmentId, environment } = useGoverningEnvironment(project.id)
  const suggestions = useAllVariableSuggestions()

  // Refresh Token logs in exactly as Send does today: with the Default login, which the
  // environment's auth-config endpoint serves (ADR 039 §10). Other logins don't log in yet.
  const { data: sendConfig } = useEnvironmentAuthConfig(sendsToday ? activeEnvironmentId : null)
  const { data: endpoints } = useEndpointList(project.id)
  const updateLogin = useUpdateAuthLogin(project.id)

  const [form, setForm] = useState<FormState>(() => formFromLogin(login))

  // Reseed only when another login, or different saved automation values, are shown: a rename or
  // an auth save refetches the login too, and must not wipe automation edits in progress.
  const savedForm = JSON.stringify(formFromLogin(login))
  useEffect(() => {
    // Intentional setState in effect: another login, or a newer save of this one, is shown.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setForm(JSON.parse(savedForm) as FormState)
  }, [login.id, savedForm])

  const selectedEndpoint = endpoints?.find((e) => e.id === form.login_endpoint_id) ?? null

  const { refreshWithResult, isPending: isRefreshing, error: refreshError } = useRefreshAuthToken({
    projectId: project.id,
    environmentId: activeEnvironmentId,
    projectBaseUrl: project.base_url ?? '',
    authConfig: sendsToday ? sendConfig : null,
  })

  const isDirty = JSON.stringify(form) !== savedForm
  const savedTokenKey = unwrapVariableKey(login.token_variable_key) || 'token'

  function patch(update: Partial<FormState>) {
    setForm((f) => ({ ...f, ...update }))
  }

  function handleSave() {
    updateLogin.mutate({
      id: login.id,
      payload: {
        login_endpoint_id: form.login_endpoint_id,
        token_path: form.token_path || null,
        username: form.username || null,
        password: form.password || null,
        username_field: form.username_field.trim() || 'username',
        password_field: form.password_field.trim() || 'password',
        // Cleared keeps the saved name, so `{{token}}` references keep working.
        token_variable_key: unwrapVariableKey(form.token_variable_key) || savedTokenKey,
      },
    }, {
      // Named after the section that saves it (UX-settings-save-feedback).
      onSuccess: () => toast.success(`Login automation for "${login.name}" saved`),
      onError: (error) => toastSaveError(error, `Login automation for "${login.name}"`),
    })
  }

  async function handleRefresh() {
    // Errors render below the form (`refreshError`); success had no signal at all, and the token
    // can land in the user's own override, so the Project tab alone doesn't show it either.
    const result = await refreshWithResult()
    if (!result.ok) return
    const envName = environment?.name ?? 'this environment'
    toast.success(
      result.personal
        ? `Logged in. Your own {{${savedTokenKey}}} for ${envName} has a new token (only you use it).`
        : `Logged in. {{${savedTokenKey}}} for ${envName} has a new token.`,
    )
  }

  // Sync deleted the login endpoint (ADR 037 §5): automation is off until someone picks another.
  const deletedLoginEndpoint = login.login_endpoint_detached_from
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
        {sendsToday && selectedEndpoint && !deletedNote && <AutomationSummary tokenKey={savedTokenKey} configured canRefresh={false} />}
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
      <div className="flex flex-col gap-1">
        <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Login Token Automation</p>
        <SharedSetupNote />
        {sendsToday && (
          <AutomationSummary
            tokenKey={unwrapVariableKey(form.token_variable_key) || savedTokenKey}
            configured={!!form.login_endpoint_id}
            canRefresh
          />
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <Label className="text-xs text-muted-foreground">Login Endpoint</Label>
        <div className="flex items-center gap-1.5 max-w-md">
          <EndpointPicker
            projectId={project.id}
            value={form.login_endpoint_id}
            onSelect={(endpoint) => patch({ login_endpoint_id: endpoint.id })}
            disabled={updateLogin.isPending}
            ariaLabel="Login Endpoint"
            sharedOnly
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
              disabled={updateLogin.isPending}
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
          disabled={updateLogin.isPending}
        />
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-1.5">
          <Label className="text-xs text-muted-foreground">Username</Label>
          <div className="flex items-center gap-1.5 max-w-xs">
            <VariableInput
              className="h-8 text-xs font-mono border border-input rounded-md px-2 bg-transparent transition-colors shadow-none flex-1 min-w-0"
              placeholder="e.g. {{email}}"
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
              placeholder="e.g. {{password}}"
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
            Sent instead of the login endpoint&apos;s own body. The field names on the right are the JSON body
            keys sent to the login endpoint — override
            them when it expects something other than <code className="font-mono">username</code>/
            <code className="font-mono">password</code> (e.g. <code className="font-mono">email</code>,{' '}
            <code className="font-mono">identifier</code>).
          </p>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label className="text-xs text-muted-foreground">Token Variable</Label>
          <VariableInput
            className="h-8 text-xs font-mono border border-input rounded-md px-2 bg-transparent transition-colors shadow-none max-w-xs"
            placeholder={savedTokenKey}
            value={form.token_variable_key}
            onChange={(v) => patch({ token_variable_key: v })}
            suggestions={suggestions}
            aria-label="Token variable key"
          />
          <p className="text-[11px] text-muted-foreground">
            Variable this login saves its token in — reference it as{' '}
            <code className="font-mono">{`{{${unwrapVariableKey(form.token_variable_key) || savedTokenKey}}}`}</code>.
            Each login has its own.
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
          disabled={!isDirty || updateLogin.isPending}
        >
          {updateLogin.isPending ? 'Saving…' : 'Save login automation'}
        </Button>
        {sendsToday && (
          <Button
            size="sm"
            variant="outline"
            className="h-7 px-3 text-xs"
            onClick={() => void handleRefresh()}
            disabled={isDirty || isRefreshing || !sendConfig?.login_endpoint_id}
          >
            {isRefreshing ? 'Refreshing…' : 'Refresh Token'}
          </Button>
        )}
      </div>
      {sendsToday && !activeEnvironmentId && (
        <p className="text-[11px] text-muted-foreground">Pick an environment in the top bar to log in now with Refresh Token.</p>
      )}
    </div>
  )
}
