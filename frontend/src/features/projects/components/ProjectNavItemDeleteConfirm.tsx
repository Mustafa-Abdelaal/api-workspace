import type { RefObject } from 'react'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogAction,
  AlertDialogCancel,
} from '@/components/ui/alert-dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { useEndpointList } from '@/features/endpoints/queries/useEndpointList'
import { useFolderList } from '@/features/folders/queries/useFolderList'
import { useResourceList } from '@/features/resources/queries/useResourceList'
import { useScenarioSuiteList } from '@/features/scenarios/queries/useScenarioSuiteList'
import { useEnvironmentList } from '@/features/variables/queries/useEnvironments'
import { useProjectIntegrations } from '@/features/projects/queries/useProjectIntegrations'
import type { Project } from '@/types/project'

interface ProjectNavItemDeleteConfirmProps {
  project: Project
  open: boolean
  isPending: boolean
  isError: boolean
  onConfirm: () => void
  onCancel: () => void
  /** Where focus goes once the dialog closes — the row's Delete button is hidden by then. */
  finalFocus: RefObject<HTMLElement | null> | false
}

export function ProjectNavItemDeleteConfirm({
  project,
  open,
  isPending,
  isError,
  onConfirm,
  onCancel,
  finalFocus,
}: ProjectNavItemDeleteConfirmProps) {
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !isPending) onCancel()
      }}
    >
      <AlertDialogContent finalFocus={finalFocus}>
        {/* Mounted only while the dialog is open, so the counts are fetched for it and no sooner. */}
        <ProjectDeleteBody
          project={project}
          isPending={isPending}
          isError={isError}
          onConfirm={onConfirm}
          onCancel={onCancel}
        />
      </AlertDialogContent>
    </AlertDialog>
  )
}

function countOf(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}

function ProjectDeleteBody({
  project,
  isPending,
  isError,
  onConfirm,
  onCancel,
}: Omit<ProjectNavItemDeleteConfirmProps, 'open' | 'finalFocus'>) {
  // The lists the workspace already loads, counted here — each is the project's full list, so the
  // counts are exact (no backend counting endpoint needed).
  const endpoints = useEndpointList(project.id)
  const folders = useFolderList(project.id)
  const resources = useResourceList(project.id)
  const workflows = useScenarioSuiteList(project.id)
  const environments = useEnvironmentList(project.id)
  // The one cascade that reaches outside the app: the backend's CI push token stops working.
  const integrations = useProjectIntegrations(project.id)
  const queries = [endpoints, folders, resources, workflows, environments, integrations]
  const isCounting = queries.some((q) => q.isLoading)
  const countFailed = queries.some((q) => q.isError)
  const otherMembers = Math.max(project.member_count - 1, 0)

  const lines: string[] = []
  if (endpoints.data?.length) lines.push(`${countOf(endpoints.data.length, 'endpoint', 'endpoints')}, with their examples and history`)
  if (folders.data?.length) lines.push(countOf(folders.data.length, 'folder', 'folders'))
  if (resources.data?.length) lines.push(countOf(resources.data.length, 'Resource', 'Resources'))
  if (workflows.data?.length) lines.push(`${countOf(workflows.data.length, 'Workflow', 'Workflows')} and their runs`)
  if (environments.data?.length) lines.push(`${countOf(environments.data.length, 'environment', 'environments')} and their variables`)
  if (integrations.data?.length) lines.push('Source Sync connection — pushes with its token stop working')
  if (otherMembers > 0) lines.push(`${countOf(otherMembers, 'member loses', 'members lose')} access`)

  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle className="break-words">Delete project &ldquo;{project.name}&rdquo;?</AlertDialogTitle>
        <AlertDialogDescription>
          This permanently deletes the project and everything in it, including its settings and
          variables. It can&rsquo;t be undone.
        </AlertDialogDescription>
      </AlertDialogHeader>

      {isCounting ? (
        <div className="flex flex-col gap-1.5">
          <span className="sr-only">Counting what&rsquo;s in this project…</span>
          <Skeleton className="h-3.5 w-3/4" />
          <Skeleton className="h-3.5 w-1/2" />
          <Skeleton className="h-3.5 w-2/3" />
        </div>
      ) : (
        lines.length > 0 && (
          <ul aria-label="Deleted with it" className="flex flex-col gap-0.5 pl-4 list-disc text-xs text-foreground">
            {lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        )
      )}
      {countFailed && (
        <p className="text-xs text-muted-foreground">Some counts couldn&rsquo;t be loaded.</p>
      )}
      {isError && (
        <p role="alert" className="text-xs text-red-700 dark:text-red-400">
          Couldn&rsquo;t delete the project. Try again.
        </p>
      )}

      <AlertDialogFooter>
        <AlertDialogCancel onClick={onCancel} disabled={isPending}>
          Cancel
        </AlertDialogCancel>
        <AlertDialogAction
          className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
          onClick={onConfirm}
          disabled={isPending || isCounting}
        >
          {isPending ? 'Deleting…' : 'Delete project'}
        </AlertDialogAction>
      </AlertDialogFooter>
    </>
  )
}
