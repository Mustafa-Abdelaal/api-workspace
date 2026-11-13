import { useRef } from 'react'
import { FolderKanban, Plus } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { useProjectList } from '@/features/projects/queries/useProjectList'
import { useUIStore } from '@/lib/store'
import { useFocusOnClose } from '@/hooks/useFocusOnClose'
import { ProjectNavItem } from './ProjectNavItem'
import { ProjectCreateInline } from './ProjectCreateInline'
import { projectHints } from '@/lib/projectDisambiguation'

export function ProjectPanel() {
  const { data: projects, isLoading, isError } = useProjectList()
  const hints = projectHints(projects ?? [])
  const selectedProjectId = useUIStore((s) => s.selectedProjectId)
  const setSelectedProject = useUIStore((s) => s.setSelectedProject)
  const isCreating = useUIStore((s) => s.isCreatingProject)
  const setIsCreating = useUIStore((s) => s.setIsCreatingProject)
  const newProjectButtonRef = useRef<HTMLButtonElement>(null)
  useFocusOnClose(isCreating, newProjectButtonRef)

  function handleCreated(id: string) {
    setIsCreating(false)
    setSelectedProject(id)
  }

  function handleDeleted(id: string) {
    if (selectedProjectId === id) {
      setSelectedProject(null)
    }
  }

  return (
    <div className="flex flex-col">
      {/* Section header */}
      <div className="px-2 py-1.5 flex items-center justify-between shrink-0 border-b border-border/40">
        <span className="flex items-center gap-1 text-[10px] font-semibold text-muted-foreground uppercase tracking-widest">
          <FolderKanban size={10} />
          Projects
        </span>
        <button
          ref={newProjectButtonRef}
          className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground rounded-sm"
          onClick={() => setIsCreating(true)}
          disabled={isCreating}
          aria-label="New project"
          title="New project"
        >
          <Plus size={13} />
        </button>
      </div>

      {/* List */}
      <div className="px-1 space-y-0.5">
        {isLoading && (
          <>
            <Skeleton className="h-7 w-full" />
            <Skeleton className="h-7 w-4/5" />
            <Skeleton className="h-7 w-3/5" />
          </>
        )}

        {isError && (
          <p className="px-2 py-1 text-xs text-muted-foreground">Failed to load projects.</p>
        )}

        {!isLoading && !isError && projects?.length === 0 && !isCreating && (
          <p className="px-2 py-1 text-xs text-muted-foreground">No projects yet.</p>
        )}

        {!isLoading &&
          !isError &&
          projects?.map((project) => (
            <ProjectNavItem
              key={project.id}
              project={project}
              isSelected={selectedProjectId === project.id}
              onSelect={setSelectedProject}
              onDeleted={handleDeleted}
              hint={hints.get(project.id)}
            />
          ))}

        {isCreating && (
          <ProjectCreateInline
            onCreated={handleCreated}
            onCancel={() => setIsCreating(false)}
          />
        )}
      </div>
    </div>
  )
}
