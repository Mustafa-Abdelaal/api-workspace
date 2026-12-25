import { useEffect, useState, type ReactNode } from 'react'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { AlertTriangle, ChevronRight, Plus, X } from 'lucide-react'
import { toast } from 'sonner'
import { unwrapVariableKey } from '@/lib/interpolation'
import { useGoverningEnvironment } from '@/hooks/useGoverningEnvironment'
import { useEndpointList } from '@/features/endpoints/queries/useEndpointList'
import { useUpdateAuthLogin } from '@/features/projects/queries/useAuthAreas'
import { useRefreshAuthToken } from '@/hooks/useRefreshAuthToken'
import { useAllVariableSuggestions, withoutBuiltins } from '@/hooks/useAllVariableSuggestions'
import { VariableInput } from '@/features/request/components/VariableInput'
import { TokenPathPicker } from '@/features/variables/components/TokenPathPicker'
import { EndpointPicker } from '@/features/scenarios/components/EndpointPicker'
import { toastSaveError } from '@/lib/toastError'
import { cn } from '@/lib/utils'
import { InfoTip } from '@/components/InfoTip'
import type { AuthLogin, LoginExtraField } from '@/types/authArea'
import type { Project } from '@/types/project'

/** The server accepts at most this many extra body fields per login. */
const MAX_EXTRA_FIELDS = 20

interface LoginTokenAutomationSectionProps {
  project: Project
  /** The login whose automation this edits (ADR 039 §1: ADR 016's fields live on each login). */
  login: AuthLogin
  canEdit: boolean
}

interface FormState {
  login_endpoint_id: string | null
  token_path: string
  username: string
  password: string
  username_field: string
  password_field: string
  extra_fields: LoginExtraField[]
  token_variable_key: string
}

/** The rows that will be saved: a row without a key is an empty row, not a field. */
function filledExtraFields(rows: LoginExtraField[]): LoginExtraField[] {
  return rows.map((r) => ({ key: r.key.trim(), value: r.value })).filter((r) => r.key !== '')
}

/** What is wrong with the extra fields, in words (the server refuses the same cases): a key that
 *  repeats, or is the username or password field name, would overwrite another value in the body. */
function extraFieldsProblem(form: FormState): string | null {
  const reserved = [form.username_field.trim() || 'username', form.password_field.trim() || 'password']
  const seen: string[] = []
  for (const { key } of filledExtraFields(form.extra_fields)) {
    if (reserved.includes(key)) return `"${key}" is already the username or password field name. Use another name.`
    if (seen.includes(key)) return `"${key}" is listed twice. Each extra field needs its own name.`
    seen.push(key)
  }
  return null
}

function formFromLogin(login: AuthLogin): FormState {
  return {
    login_endpoint_id: login.login_endpoint_id,
    token_path: login.token_path ?? '',
    username: login.username ?? '',
    password: login.password ?? '',
    username_field: login.username_field || 'username',
    password_field: login.password_field || 'password',
    extra_fields: (login.extra_fields ?? []).map((f) => ({ key: f.key, value: f.value })),
    token_variable_key: login.token_variable_key,
  }
}

/** What the section does, in the tooltip of its info icon: nothing else on screen says it runs by itself
 *  (UX-token-automation-silent). Mirrors `useExecuteRequest` (any Send while the token is empty,
 *  one retry after a 401) and `useRunScenarioSuite` (before threads fire, only for runs that use
 *  it; no retry). */
function AutomationSummary({ tokenKey, configured, canRefresh }: { tokenKey: string; configured: boolean; canRefresh: boolean }) {
  return (
    <>
      <p>
        <span className="font-medium">Login Token Automation:</span>{' '}
        {configured ? 'Logs in for you' : 'Once you pick a login endpoint, Postboy logs in for you'} when its area sends
        this login: before a request or Workflow run that needs the token while it&apos;s empty, and again after a 401 (a
        Workflow run offers Refresh token instead). The token goes to your own{' '}
        <code className="font-mono">{`{{${tokenKey}}}`}</code> for the active environment; only you use it.
        {canRefresh && <>{' '}<span className="font-medium">Refresh Token</span> logs in now.</>}
      </p>
      {/* Since ADR 039 one login setup serves every environment and every member. */}
      <p className="mt-1.5">
        One setup for every environment and everyone on the project. Put what differs (each environment&apos;s
        account, your own login) in <code className="font-mono">{'{{variables}}'}</code>.
      </p>
    </>
  )
}

/** A field label with its explanation in an info tooltip. */
function FieldLabel({ children, tip }: { children: string; tip?: ReactNode }) {
  return (
    <div className="flex items-center gap-0.5">
      <Label className="text-xs text-muted-foreground">{children}</Label>
      {tip && <InfoTip label={children.toLowerCase()}>{tip}</InfoTip>}
    </div>
  )
}

export function LoginTokenAutomationSection({ project, login, canEdit }: LoginTokenAutomationSectionProps) {
  // Resolved against this section's own `project`, not the raw global
  // `activeEnvironmentId` — otherwise opening Project Settings for Project B while
  // Project A's environment is globally active would log in against Project A's
  // environment under Project B's UI (F-V3).
  const { environmentId: activeEnvironmentId, environment } = useGoverningEnvironment(project.id)
  const suggestions = useAllVariableSuggestions()

  const { data: endpoints } = useEndpointList(project.id)
  const updateLogin = useUpdateAuthLogin(project.id)

  const [form, setForm] = useState<FormState>(() => formFromLogin(login))
  // null: the user hasn't toggled it, so it opens by itself only while something needs attention.
  const [userOpen, setUserOpen] = useState<boolean | null>(null)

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
    // Refresh Token logs in with this login as saved, exactly as Send does (ADR 039).
    authConfig: login,
  })

  // Compared as Save would send it: a blank extra-field row is never saved, so it must not keep the
  // form "unsaved" (and Refresh Token disabled) after a successful save.
  const isDirty = JSON.stringify({ ...form, extra_fields: filledExtraFields(form.extra_fields) })
    !== JSON.stringify({ ...formFromLogin(login), extra_fields: filledExtraFields(login.extra_fields ?? []) })
  const savedTokenKey = unwrapVariableKey(login.token_variable_key) || 'token'
  const extraProblem = extraFieldsProblem(form)

  function patch(update: Partial<FormState>) {
    setForm((f) => ({ ...f, ...update }))
  }

  function patchExtra(index: number, update: Partial<LoginExtraField>) {
    setForm((f) => ({ ...f, extra_fields: f.extra_fields.map((row, i) => (i === index ? { ...row, ...update } : row)) }))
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
        extra_fields: filledExtraFields(form.extra_fields),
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
    // A login's token always goes to the person's own override (ADR 039 §4).
    const envName = environment?.name ?? 'this environment'
    toast.success(`Logged in. Your own {{${savedTokenKey}}} for ${envName} has a new token (only you use it).`)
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

  const tip = (
    <AutomationSummary tokenKey={unwrapVariableKey(form.token_variable_key) || savedTokenKey} configured={!!form.login_endpoint_id} canRefresh={canEdit} />
  )
  const heading = (
    <>
      <span className="font-medium">Log in automatically</span>
      <InfoTip label="log in automatically">{tip}</InfoTip>
    </>
  )

  if (!canEdit) {
    return (
      <div className="flex flex-col gap-1 pt-2 border-t border-border">
        <div className="flex items-center gap-1 text-xs">{heading}</div>
        {deletedNote || (
          <p className="text-sm text-muted-foreground">
            {selectedEndpoint ? `${selectedEndpoint.method} ${selectedEndpoint.path}` : 'No login endpoint configured'}
          </p>
        )}
      </div>
    )
  }

  // A closed section opens by itself while the login endpoint it needs was deleted by sync: a
  // closed section must never hide a problem. (A failed Refresh Token is shown where it was clicked.)
  // Judged on the saved login, not the form: picking another endpoint mid-edit must not shut it.
  const open = userOpen ?? !!(login.login_endpoint_detached_from && !login.login_endpoint_id)
  const panelId = `login-automation-${login.id}`
  const savedEndpoint = endpoints?.find((e) => e.id === login.login_endpoint_id) ?? null

  return (
    <div className="flex flex-col gap-3 pt-2 border-t border-border">
      <div className="flex items-center gap-1 text-xs">
        <button
          type="button"
          className="flex min-w-0 items-center gap-1.5 h-6 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => setUserOpen(!open)}
          aria-expanded={open}
          aria-controls={panelId}
        >
          <ChevronRight size={12} className={cn('shrink-0 text-muted-foreground transition-transform', open && 'rotate-90')} aria-hidden="true" />
          <span className="font-medium">Log in automatically</span>
          <span className="truncate font-mono text-[11px] text-muted-foreground">
            {savedEndpoint ? `${savedEndpoint.method} ${savedEndpoint.path}` : !login.login_endpoint_id ? 'Off' : ''}
          </span>
        </button>
        <InfoTip label="log in automatically">{tip}</InfoTip>
      </div>

      {/* Kept mounted while closed, so closing it never drops unsaved edits. */}
      <div id={panelId} hidden={!open} className="flex flex-col gap-3">
        <div className="flex flex-col gap-1.5">
          <FieldLabel>Login endpoint</FieldLabel>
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
          <FieldLabel>Token path</FieldLabel>
          <TokenPathPicker
            projectId={project.id}
            endpoint={selectedEndpoint ?? null}
            value={form.token_path}
            onChange={(path) => patch({ token_path: path })}
            disabled={updateLogin.isPending}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <FieldLabel
            tip={
              <>
                Sent instead of the login endpoint&apos;s own body. The field names on the right are the JSON body
                keys sent to the login endpoint: override them when it expects something other than{' '}
                <code className="font-mono">username</code>/<code className="font-mono">password</code> (e.g.{' '}
                <code className="font-mono">email</code>, <code className="font-mono">identifier</code>).
              </>
            }
          >
            Username
          </FieldLabel>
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
          <FieldLabel>Password</FieldLabel>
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
        </div>
        <div className="flex flex-col gap-1.5">
          <FieldLabel
            tip={
              <>
                Fixed fields sent in the login request&apos;s body next to the username and password, for a login
                endpoint that also needs one (e.g. <code className="font-mono">device_name</code>). A value can use{' '}
                <code className="font-mono">{'{{variables}}'}</code>. Put a secret in a variable, not here.
              </>
            }
          >
            Extra body fields
          </FieldLabel>
          {form.extra_fields.map((row, index) => (
            <div key={index} className="flex items-center gap-1.5 max-w-md">
              <Input
                className="h-8 w-36 shrink-0 text-xs font-mono"
                placeholder="field name"
                value={row.key}
                onChange={(e) => patchExtra(index, { key: e.target.value })}
                aria-label={`Extra field ${index + 1} name`}
              />
              <VariableInput
                className="h-8 text-xs font-mono border border-input rounded-md px-2 bg-transparent transition-colors shadow-none flex-1 min-w-0"
                placeholder="value, e.g. postboy"
                value={row.value}
                onChange={(v) => patchExtra(index, { value: v })}
                suggestions={suggestions}
                aria-label={`Extra field ${index + 1} value`}
              />
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="h-8 w-8 shrink-0"
                onClick={() => patch({ extra_fields: form.extra_fields.filter((_, i) => i !== index) })}
                aria-label={`Remove extra field ${index + 1}`}
                title="Remove extra field"
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </div>
          ))}
          {extraProblem && (
            <p className="text-xs text-red-700 dark:text-red-400 leading-tight" role="alert">{extraProblem}</p>
          )}
          {form.extra_fields.length < MAX_EXTRA_FIELDS && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 w-fit gap-1 px-2 text-xs"
              onClick={() => patch({ extra_fields: [...form.extra_fields, { key: '', value: '' }] })}
            >
              <Plus size={12} aria-hidden="true" />
              Add field
            </Button>
          )}
        </div>
        <div className="flex flex-col gap-1.5">
          <FieldLabel
            tip={
              <>
                Variable this login saves its token in, used as{' '}
                <code className="font-mono">{`{{${unwrapVariableKey(form.token_variable_key) || savedTokenKey}}}`}</code>.
                Each login has its own.
              </>
            }
          >
            Token variable
          </FieldLabel>
          <VariableInput
            className="h-8 text-xs font-mono border border-input rounded-md px-2 bg-transparent transition-colors shadow-none max-w-xs"
            placeholder={savedTokenKey}
            value={form.token_variable_key}
            onChange={(v) => patch({ token_variable_key: v })}
            suggestions={withoutBuiltins(suggestions)}
            aria-label="Token variable key"
          />
        </div>

        {refreshError && (
          <p className="text-xs text-red-700 dark:text-red-400 leading-tight" role="alert">{refreshError}</p>
        )}

        <div className="flex items-center gap-2">
          <Button
            size="sm"
            className="h-7 px-3 text-xs"
            onClick={handleSave}
            disabled={!isDirty || updateLogin.isPending || extraProblem !== null}
          >
            {updateLogin.isPending ? 'Saving…' : 'Save login automation'}
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-7 px-3 text-xs"
            onClick={() => void handleRefresh()}
            disabled={isDirty || isRefreshing || !login.login_endpoint_id || !activeEnvironmentId}
          >
            {isRefreshing ? 'Refreshing…' : 'Refresh Token'}
          </Button>
          {/* A disabled button can't show a tooltip (out of the Tab order, no hover), so the reason sits beside it. */}
          {!activeEnvironmentId && (
            <InfoTip label="no environment">Pick an environment in the top bar to log in now</InfoTip>
          )}
        </div>
      </div>
    </div>
  )
}
