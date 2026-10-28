import { useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Plus } from 'lucide-react'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { RestrictedAccessNotice } from '@/components/RestrictedAccessNotice'
import { useAuthAreas, useCreateAuthArea } from '@/features/projects/queries/useAuthAreas'
import { useFolderList } from '@/features/folders/queries/useFolderList'
import { useEndpointList } from '@/features/endpoints/queries/useEndpointList'
import { BulkAuthReassignDialog } from './BulkAuthReassignDialog'
import { AuthAreaCard, NameForm } from './AuthAreaCard'
import type { Project } from '@/types/project'
import { canEditProject } from '@/lib/permissions'
import { toastSaveError } from '@/lib/toastError'
import { useFocusOnClose } from '@/hooks/useFocusOnClose'
import { defaultLoginOf } from '@/lib/authAreas'

interface AuthTabProps {
  project: Project
}

/**
 * Project Settings → Auth (ADR 039 §6): the project's auth areas, what each covers, and each
 * area's logins with their auth and login automation. It replaces the Default Auth and Login Token
 * Automation sections: the *Default* login of the default area is what they were.
 */
export function AuthTab({ project }: AuthTabProps) {
  const canEdit = canEditProject(project)
  const { data: areas, isLoading, isError, refetch } = useAuthAreas(project.id)
  const folderList = useFolderList(project.id)
  const endpointList = useEndpointList(project.id)
  const folders = useMemo(() => folderList.data ?? [], [folderList.data])
  const allEndpoints = useMemo(() => endpointList.data ?? [], [endpointList.data])
  const endpoints = useMemo(() => allEndpoints.filter((e) => !e.is_local), [allEndpoints])
  const createArea = useCreateAuthArea(project.id)
  const [addingArea, setAddingArea] = useState(false)
  const addAreaRef = useRef<HTMLButtonElement>(null)
  useFocusOnClose(addingArea, addAreaRef)
  const [bulkReassignOpen, setBulkReassignOpen] = useState(false)

  // The default area's first login stands in for the old Default Auth.
  const defaultLogin = areas ? defaultLoginOf(areas) : null
  const loginCount = areas?.reduce((n, a) => n + a.logins.length, 0) ?? 0

  function addArea(name: string) {
    createArea.mutate({ name }, {
      onSuccess: () => { setAddingArea(false); toast.success(`Area "${name}" added`) },
      onError: (error) => toastSaveError(error, `Area "${name}"`),
    })
  }

  return (
    <div className="flex flex-col gap-4 max-w-3xl">
      {!canEdit && <RestrictedAccessNotice resource="auth areas and logins" />}

      <div className="flex flex-col gap-1">
        <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Areas and logins</p>
        <p className="text-[11px] text-muted-foreground">
          An area is a set of folders and endpoints that log in the same way, such as a tenant API and a
          landlord API. Each area has one or more logins, such as Seller, Buyer and Admin: what they send
          and how they log in. One setup serves every environment and everyone on the project; put what
          differs (each environment&apos;s account) in <code className="font-mono">{'{{variables}}'}</code>.
        </p>
        <p className="text-[11px] text-muted-foreground">
          Every endpoint set to &ldquo;Inherit from Project&rdquo; sends its area&apos;s login, and logs in with it when
          that login has Login Token Automation. Each area sends your active login: its first one until you pick another
          (marked In use when the area has several). Pick another from the login switcher in the top bar, beside the
          environment (Alt+Shift+L cycles them); it logs in first when needed. Tokens are saved in your own variables, so
          your logins never change what teammates send.
        </p>
      </div>

      {isLoading && (
        <div className="flex flex-col gap-2" aria-label="Loading auth areas">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      )}

      {isError && (
        <div className="flex items-center gap-2 text-xs text-red-700 dark:text-red-400" role="alert">
          <span>Couldn&apos;t load this project&apos;s auth areas.</span>
          <Button variant="outline" size="sm" className="h-7 px-2.5 text-xs" onClick={() => void refetch()}>
            Try again
          </Button>
        </div>
      )}

      {areas && (
        <div className="flex flex-col gap-3">
          {areas.map((area) => (
            <AuthAreaCard
              key={area.id}
              project={project}
              area={area}
              areas={areas}
              folders={folders}
              endpoints={endpoints}
              canEdit={canEdit}
              defaultLoginId={defaultLogin?.id ?? null}
              loginsStartOpen={loginCount === 1}
              treeLoaded={folderList.isSuccess && endpointList.isSuccess}
              treeError={folderList.isError || endpointList.isError}
              onRetryTree={() => {
                if (folderList.isError) void folderList.refetch()
                if (endpointList.isError) void endpointList.refetch()
              }}
            />
          ))}
          {canEdit && (
            addingArea ? (
              <NameForm
                label="Area name, e.g. Landlord API"
                submitLabel="Add"
                pending={createArea.isPending}
                onSubmit={addArea}
                onCancel={() => setAddingArea(false)}
              />
            ) : (
              <div>
                <Button ref={addAreaRef} variant="outline" size="sm" className="h-7 px-3 text-xs gap-1" onClick={() => setAddingArea(true)}>
                  <Plus size={12} aria-hidden="true" />
                  Add area
                </Button>
              </div>
            )
          )}
        </div>
      )}

      {canEdit && (
        <div className="flex flex-col gap-1.5 pt-1 border-t border-border">
          <Label className="text-xs text-muted-foreground pt-3">Existing Endpoints</Label>
          <p className="text-[11px] text-muted-foreground">
            Select endpoints to switch their own auth to Inherit from Project (or No Auth) in one batch —
            e.g. select all, then deselect a login endpoint that needs its own auth.
          </p>
          <div>
            <Button
              variant="outline"
              size="sm"
              className="h-7 px-3 text-xs"
              onClick={() => setBulkReassignOpen(true)}
            >
              Reassign endpoint auth…
            </Button>
          </div>
        </div>
      )}
      <BulkAuthReassignDialog open={bulkReassignOpen} onOpenChange={setBulkReassignOpen} projectId={project.id} />
    </div>
  )
}
