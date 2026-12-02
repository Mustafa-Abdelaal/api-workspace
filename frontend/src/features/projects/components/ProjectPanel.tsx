import { useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { useProjectList } from '@/features/projects/queries/useProjectList'
import { endpointListQueryKey } from '@/features/endpoints/queries/useEndpointList'
import { folderListQueryKey } from '@/features/folders/queries/useFolderMutations'
import { useUIStore } from '@/lib/store'
import { useFocusOnClose } from '@/hooks/useFocusOnClose'
import { ProjectNavItem } from './ProjectNavItem'
import { ProjectSwitcher } from './ProjectSwitcher'
import { ProjectCreateInline } from './ProjectCreateInline'
import { projectHints } from '@/lib/projectDisambiguation'

/** The sidebar's project part: one project at a time, chosen through the switcher at the top. */
export function ProjectPanel() {
  const { data: projects, isLoading, isError } = useProjectList()
  const hints = projectHints(projects ?? [])
  const selectedProjectId = useUIStore((s) => s.selectedProjectId)
  const setSelectedProject = useUIStore((s) => s.setSelectedProject)
  const isCreating = useUIStore((s) => s.isCreatingProject)
  const setIsCreating = useUIStore((s) => s.setIsCreatingProject)
  const switcherRef = useRef<HTMLButtonElement>(null)
  useFocusOnClose(isCreating, switcherRef)
  const queryClient = useQueryClient()
  const selectedProject = projects?.find((p) => p.id === selectedProjectId)

  // `setSelectedProject` also moves the environment picker to that project (each account picks one per project).
  function handleSelect(id: string) {
    setSelectedProject(id)
    // The tree's queries don't refetch on their own when switching back to a cached project, so data
    // created through another channel (a second tab, direct API use) shows up on every switch.
    void queryClient.invalidateQueries({ queryKey: endpointListQueryKey(id) })
    void queryClient.invalidateQueries({ queryKey: folderListQueryKey(id) })
  }

  function handleCreated(id: string) {
    setIsCreating(false)
    setSelectedProject(id)
  }

  function handleDeleted(id: string) {
    if (selectedProjectId === id) {
      setSelectedProject(null)
    }
  }

  const hasProjects = !isLoading && !isError && (projects?.length ?? 0) > 0

  return (
    <div className="flex flex-col">
      {isLoading && (
        <div className="px-1 py-1 space-y-0.5">
          <Skeleton className="h-7 w-full" />
          <Skeleton className="h-7 w-4/5" />
        </div>
      )}

      {isError && (
        <p className="px-2 py-1 text-xs text-muted-foreground">Failed to load projects.</p>
      )}

      {!isLoading && !isError && projects?.length === 0 && (
        <div className="h-8 px-1 flex items-center justify-between border-b border-border/40">
          {!isCreating && <p className="px-1 text-xs text-muted-foreground">No projects yet.</p>}
          <button
            ref={switcherRef}
            type="button"
            className="ml-auto w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground rounded-sm"
            onClick={() => setIsCreating(true)}
            disabled={isCreating}
            aria-label="New project"
            title="New project"
          >
            <Plus size={13} />
          </button>
        </div>
      )}

      {hasProjects && !selectedProject && (
        <div className="h-8 px-1 flex items-center border-b border-border/40">
          <ProjectSwitcher
            current={undefined}
            projects={projects ?? []}
            hints={hints}
            onSelect={handleSelect}
            onCreate={() => setIsCreating(true)}
            createDisabled={isCreating}
            triggerRef={switcherRef}
          />
        </div>
      )}

      {isCreating && (
        <div className="px-1 pt-1">
          <ProjectCreateInline
            onCreated={handleCreated}
            onCancel={() => setIsCreating(false)}
          />
        </div>
      )}

      {hasProjects && selectedProject && (
        <ProjectNavItem
          project={selectedProject}
          projects={projects ?? []}
          hints={hints}
          onSelect={handleSelect}
          onCreate={() => setIsCreating(true)}
          createDisabled={isCreating}
          onDeleted={handleDeleted}
          switcherRef={switcherRef}
        />
      )}
    </div>
  )
}
