import { useState } from 'react'
import { cn } from '@/lib/utils'
import type { Project } from '@/types/project'
import { useUpdateProject, useDeleteProject } from '@/features/projects/queries/useProjectMutations'
import { ProjectNavItemRenameInput } from './ProjectNavItemRenameInput'
import { ProjectNavItemDeleteConfirm } from './ProjectNavItemDeleteConfirm'

interface ProjectNavItemProps {
  project: Project
  isSelected: boolean
  onSelect: (id: string) => void
  onDeleted: (id: string) => void
}

export function ProjectNavItem({ project, isSelected, onSelect, onDeleted }: ProjectNavItemProps) {
  const [isEditing, setIsEditing] = useState(false)
  const [isPendingDelete, setIsPendingDelete] = useState(false)

  const updateProject = useUpdateProject()
  const deleteProject = useDeleteProject()

  function handleRenameCommit(newName: string) {
    updateProject.mutate(
      { id: project.id, payload: { name: newName } },
      { onSettled: () => setIsEditing(false) },
    )
  }

  function handleDeleteConfirm() {
    deleteProject.mutate(project.id, {
      onSuccess: () => onDeleted(project.id),
      // onSettled (not onError) — reset regardless of outcome.
      // On success the confirmation immediately disappears while the list
      // refetches in the background; on error the user can retry.
      onSettled: () => setIsPendingDelete(false),
    })
  }

  if (isPendingDelete) {
    return (
      <ProjectNavItemDeleteConfirm
        projectName={project.name}
        isPending={deleteProject.isPending}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setIsPendingDelete(false)}
      />
    )
  }

  if (isEditing) {
    return (
      <ProjectNavItemRenameInput
        initialName={project.name}
        isPending={updateProject.isPending}
        onCommit={handleRenameCommit}
        onAbort={() => setIsEditing(false)}
      />
    )
  }

  return (
    <div
      role="button"
      tabIndex={0}
      className={cn(
        'h-7 px-2 flex items-center gap-1.5 rounded-sm text-sm cursor-pointer group',
        'hover:bg-accent hover:text-accent-foreground',
        isSelected && 'bg-accent text-accent-foreground',
      )}
      onClick={() => onSelect(project.id)}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onSelect(project.id)}
    >
      <span className="flex-1 truncate">{project.name}</span>
      <span className="shrink-0 hidden group-hover:flex gap-1">
        <button
          className="text-muted-foreground hover:text-foreground text-xs px-1"
          onClick={(e) => {
            e.stopPropagation()
            setIsEditing(true)
          }}
          aria-label={`Rename ${project.name}`}
        >
          ✎
        </button>
        <button
          className="text-muted-foreground hover:text-red-400 text-xs px-1"
          onClick={(e) => {
            e.stopPropagation()
            setIsPendingDelete(true)
          }}
          aria-label={`Delete ${project.name}`}
        >
          ✕
        </button>
      </span>
    </div>
  )
}
