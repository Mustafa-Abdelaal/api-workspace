import { useEffect, useId, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'
import { ApiError } from '@/lib/api'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useCreateEndpoint, useUpdateEndpoint } from '@/features/endpoints/queries/useEndpointMutations'
import { useResourceList } from '@/features/resources/queries/useResourceList'
import { useDTOList } from '@/features/dtos/queries/useDTOList'
import { useFolderList } from '@/features/folders/queries/useFolderList'
import { useProjectList } from '@/features/projects/queries/useProjectList'
import { FolderTreePicker } from '@/features/folders/components/FolderTreePicker'
import { useIsSourceManaged } from '@/features/projects/queries/useProjectIntegrations'
import { ManagedBySyncNotice } from '@/components/ManagedBySyncNotice'
import { InfoTip } from '@/components/InfoTip'
import { METHOD_COLORS } from '@/components/MethodBadge'
import { useUIStore } from '@/lib/store'
import { VariableInput } from '@/features/request/components/VariableInput'
import { usePersonalVariableScopes } from '@/hooks/usePersonalVariableScopes'
import { resolveEffectiveBaseUrl } from '@/lib/interpolation'
import { useAllVariableSuggestions } from '@/hooks/useAllVariableSuggestions'
import type { Endpoint, HttpMethod, EndpointAuthType } from '@/types/endpoint'
import type { AuthConfig } from '@/lib/authInjector'

const ABSOLUTE_URL_PATTERN = /^https?:\/\//i

const HTTP_METHODS: HttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']

const AUTH_TYPE_LABELS: Record<EndpointAuthType, string> = {
  inherit: 'Inherit from project',
  none: 'No Auth',
  bearer: 'Bearer Token',
  basic: 'Basic Auth',
  api_key: 'API Key',
  oauth2: 'OAuth 2.0',
}

const CREDENTIAL_VARIABLE_LABEL: Partial<Record<EndpointAuthType, string>> = {
  bearer: 'Token variable',
  basic: 'Username variable',
  api_key: 'Key variable',
}

const CREDENTIAL_VARIABLE_DEFAULT: Partial<Record<EndpointAuthType, string>> = {
  bearer: 'token',
  basic: 'username',
  api_key: 'api_key',
}

// The fields behind the **More options** section in create mode: a server error on any of them
// opens the section by itself (all values stay in `form` while it is closed).
const MORE_OPTION_FIELDS = ['description', 'notes', 'auth_type', 'auth_config', 'resource_id', 'request_schema_id', 'folder_id']

function getCredentialVariable(endpoint?: Endpoint): string {
  const c = endpoint?.auth_config
  if (!c) return ''
  if (c.type === 'bearer') return c.tokenVariable ?? ''
  if (c.type === 'basic') return c.usernameVariable ?? ''
  if (c.type === 'api_key') return c.keyVariable ?? ''
  return ''
}

function buildAuthConfig(authType: EndpointAuthType, credVar: string): AuthConfig | null {
  const trimmed = credVar.trim()
  if (authType === 'bearer') return trimmed ? { type: 'bearer', tokenVariable: trimmed } : null
  if (authType === 'basic') return trimmed ? { type: 'basic', usernameVariable: trimmed } : null
  if (authType === 'api_key') return trimmed ? { type: 'api_key', keyVariable: trimmed } : null
  return null
}

interface EndpointFormModalProps {
  projectId: string
  /** Undefined = create mode; provided = edit mode. */
  endpoint?: Endpoint
  /** Pre-select a folder when opening in create mode. */
  defaultFolderId?: string | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onSaved: (endpoint: Endpoint) => void
}

interface FormState {
  method: HttpMethod
  path: string
  name: string
  description: string
  notes: string
  auth_type: EndpointAuthType
  credential_variable: string
  resource_id: string
  request_schema_id: string
  folder_id: string | null
}

function defaultForm(endpoint?: Endpoint, defaultFolderId?: string | null): FormState {
  return {
    method: endpoint?.method ?? 'GET',
    path: endpoint?.path ?? '',
    name: endpoint?.name || '',
    description: endpoint?.description || '',
    notes: endpoint?.notes || '',
    auth_type: endpoint?.auth_type ?? 'inherit',
    credential_variable: getCredentialVariable(endpoint),
    resource_id: endpoint?.resource_id || '',
    request_schema_id: endpoint?.request_schema_id || '',
    folder_id: endpoint?.folder_id ?? defaultFolderId ?? null,
  }
}

export function EndpointFormModal({
  projectId,
  endpoint,
  defaultFolderId,
  open,
  onOpenChange,
  onSaved,
}: EndpointFormModalProps) {
  const isEditMode = !!endpoint
  const [form, setForm] = useState<FormState>(() => defaultForm(endpoint, defaultFolderId))
  const [moreOpen, setMoreOpen] = useState(false)
  const moreId = useId()
  const { data: resources } = useResourceList(projectId)
  const { data: projectDTOs } = useDTOList(projectId)
  const { data: folders } = useFolderList(projectId)
  const { data: projects } = useProjectList()
  const { globalScope } = usePersonalVariableScopes(projectId)
  const sessionOverrides = useUIStore((s) => s.sessionOverrides)
  const variableSuggestions = useAllVariableSuggestions()

  const createEndpoint = useCreateEndpoint(projectId)
  const updateEndpoint = useUpdateEndpoint(projectId)
  // A source-managed endpoint's name, method, path, description, contract links and folder are
  // sync's source layer: read-only here; only its auth is the team's to change (ADR 038 §2–§3).
  const managed = useIsSourceManaged(endpoint)
  const managedNoticeId = useId()
  const lockedProps = managed ? { readOnly: true, 'aria-describedby': managedNoticeId } : {}
  const lockedClass = managed && 'bg-muted/50 text-muted-foreground'
  // The team's notes sit beside the read-only description (ADR 038 §3): offered on a
  // source-managed endpoint, and wherever notes were already written.
  const showNotes = isEditMode && (managed || !!endpoint?.notes)

  // Re-sync form and clear stale mutation errors when the modal opens.
  // setForm is intentional here: resetting controlled-form state on open is the
  // standard pattern for reusable modals and does not risk an infinite loop.
  useEffect(() => {
    if (open) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setForm(defaultForm(endpoint, defaultFolderId)); setMoreOpen(false)
      createEndpoint.reset()
      updateEndpoint.reset()
    }
    // createEndpoint and updateEndpoint are stable references from useMutation — safe to omit
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, endpoint, defaultFolderId])

  const mutation = isEditMode ? updateEndpoint : createEndpoint

  const apiError = mutation.error instanceof ApiError ? mutation.error : null
  const hiddenFieldError = apiError
    ? MORE_OPTION_FIELDS
        .map((key) => apiError.payload.errors?.[key]?.[0])
        .find((message) => message != null) ?? null
    : null

  const errorMessage = mutation.isError
    ? mutation.error instanceof ApiError
      ? (mutation.error.payload.errors?.path?.[0] ??
        mutation.error.payload.errors?.method?.[0] ??
        hiddenFieldError ??
        mutation.error.payload.message)
      : 'An unexpected error occurred'
    : null

  const showMore = isEditMode || moreOpen || hiddenFieldError !== null

  const showCredentialField = form.auth_type === 'bearer' || form.auth_type === 'basic' || form.auth_type === 'api_key'

  const trimmedPath = form.path.trim()
  const isRelativePath = trimmedPath !== '' && !ABSOLUTE_URL_PATTERN.test(trimmedPath)
  const project = projects?.find((p) => p.id === projectId)
  // Same resolution Send actually uses (`resolveEffectiveBaseUrl`) — `baseUrl` is reserved
  // at Project/Environment scope (it's project.base_url itself, not a separate or
  // per-environment value), so only a Session override or a Global variable can still
  // fill/replace it here.
  const resolvedBaseUrl = resolveEffectiveBaseUrl(project?.base_url ?? '', [
    sessionOverrides,
    globalScope,
  ])
  const showBaseUrlWarning = isRelativePath && !resolvedBaseUrl

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const trimmedPath = form.path.trim()
    if (!trimmedPath) return

    // The Auth tab (AuthPanel) is the owner of the full auth_config shape; this modal
    // only knows the legacy single-credential-variable subset. Writing our subset
    // unconditionally would wipe an Auth-tab-configured token whenever someone opens
    // this dialog just to rename or re-file an endpoint. So only touch auth_config
    // when this form actually has something to say about it: the auth type changed,
    // or the credential field was filled in.
    const authTypeChanged = !isEditMode || form.auth_type !== endpoint?.auth_type
    const credentialVariable = form.credential_variable.trim()
    const ownsAuthConfig = authTypeChanged || credentialVariable !== ''

    const payload = {
      method: form.method,
      path: trimmedPath,
      name: form.name.trim() || null,
      description: form.description.trim() || null,
      ...(showNotes ? { notes: form.notes.trim() || null } : {}),
      auth_type: form.auth_type,
      ...(ownsAuthConfig
        ? { auth_config: buildAuthConfig(form.auth_type, credentialVariable) }
        : {}),
      resource_id: form.resource_id.trim() || null,
      request_schema_id: form.request_schema_id.trim() || null,
      folder_id: form.folder_id || null,
    }

    if (isEditMode && endpoint) {
      updateEndpoint.mutate(
        { id: endpoint.id, payload },
        { onSuccess: (saved) => { onSaved(saved); onOpenChange(false) } },
      )
    } else {
      createEndpoint.mutate(payload, {
        onSuccess: (saved) => { onSaved(saved); onOpenChange(false) },
      })
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-sm font-medium">
            {isEditMode ? 'Edit Endpoint' : 'New Endpoint'}
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4 pt-1">
          {managed && (
            <ManagedBySyncNotice id={managedNoticeId}>
              Every push writes this endpoint&apos;s name, method, path, description, request schema,
              response Resource and folder from the code, so they&apos;re read-only here. Its
              authentication and notes are your team&apos;s to set.
            </ManagedBySyncNotice>
          )}
          {/* Method + Path row */}
          <div className="flex gap-2 items-end">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="endpoint-method" className="text-xs text-muted-foreground">Method</Label>
              <Select
                value={form.method}
                onValueChange={(v) => setForm((s) => ({ ...s, method: v as HttpMethod }))}
                disabled={managed}
              >
                <SelectTrigger id="endpoint-method" className="h-8 w-28 font-mono text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {HTTP_METHODS.map((m) => (
                    <SelectItem key={m} value={m} className={cn('font-mono text-xs', METHOD_COLORS[m])}>
                      {m}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-col gap-1.5 flex-1">
              <Label htmlFor="endpoint-path" className="text-xs text-muted-foreground">
                Path
              </Label>
              {managed ? (
                <Input
                  id="endpoint-path"
                  className={cn('h-8 font-mono text-xs', lockedClass)}
                  value={form.path}
                  aria-label="Endpoint path"
                  {...lockedProps}
                />
              ) : (
                <VariableInput
                  value={form.path}
                  onChange={(path) => setForm((s) => ({ ...s, path }))}
                  suggestions={variableSuggestions}
                  className="h-8 font-mono text-xs"
                  placeholder="/users/{{userId}}"
                  aria-label="Endpoint path"
                  chips
                />
              )}
              {showBaseUrlWarning && (
                <p className="text-xs text-amber-700 dark:text-amber-400">
                  No Base URL is configured for this project — this relative path won't
                  resolve when sent. Set the Project's Base URL in Project Settings.
                </p>
              )}
            </div>
          </div>

          {/* Name */}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="endpoint-name" className="text-xs text-muted-foreground">
              Name
              <span className="ml-1 text-muted-foreground">(optional)</span>
            </Label>
            <Input
              id="endpoint-name"
              className={cn('h-8 text-xs', lockedClass)}
              placeholder="e.g. List Users"
              value={form.name}
              onChange={(e) => setForm((s): FormState => ({ ...s, name: e.target.value }))}
              disabled={mutation.isPending}
              aria-label="Endpoint name"
              {...lockedProps}
            />
          </div>

          {!isEditMode && (
            <button
              type="button"
              className="flex min-w-0 items-center gap-1.5 h-6 text-xs rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => setMoreOpen(!moreOpen)}
              aria-expanded={showMore}
              aria-controls={moreId}
            >
              <ChevronRight size={12} className={cn('shrink-0 text-muted-foreground transition-transform', showMore && 'rotate-90')} aria-hidden="true" />
              <span className="font-medium">More options</span>
            </button>
          )}

          {showMore && (
            <div id={moreId} className="flex flex-col gap-4">
              {/* Description */}
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="endpoint-description" className="text-xs text-muted-foreground">
                  Description
                  <span className="ml-1 text-muted-foreground">(optional)</span>
                </Label>
                <Input
                  id="endpoint-description"
                  className={cn('h-8 text-xs', lockedClass)}
                  placeholder="What does this endpoint do?"
                  value={form.description}
                  onChange={(e) => setForm((s): FormState => ({ ...s, description: e.target.value }))}
                  disabled={mutation.isPending}
                  aria-label="Endpoint description"
                  {...lockedProps}
                />
              </div>

              {/* Team notes — never written by a sync push */}
              {showNotes && (
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="endpoint-notes" className="text-xs text-muted-foreground">
                    Notes
                    <span className="ml-1 text-muted-foreground">(your team&apos;s, kept on every push)</span>
                  </Label>
                  <Textarea
                    id="endpoint-notes"
                    className="min-h-16 text-xs"
                    placeholder="What should your team know about calling this endpoint?"
                    value={form.notes}
                    onChange={(e) => setForm((s): FormState => ({ ...s, notes: e.target.value }))}
                    disabled={mutation.isPending}
                    maxLength={10000}
                  />
                </div>
              )}

              {/* Auth type */}
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="endpoint-auth-type" className="text-xs text-muted-foreground">
                  Authentication
                </Label>
                <Select
                  value={form.auth_type}
                  onValueChange={(v) =>
                    setForm((s): FormState => ({
                      ...s,
                      auth_type: v as EndpointAuthType,
                      credential_variable: '',
                    }))
                  }
                >
                  <SelectTrigger id="endpoint-auth-type" className="h-8 text-xs" aria-label="Authentication type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.entries(AUTH_TYPE_LABELS) as [EndpointAuthType, string][]).map(([value, label]) => (
                      <SelectItem key={value} value={value} className="text-xs">
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Credential variable (shown for bearer / basic / api_key) */}
              {showCredentialField && (
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="endpoint-credential-var" className="text-xs text-muted-foreground">
                    {CREDENTIAL_VARIABLE_LABEL[form.auth_type]}
                    <span className="ml-1 text-muted-foreground">
                      (default: {CREDENTIAL_VARIABLE_DEFAULT[form.auth_type]})
                    </span>
                  </Label>
                  <Input
                    id="endpoint-credential-var"
                    className="h-8 font-mono text-xs"
                    placeholder={CREDENTIAL_VARIABLE_DEFAULT[form.auth_type]}
                    value={form.credential_variable}
                    onChange={(e) => setForm((s): FormState => ({ ...s, credential_variable: e.target.value }))}
                    disabled={mutation.isPending}
                    aria-label="Credential variable name"
                  />
                </div>
              )}

              {/* Response Resource */}
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="endpoint-resource" className="text-xs text-muted-foreground">
                  Response Resource
                  <span className="ml-1 text-muted-foreground">(optional)</span>
                </Label>
                <Select
                  value={form.resource_id || '__none__'}
                  onValueChange={(v) =>
                    setForm((s): FormState => ({ ...s, resource_id: v && v !== '__none__' ? v : '' }))
                  }
                  disabled={managed}
                >
                  <SelectTrigger id="endpoint-resource" className="h-8 text-xs" aria-label="Response Resource">
                    <SelectValue placeholder="None" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__" className="text-xs text-muted-foreground">
                      None
                    </SelectItem>
                    {(resources ?? []).map((r) => (
                      <SelectItem key={r.id} value={r.id} className="text-xs font-mono">
                        {r.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Request Schema (DTO) */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center gap-1">
                  <Label htmlFor="endpoint-request-schema" className="text-xs text-muted-foreground">
                    Request Schema (DTO)
                    <span className="ml-1 text-muted-foreground">(optional)</span>
                  </Label>
                  <InfoTip label="request schema">
                    The expected shape of this endpoint&apos;s request body — reuse one from another
                    endpoint to keep both in sync, or leave unset.
                  </InfoTip>
                </div>
                <Select
                  value={form.request_schema_id || '__none__'}
                  onValueChange={(v) =>
                    setForm((s): FormState => ({ ...s, request_schema_id: v && v !== '__none__' ? v : '' }))
                  }
                  disabled={managed}
                >
                  <SelectTrigger id="endpoint-request-schema" className="h-8 text-xs" aria-label="Request Schema (DTO)">
                    <SelectValue placeholder="None" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__" className="text-xs text-muted-foreground">
                      None
                    </SelectItem>
                    {(projectDTOs ?? []).map((d) => (
                      <SelectItem key={d.id} value={d.id} className="text-xs font-mono">
                        {d.endpoint.name ?? `${d.endpoint.method} ${d.endpoint.path}`}
                        {(d.used_by_count ?? 0) > 1 && (
                          <span className="ml-1.5 text-muted-foreground font-sans">
                            · used in {d.used_by_count} APIs
                          </span>
                        )}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Folder */}
              <div className="flex flex-col gap-1.5">
                <Label className="text-xs text-muted-foreground">
                  Folder
                  <span className="ml-1 text-muted-foreground">(optional)</span>
                </Label>
                <FolderTreePicker
                  folders={folders ?? []}
                  value={form.folder_id}
                  onChange={(folderId) => setForm((s): FormState => ({ ...s, folder_id: folderId }))}
                  disabled={mutation.isPending || managed}
                />
              </div>
            </div>
          )}

          {/* Error message */}
          {errorMessage && (
            <p className="text-xs text-destructive leading-tight" role="alert">
              {errorMessage}
            </p>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 text-xs"
              onClick={() => onOpenChange(false)}
              disabled={mutation.isPending}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              className="h-7 text-xs"
              disabled={mutation.isPending || !form.path.trim()}
            >
              {mutation.isPending ? 'Saving…' : isEditMode ? 'Save' : 'Create'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
