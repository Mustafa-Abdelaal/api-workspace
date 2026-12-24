import { useRef, useState } from 'react'
import type { RefObject } from 'react'
import { toast } from 'sonner'
import { useQueryClient } from '@tanstack/react-query'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ApiError } from '@/lib/api'
import { hasChosenNoEnvironment, useUIStore } from '@/lib/store'
import { isProductionLikeEnvironment } from '@/lib/environmentName'
import { ProductionTag } from '@/components/ProductionTag'
import { pickPathParams } from '@/lib/urlTokens'
import {
  isAuthorizationHeader,
  queryParamsFromUrl,
  scratchpadAuthType,
  scratchpadBody,
  scratchpadSaveTarget,
  scratchpadUrlPath,
} from '@/lib/scratchpadSave'
import { useProjectList } from '@/features/projects/queries/useProjectList'
import { useFolderList } from '@/features/folders/queries/useFolderList'
import { FolderTreePicker } from '@/features/folders/components/FolderTreePicker'
import { useCreateEndpoint } from '@/features/endpoints/queries/useEndpointMutations'
import { environmentListQueryKey, useEnvironmentList } from '@/features/variables/queries/useEnvironments'
import { activateEnvironment } from '@/features/variables/api'
import { useEnvironmentBaseUrlEntries } from '@/hooks/useWorkflowBaseUrls'
import type { CreateEndpointPayload, EndpointAuthType } from '@/types/endpoint'

const NAME_MAX = 255

const PROJECT_AUTH_LABELS: Partial<Record<EndpointAuthType, string>> = {
  bearer: 'Bearer Token',
  basic: 'Basic Auth',
  api_key: 'API Key',
  oauth2: 'OAuth 2.0',
}

/** The URL's own path, for a name when the full URL is saved. */
function urlPathname(url: string): string {
  try {
    return new URL(url).pathname
  } catch {
    return url
  }
}

/** The URL's host, or null for a URL that isn't absolute. */
function urlHost(url: string): string | null {
  try {
    return new URL(url).host || null
  } catch {
    return null
  }
}

interface SaveScratchpadDialogProps {
  /** The quick-request tab whose request is saved. */
  tabId: string
  open: boolean
  onOpenChange: (open: boolean) => void
}

/**
 * Saves the Scratchpad's request as an endpoint (UX-scratchpad-save-flow): a name, project and
 * folder, the project's auth (Inherit), and the path relative to the project's Base URL — with
 * the environment that resolves that Base URL to the host it was sent to selected, so the saved
 * request goes where the Scratchpad's did.
 */
export function SaveScratchpadDialog({ tabId, open, onOpenChange }: SaveScratchpadDialogProps) {
  const nameInputRef = useRef<HTMLInputElement>(null)
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md max-h-[calc(100dvh-2rem)] overflow-y-auto" initialFocus={nameInputRef}>
        <DialogHeader>
          <DialogTitle className="text-sm font-medium">Save as Endpoint</DialogTitle>
        </DialogHeader>
        {open && <SaveScratchpadForm tabId={tabId} nameInputRef={nameInputRef} onClose={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  )
}

function SaveScratchpadForm({ tabId, nameInputRef, onClose }: { tabId: string; nameInputRef: RefObject<HTMLInputElement | null>; onClose: () => void }) {
  const selectedProjectId = useUIStore((s) => s.selectedProjectId)
  const { data: projects, isLoading } = useProjectList()
  const editable = (projects ?? []).filter((p) => p.my_can_edit)
  const [chosenProjectId, setChosenProjectId] = useState<string | null>(null)
  const projectId = chosenProjectId ?? editable.find((p) => p.id === selectedProjectId)?.id ?? editable[0]?.id ?? null
  // `null` until the user types one, so the name follows the project's Base URL until then.
  const [name, setName] = useState<string | null>(null)
  const [folderId, setFolderId] = useState<string | null>(null)

  if (!projectId) {
    return (
      <>
        <p className="text-xs text-muted-foreground">
          {isLoading ? 'Loading projects…' : 'You need a project you can edit to save this request. Create one, or ask an owner for edit rights.'}
        </p>
        <DialogFooter>
          <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" onClick={onClose}>
            Cancel
          </Button>
        </DialogFooter>
      </>
    )
  }

  return (
    <SaveScratchpadFields
      // Remounting per project resets its environment-dependent state; name and folder live above.
      key={projectId}
      tabId={tabId}
      projectId={projectId}
      projectPicker={
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="save-scratchpad-project" className="text-xs text-muted-foreground">Project</Label>
          <Select
            value={projectId}
            onValueChange={(v) => {
              if (typeof v !== 'string' || v === projectId) return
              setChosenProjectId(v)
              setFolderId(null)
            }}
          >
            <SelectTrigger id="save-scratchpad-project" className="h-8 w-full text-xs" aria-label="Project">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {editable.map((p) => (
                <SelectItem key={p.id} value={p.id} className="text-xs">
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      }
      name={name}
      onNameChange={setName}
      folderId={folderId}
      onFolderChange={setFolderId}
      nameInputRef={nameInputRef}
      onClose={onClose}
    />
  )
}

interface SaveScratchpadFieldsProps {
  tabId: string
  projectId: string
  projectPicker: React.ReactNode
  name: string | null
  onNameChange: (name: string) => void
  folderId: string | null
  onFolderChange: (folderId: string | null) => void
  nameInputRef: RefObject<HTMLInputElement | null>
  onClose: () => void
}

function SaveScratchpadFields({
  tabId,
  projectId,
  projectPicker,
  name,
  onNameChange,
  folderId,
  onFolderChange,
  nameInputRef,
  onClose,
}: SaveScratchpadFieldsProps) {
  const queryClient = useQueryClient()
  const method = useUIStore((s) => s.requestDrafts[tabId]?.method ?? 'GET')
  const draftUrl = useUIStore((s) => s.requestDrafts[tabId]?.url ?? '')
  const selectedProjectId = useUIStore((s) => s.selectedProjectId)
  const activeEnvironmentId = useUIStore((s) => s.activeEnvironmentId)
  const setActiveEnvironment = useUIStore((s) => s.setActiveEnvironment)
  const openTab = useUIStore((s) => s.openTab)
  const recordRecentEndpoint = useUIStore((s) => s.recordRecentEndpoint)
  const setProjectSettingsSubTab = useUIStore((s) => s.setProjectSettingsSubTab)
  const hasAuthorizationHeader = useUIStore((s) =>
    (s.requestDrafts[tabId]?.headers ?? []).some((h) => isAuthorizationHeader(h.key)),
  )

  const { data: projects } = useProjectList()
  const project = projects?.find((p) => p.id === projectId)
  const { data: folders } = useFolderList(projectId)
  const { data: environments = [] } = useEnvironmentList(projectId)
  const { entries: baseUrlEntries, settled: environmentsSettled } = useEnvironmentBaseUrlEntries(projectId, true)
  const createEndpoint = useCreateEndpoint(projectId)

  // The environment Send would use in this project: the selected one when it belongs here; in
  // another project, what the top bar adopts there — none when this account chose "No
  // Environment" there, else the one it last selected.
  const currentEnvironment =
    environments.find((e) => e.id === activeEnvironmentId) ??
    (projectId !== selectedProjectId && !hasChosenNoEnvironment(projectId)
      ? environments.find((e) => e.is_active)
      : undefined) ??
    null
  const urlPath = scratchpadUrlPath(draftUrl)
  const target = scratchpadSaveTarget(urlPath, project?.base_url ?? null, baseUrlEntries, currentEnvironment?.id ?? null)
  const switchTo = target.switchToEnvironmentId
    ? environments.find((e) => e.id === target.switchToEnvironmentId) ?? null
    : null
  const authType = scratchpadAuthType(target, project?.base_url ?? null)
  const projectAuthLabel = project ? PROJECT_AUTH_LABELS[project.default_auth_type] : undefined
  // With no Base URL, the project's auth goes to whatever host the full URL names: say which.
  const receivingHost = !target.baseUrl && !project?.base_url ? urlHost(target.path) : null
  const defaultName = (target.baseUrl ? target.path : urlPathname(target.path)).slice(0, NAME_MAX)
  const shownName = name ?? defaultName

  const errorMessage = createEndpoint.isError
    ? createEndpoint.error instanceof ApiError
      ? (createEndpoint.error.payload.errors?.path?.[0] ??
        createEndpoint.error.payload.errors?.name?.[0] ??
        createEndpoint.error.payload.message)
      : 'An unexpected error occurred'
    : null

  // The inherited auth lives in Project Settings (UX-settings-entry-hidden).
  function openProjectAuthSettings() {
    setProjectSettingsSubTab(projectId, 'auth')
    openTab({ type: 'project', id: projectId, endpointId: '', projectId })
    onClose()
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!urlPath || !environmentsSettled || createEndpoint.isPending) return
    const state = useUIStore.getState()
    const draft = state.requestDrafts[tabId]
    // An Authorization header is never saved: on a shared endpoint every member could read it,
    // and it would beat the project's auth at Send.
    const headers = (draft?.headers ?? [])
      .filter((h) => h.key.trim() && !isAuthorizationHeader(h.key))
      .map(({ key, value, enabled }) => ({ key, value, enabled }))
    const queryParams = queryParamsFromUrl(draftUrl)
    const payload: CreateEndpointPayload = {
      method,
      path: target.path,
      name: shownName.trim() || null,
      auth_type: authType,
      auth_config: null,
      folder_id: folderId,
      query_params: queryParams.length > 0 ? queryParams : null,
      headers: headers.length > 0 ? headers : null,
      path_params: pickPathParams(target.path, state.pathParamDrafts[tabId]),
      ...(draft?.waitSeconds ? { wait_seconds: draft.waitSeconds } : {}),
      ...scratchpadBody(method, state.bodyModes[tabId], draft?.body ?? '', state.formRows[tabId], state.urlencodedRows[tabId], state.multipartRows[tabId]),
    }
    createEndpoint.mutate(payload, {
      onSuccess: (endpoint) => {
        openTab({ type: 'endpoint', id: endpoint.id, endpointId: endpoint.id, projectId })
        recordRecentEndpoint({
          endpointId: endpoint.id,
          projectId,
          method: endpoint.method,
          name: endpoint.name ?? endpoint.path,
          path: endpoint.path,
        })
        if (switchTo) {
          // The raw API, not `useActivateEnvironment`: that hook is bound to the project
          // selected before `openTab` switched it (see CommandPalette's environment pick).
          const previous = useUIStore.getState().activeEnvironmentId
          setActiveEnvironment(switchTo.id)
          activateEnvironment(switchTo.id)
            .catch((error: unknown) => {
              if (error instanceof ApiError) setActiveEnvironment(previous)
              toast.error('Failed to select the environment')
            })
            .finally(() => {
              void queryClient.invalidateQueries({ queryKey: environmentListQueryKey(projectId) })
            })
        }
        toast.success(
          switchTo
            ? `Saved "${endpoint.name ?? endpoint.path}" and selected ${switchTo.name}`
            : `Saved "${endpoint.name ?? endpoint.path}"`,
        )
        onClose()
      },
    })
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4 pt-1">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="save-scratchpad-name" className="text-xs text-muted-foreground">Name</Label>
        <Input
          id="save-scratchpad-name"
          ref={nameInputRef}
          className="h-8 text-xs"
          value={shownName}
          onChange={(e) => onNameChange(e.target.value)}
          onFocus={(e) => e.currentTarget.select()}
          maxLength={NAME_MAX}
          placeholder="e.g. List books"
          disabled={createEndpoint.isPending}
        />
      </div>

      {projectPicker}

      <div className="flex flex-col gap-1.5">
        <Label className="text-xs text-muted-foreground">
          Folder
          <span className="ml-1 text-muted-foreground">(optional)</span>
        </Label>
        <FolderTreePicker
          folders={folders ?? []}
          value={folderId}
          onChange={onFolderChange}
          disabled={createEndpoint.isPending}
        />
      </div>

      <div className="flex flex-col gap-1 rounded-md border border-border bg-muted/20 px-3 py-2 text-xs text-muted-foreground" aria-live="polite">
        <p>
          Saved as <span className="font-mono text-foreground">{method} {target.path}</span>
          {target.baseUrl ? (
            <>
              {' '}on the project&apos;s Base URL
              {project?.base_url && project.base_url.replace(/\/+$/, '') !== target.baseUrl ? (
                <> <span className="font-mono text-foreground">{project.base_url}</span></>
              ) : null}
              {' '}(<span className="font-mono">{target.baseUrl}</span>).
            </>
          ) : project?.base_url ? (
            <>. This project&apos;s Base URL doesn&apos;t point here, so the full URL is kept.</>
          ) : (
            <>. This project has no Base URL, so the full URL is kept.</>
          )}
        </p>
        {switchTo && (
          <p>
            Saving selects the <span className="font-medium text-foreground">{switchTo.name}</span>
            {isProductionLikeEnvironment(switchTo.name) && <> <ProductionTag /></>} environment,
            where the Base URL is <span className="font-mono">{target.baseUrl}</span>.
          </p>
        )}
        {authType === 'none' ? (
          <p>
            Authentication: none. This URL isn&apos;t on the project&apos;s Base URL, so the project&apos;s auth
            isn&apos;t sent to it.
          </p>
        ) : projectAuthLabel ? (
          <p>
            Authentication: inherited from the project ({projectAuthLabel})
            {receivingHost ? <>, sent to <span className="font-mono">{receivingHost}</span></> : null}.
          </p>
        ) : (
          <p>
            Authentication: inherited from the project, which has no auth set. Add it in{' '}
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
        {hasAuthorizationHeader && (
          <p>
            {authType === 'none'
              ? "Your Authorization header isn't saved, so teammates can't read it. If this host needs auth, set it on the endpoint's Auth tab."
              : "Your Authorization header isn't saved: the endpoint uses the project's auth."}
          </p>
        )}
      </div>

      {errorMessage && (
        <p className="text-xs text-destructive leading-tight" role="alert">
          {errorMessage}
        </p>
      )}

      <DialogFooter>
        <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" onClick={onClose} disabled={createEndpoint.isPending}>
          Cancel
        </Button>
        <Button type="submit" size="sm" className="h-7 text-xs" disabled={!urlPath || !environmentsSettled || createEndpoint.isPending}>
          {createEndpoint.isPending ? 'Saving…' : environmentsSettled ? 'Save' : 'Checking environments…'}
        </Button>
      </DialogFooter>
    </form>
  )
}
