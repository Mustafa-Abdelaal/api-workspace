import { useRef, useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ChevronRight, Folder as FolderIcon, Pencil, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { MethodBadge } from '@/components/MethodBadge'
import { cn } from '@/lib/utils'
import { useFocusOnClose } from '@/hooks/useFocusOnClose'
import { AUTH_LOGIN_TYPE_LABELS, activeLoginOf, areaMenuLabel } from '@/lib/authAreas'
import { toastDeleteError, toastSaveError } from '@/lib/toastError'
import {
  authAreasQueryKey,
  useCreateAuthLogin,
  useDeleteAuthArea,
  useDeleteAuthLogin,
  useUpdateAuthArea,
  useUpdateAuthLogin,
} from '@/features/projects/queries/useAuthAreas'
import { LoginTokenAutomationSection } from '@/features/variables/components/LoginTokenAutomationSection'
import { AuthAreaTargetsDialog } from './AuthAreaTargetsDialog'
import { LoginAuthEditor } from './LoginAuthEditor'
import type { AuthArea, AuthLogin } from '@/types/authArea'
import type { Endpoint } from '@/types/endpoint'
import type { Folder } from '@/types/folder'
import type { Project } from '@/types/project'

interface NameFormProps {
  label: string
  initial?: string
  submitLabel: string
  pending: boolean
  onSubmit: (name: string) => void
  onCancel: () => void
}

/** One-line name entry for a new or renamed area or login: Enter saves, Escape cancels. */
export function NameForm({ label, initial = '', submitLabel, pending, onSubmit, onCancel }: NameFormProps) {
  const [name, setName] = useState(initial)
  const trimmed = name.trim()

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (trimmed) onSubmit(trimmed)
  }

  return (
    <form className="flex items-center gap-1.5" onSubmit={handleSubmit}>
      <Input
        className="h-7 w-56 text-xs"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); onCancel() } }}
        aria-label={label}
        placeholder={label}
        maxLength={255}
        autoFocus
        disabled={pending}
      />
      <Button type="submit" size="sm" className="h-7 px-2.5 text-xs" disabled={!trimmed || pending}>
        {submitLabel}
      </Button>
      <Button type="button" size="sm" variant="ghost" className="h-7 px-2.5 text-xs" onClick={onCancel} disabled={pending}>
        Cancel
      </Button>
    </form>
  )
}

interface DeleteConfirmProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: string
  pending: boolean
  onConfirm: () => void
}

function DeleteConfirm({ open, onOpenChange, title, description, pending, onConfirm }: DeleteConfirmProps) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => onOpenChange(false)}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            onClick={onConfirm}
            disabled={pending}
          >
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

interface AuthLoginRowProps {
  project: Project
  area: AuthArea
  login: AuthLogin
  canEdit: boolean
  /** Your active login in its area: what the area's endpoints send for you (ADR 039 §3). */
  isActive: boolean
  /** The project's Default login (see `loginAuthConfig`). */
  isDefaultLogin: boolean
  defaultOpen: boolean
  /** Just added: open, with focus on its Auth Type. */
  justAdded: boolean
}

function AuthLoginRow({ project, area, login, canEdit, isActive, isDefaultLogin, defaultOpen, justAdded }: AuthLoginRowProps) {
  const [open, setOpen] = useState(defaultOpen || justAdded)
  const [renaming, setRenaming] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  // The step count lives in the cached areas, which Workflow edits (yours or a teammate's) never refresh:
  // opening the dialog fetches them again, and the count shows once that fetch settles.
  const [refreshingCount, setRefreshingCount] = useState(false)
  const queryClient = useQueryClient()
  const renameRef = useRef<HTMLButtonElement>(null)
  useFocusOnClose(renaming, renameRef)
  const updateLogin = useUpdateAuthLogin(project.id)
  const deleteLogin = useDeleteAuthLogin(project.id)
  // The server refuses it too: every endpoint no other area covers sends this area's logins.
  const canDelete = canEdit && !(area.is_default && area.logins.length === 1)
  const panelId = `auth-login-${login.id}`
  // Deleting your active login hands that job to the area's next login: say which.
  const nextLogin = area.logins.find((l) => l.id !== login.id)
  // The delete dialog names how many Workflow steps run as this login (UX-login-delete-step-count).
  const stepCount = login.steps_using_count
  const stepsNote = refreshingCount
    ? 'Checking which Workflow steps run as it…'
    : stepCount === 0
    ? `No Workflow step is set to Run as "${login.name}".`
    : stepCount === 1
      ? `1 Workflow step set to Run as "${login.name}" goes back to the active login.`
      : `${stepCount} Workflow steps set to Run as "${login.name}" go back to the active login.`

  function rename(name: string) {
    updateLogin.mutate({ id: login.id, payload: { name } }, {
      onSuccess: () => setRenaming(false),
      onError: (error) => toastSaveError(error, 'Login name'),
    })
  }

  function openDelete() {
    setConfirmDelete(true)
    setRefreshingCount(true)
    void queryClient.refetchQueries({ queryKey: authAreasQueryKey(project.id) }).finally(() => setRefreshingCount(false))
  }

  function handleDelete() {
    deleteLogin.mutate(login.id, {
      onSuccess: () => { setConfirmDelete(false); toast.success(`Login "${login.name}" deleted`) },
      onError: (error) => { setConfirmDelete(false); toastDeleteError(error, `Login "${login.name}"`) },
    })
  }

  return (
    <li className="rounded border border-border/70">
      <div className="flex items-center gap-1 pr-1">
        {renaming ? (
          <div className="flex-1 min-w-0 px-2 py-1">
            <NameForm
              label="Login name"
              initial={login.name}
              submitLabel="Rename"
              pending={updateLogin.isPending}
              onSubmit={rename}
              onCancel={() => setRenaming(false)}
            />
          </div>
        ) : (
          <button
            type="button"
            className="flex flex-1 min-w-0 items-center gap-1.5 h-8 px-2 text-left text-xs rounded hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-controls={panelId}
          >
            <ChevronRight size={12} className={cn('shrink-0 text-muted-foreground transition-transform', open && 'rotate-90')} aria-hidden="true" />
            <span className="font-medium truncate">{login.name}</span>
            <span className="text-muted-foreground shrink-0">· {AUTH_LOGIN_TYPE_LABELS[login.auth_type]}</span>
            {login.login_endpoint_id && <span className="text-muted-foreground shrink-0">· logs in</span>}
            {isActive && area.logins.length > 1 && (
              <span className="ml-auto shrink-0 text-[10px] text-muted-foreground" title={`Endpoints in "${areaMenuLabel(area)}" send this login for you`}>
                In use
              </span>
            )}
          </button>
        )}
        {canEdit && !renaming && (
          <Button
            ref={renameRef}
            type="button"
            size="icon"
            variant="ghost"
            className="h-7 w-7 shrink-0"
            onClick={() => setRenaming(true)}
            aria-label={`Rename login ${login.name}`}
            title="Rename"
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
        )}
        {canDelete && !renaming && (
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="h-7 w-7 shrink-0 text-muted-foreground hover:text-destructive"
            onClick={openDelete}
            aria-label={`Delete login ${login.name}`}
            title="Delete"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>
      {/* Kept mounted while collapsed, so collapsing a row never drops unsaved edits. */}
      <div id={panelId} hidden={!open} className="flex flex-col gap-4 border-t border-border/70 px-3 py-3">
        <LoginAuthEditor project={project} login={login} canEdit={canEdit} isDefaultLogin={isDefaultLogin} focusOnMount={justAdded} />
        <LoginTokenAutomationSection project={project} login={login} canEdit={canEdit} />
      </div>
      <DeleteConfirm
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Delete login "${login.name}"?`}
        description={
          isActive && nextLogin
            ? `Its auth and login automation are deleted for everyone on the project. Endpoints in "${areaMenuLabel(area)}" set to Inherit from Project will send "${nextLogin.name}" for you instead. ${stepsNote}`
            : `Its auth and login automation are deleted for everyone on the project. Anyone who had it picked in "${areaMenuLabel(area)}" is back on the area's first login. ${stepsNote}`
        }
        pending={deleteLogin.isPending}
        onConfirm={handleDelete}
      />
    </li>
  )
}

const MAX_TARGETS_SHOWN = 12

interface AuthAreaCardProps {
  project: Project
  area: AuthArea
  areas: AuthArea[]
  folders: Folder[]
  /** The project's shared endpoints (areas never cover local-only ones). */
  endpoints: Endpoint[]
  canEdit: boolean
  /** The project's Default login: the default area's first. */
  defaultLoginId: string | null
  /** Open each login's editor at first: the project has one login, so the tab looks as it did. */
  loginsStartOpen: boolean
  /** Whether the project's folders and endpoints have loaded, so what an area covers is known. */
  treeLoaded: boolean
  /** Loading the folders or endpoints failed: offer a retry instead of waiting forever. */
  treeError: boolean
  onRetryTree: () => void
}

/** One auth area (ADR 039 §1): what it covers and its logins. */
export function AuthAreaCard({ project, area, areas, folders, endpoints, canEdit, defaultLoginId, loginsStartOpen, treeLoaded, treeError, onRetryTree }: AuthAreaCardProps) {
  const defaultArea = areas.find((a) => a.is_default)
  const defaultAreaLabel = defaultArea ? areaMenuLabel(defaultArea) : undefined
  const [renaming, setRenaming] = useState(false)
  const [addingLogin, setAddingLogin] = useState(false)
  const [justAddedId, setJustAddedId] = useState<string | null>(null)
  const renameRef = useRef<HTMLButtonElement>(null)
  const addLoginRef = useRef<HTMLButtonElement>(null)
  useFocusOnClose(renaming, renameRef)
  useFocusOnClose(addingLogin, addLoginRef)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [targetsOpen, setTargetsOpen] = useState(false)
  const updateArea = useUpdateAuthArea(project.id)
  const deleteArea = useDeleteAuthArea(project.id)
  const createLogin = useCreateAuthLogin(project.id)
  const updateLogin = useUpdateAuthLogin(project.id)
  const headingId = `auth-area-${area.id}`

  const folderTargets = area.folder_ids.map((id) => folders.find((f) => f.id === id)).filter((f): f is Folder => !!f)
  const endpointTargets = area.endpoint_ids.map((id) => endpoints.find((e) => e.id === id)).filter((e): e is Endpoint => !!e)
  const targetCount = folderTargets.length + endpointTargets.length

  function rename(name: string) {
    // The box opens with the shown name, which for the stock default area is not the stored one.
    if (name === areaMenuLabel(area)) {
      setRenaming(false)
      return
    }
    updateArea.mutate({ id: area.id, payload: { name } }, {
      onSuccess: () => setRenaming(false),
      onError: (error) => toastSaveError(error, 'Area name'),
    })
  }

  function addLogin(name: string) {
    // A new login starts like the area's first one: its auth type, login endpoint, token path,
    // field names and extra body fields, but no username or password. Its Bearer token points at its own token variable.
    const first = area.logins[0]
    createLogin.mutate({
      areaId: area.id,
      payload: first
        ? {
            name,
            auth_type: first.auth_type,
            login_endpoint_id: first.login_endpoint_id,
            token_path: first.token_path,
            username_field: first.username_field,
            password_field: first.password_field,
            extra_fields: first.extra_fields,
          }
        : { name },
    }, {
      onSuccess: (login) => {
        setAddingLogin(false)
        toast.success(`Login "${name}" added to "${areaMenuLabel(area)}"`)
        if (login.auth_type !== 'bearer') {
          setJustAddedId(login.id)
          return
        }
        // Open and focus it only once its token is saved, so the follow-up's refetch can't reset
        // an Auth Type change made in between.
        updateLogin.mutate(
          { id: login.id, payload: { auth_config: { type: 'bearer', token: `{{${login.token_variable_key}}}` } } },
          {
            onError: (e) => toastSaveError(e, `Auth for "${name}"`),
            onSettled: () => setJustAddedId(login.id),
          },
        )
      },
      onError: (error) => toastSaveError(error, `Login "${name}"`),
    })
  }

  function handleDelete() {
    deleteArea.mutate(area.id, {
      onSuccess: () => { setConfirmDelete(false); toast.success(`Area "${areaMenuLabel(area)}" deleted`) },
      onError: (error) => { setConfirmDelete(false); toastDeleteError(error, `Area "${areaMenuLabel(area)}"`) },
    })
  }

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3 rounded-md border border-border p-3">
      <div className="flex items-center gap-1 min-h-7">
        {renaming ? (
          <NameForm
            label="Area name"
            initial={areaMenuLabel(area)}
            submitLabel="Rename"
            pending={updateArea.isPending}
            onSubmit={rename}
            onCancel={() => setRenaming(false)}
          />
        ) : (
          <>
            <h3 id={headingId} className="text-sm font-medium truncate">{areaMenuLabel(area)}</h3>
            {canEdit && (
              <Button
                ref={renameRef}
                type="button"
                size="icon"
                variant="ghost"
                className="h-7 w-7 shrink-0"
                onClick={() => setRenaming(true)}
                aria-label={`Rename area ${areaMenuLabel(area)}`}
                title="Rename"
              >
                <Pencil className="h-3.5 w-3.5" />
              </Button>
            )}
            {canEdit && !area.is_default && (
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="h-7 w-7 shrink-0 text-muted-foreground hover:text-destructive"
                onClick={() => setConfirmDelete(true)}
                aria-label={`Delete area ${areaMenuLabel(area)}`}
                title="Delete"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            )}
          </>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Covers</p>
        {area.is_default ? (
          <p className="text-xs text-muted-foreground">Every endpoint no other area covers.</p>
        ) : treeError ? (
          <div className="flex items-center gap-2 text-xs text-red-700 dark:text-red-400" role="alert">
            <span>Couldn&apos;t load folders and endpoints.</span>
            <Button variant="outline" size="sm" className="h-7 px-2.5 text-xs" onClick={onRetryTree}>
              Try again
            </Button>
          </div>
        ) : !treeLoaded ? (
          <p className="text-xs text-muted-foreground">Loading folders and endpoints…</p>
        ) : targetCount === 0 ? (
          <p className="text-xs text-muted-foreground">No folders or endpoints yet, so this area covers nothing.</p>
        ) : (
          <ul className="flex flex-wrap gap-1" aria-label={`What ${areaMenuLabel(area)} covers`}>
            {folderTargets.slice(0, MAX_TARGETS_SHOWN).map((folder) => (
              <li key={folder.id} className="flex items-center gap-1 rounded border border-border/70 px-1.5 h-6 text-xs">
                <FolderIcon size={12} className="shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="truncate max-w-48">{folder.name}</span>
                <span className="sr-only">(folder)</span>
              </li>
            ))}
            {endpointTargets.slice(0, Math.max(0, MAX_TARGETS_SHOWN - folderTargets.length)).map((endpoint) => (
              <li key={endpoint.id} className="flex items-center gap-1 rounded border border-border/70 px-1.5 h-6 text-xs">
                <MethodBadge method={endpoint.method} className="w-auto text-[10px]" />
                <span className="font-mono truncate max-w-56">{endpoint.path}</span>
              </li>
            ))}
            {targetCount > MAX_TARGETS_SHOWN && (
              <li className="flex items-center px-1.5 h-6 text-xs text-muted-foreground">
                and {targetCount - MAX_TARGETS_SHOWN} more
              </li>
            )}
          </ul>
        )}
        {canEdit && !area.is_default && (
          <div>
            <Button variant="outline" size="sm" className="h-7 px-3 text-xs" onClick={() => setTargetsOpen(true)} disabled={!treeLoaded}>
              Choose folders and endpoints…
            </Button>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Logins</p>
        {area.logins.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No logins yet.
            {!area.is_default && ` Until it has one, its endpoints send your login in ${defaultAreaLabel ?? 'the default area'}.`}
          </p>
        ) : (
          <ul className="flex flex-col gap-1.5" aria-label={`Logins of ${areaMenuLabel(area)}`}>
            {area.logins.map((login) => (
              <AuthLoginRow
                key={login.id}
                project={project}
                area={area}
                login={login}
                canEdit={canEdit}
                isActive={login.id === activeLoginOf(area)?.id}
                isDefaultLogin={login.id === defaultLoginId}
                defaultOpen={loginsStartOpen}
                justAdded={login.id === justAddedId}
              />
            ))}
          </ul>
        )}
        {canEdit && (
          addingLogin ? (
            <NameForm
              label="Login name, e.g. Seller"
              submitLabel="Add"
              pending={createLogin.isPending}
              onSubmit={addLogin}
              onCancel={() => setAddingLogin(false)}
            />
          ) : (
            <div>
              <Button ref={addLoginRef} variant="ghost" size="sm" className="h-7 px-2 text-xs gap-1" onClick={() => setAddingLogin(true)}>
                <Plus size={12} aria-hidden="true" />
                Add login
              </Button>
            </div>
          )
        )}
      </div>

      {targetsOpen && (
        <AuthAreaTargetsDialog
          open={targetsOpen}
          onOpenChange={setTargetsOpen}
          projectId={project.id}
          area={area}
          areas={areas}
          folders={folders}
          endpoints={endpoints}
        />
      )}
      <DeleteConfirm
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Delete area "${areaMenuLabel(area)}"?`}
        description={`Its logins are deleted for everyone on the project. Its folders and endpoints go back to "${defaultAreaLabel ?? 'All endpoints'}", or to the area of a folder above them. Workflow steps set to Run as one of its logins go back to the active login.`}
        pending={deleteArea.isPending}
        onConfirm={handleDelete}
      />
    </section>
  )
}
