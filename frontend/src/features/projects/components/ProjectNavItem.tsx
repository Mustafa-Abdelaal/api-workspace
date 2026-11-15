import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ChevronDown, ChevronRight, Settings, Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { VerifiedBadge } from '@/components/VerifiedBadge'
import { endpointListQueryKey } from '@/features/endpoints/queries/useEndpointList'
import { folderListQueryKey } from '@/features/folders/queries/useFolderMutations'

const PROJECT_AVATAR_COLORS = [
  'bg-blue-700',
  'bg-green-700',
  'bg-yellow-700',
  'bg-orange-700',
  'bg-red-700',
  'bg-purple-700',
  'bg-pink-700',
  'bg-cyan-700',
] as const

function projectAvatarColor(name: string): string {
  let hash = 0
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0
  }
  return PROJECT_AVATAR_COLORS[Math.abs(hash) % PROJECT_AVATAR_COLORS.length]
}
import type { Project } from '@/types/project'
import { useUpdateProject, useDeleteProject } from '@/features/projects/queries/useProjectMutations'
import { useUIStore } from '@/lib/store'
import { canEditProject } from '@/lib/permissions'
import { useFocusOnClose } from '@/hooks/useFocusOnClose'
import { FolderTreePanel } from '@/features/folders/components/FolderTreePanel'
import { ProjectNavItemRenameInput } from './ProjectNavItemRenameInput'
import { ProjectNavItemDeleteConfirm } from './ProjectNavItemDeleteConfirm'

interface ProjectNavItemProps {
  project: Project
  isSelected: boolean
  onSelect: (id: string) => void
  onDeleted: (id: string) => void
  hint?: string
}

export function ProjectNavItem({ project, isSelected, onSelect, onDeleted, hint }: ProjectNavItemProps) {
  const [isEditing, setIsEditing] = useState(false)
  const [isPendingDelete, setIsPendingDelete] = useState(false)
  // Tracks whether the endpoint list is open. Auto-expands when this project
  // becomes selected, so clicking a project immediately reveals its endpoints.
  const [isExpanded, setIsExpanded] = useState(isSelected)

  useEffect(() => {
    // Auto-expand when this project becomes selected. Intentional setState in
    // effect: isSelected comes from the parent, setIsExpanded is local — no
    // infinite loop risk. The disable suppresses the react-hooks/set-state-in-effect
    // lint rule which can't distinguish safe from unsafe patterns here.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (isSelected) setIsExpanded(true)
  }, [isSelected])

  // Search everywhere's "New folder" needs the tree on screen: open it when the request is for this project.
  const hasPendingNewFolder = useUIStore((s) => s.pendingNewFolderProjectId === project.id)
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- synchronizing to a cross-panel store request, same as the auto-expand above
    if (hasPendingNewFolder) setIsExpanded(true)
  }, [hasPendingNewFolder])

  const openTab = useUIStore((s) => s.openTab)
  const updateProject = useUpdateProject()
  const deleteProject = useDeleteProject()
  const selectButtonRef = useRef<HTMLButtonElement>(null)
  // The rename input replaces this row, so the row's own buttons unmount while it's open — send
  // focus back to the row when it closes. The delete dialog does the same through `finalFocus`.
  // Not to the Delete button: it is display:none until the row has focus within, so focus() is
  // a no-op.
  useFocusOnClose(isEditing, selectButtonRef)
  const canEdit = canEditProject(project)
  // Renaming is the owner's (the server 404s anyone else, ADR 025).
  const isOwner = project.my_role === 'owner'
  const queryClient = useQueryClient()

  function handleSelect() {
    onSelect(project.id)
    // FolderTreePanel mounts once (on first select/auto-select) and never
    // unmounts, so its endpoint/folder queries never naturally refetch —
    // refresh on every row interaction so data created via another channel
    // (a second tab, direct API use) becomes visible without a full reload.
    void queryClient.invalidateQueries({ queryKey: endpointListQueryKey(project.id) })
    void queryClient.invalidateQueries({ queryKey: folderListQueryKey(project.id) })
  }

  function handleRenameCommit(newName: string) {
    updateProject.mutate(
      { id: project.id, payload: { name: newName } },
      { onSettled: () => setIsEditing(false) },
    )
  }

  function handleDeleteOpen() {
    deleteProject.reset()
    setIsPendingDelete(true)
  }

  function handleDeleteConfirm() {
    deleteProject.mutate(project.id, {
      // The dialog closes while the list refetches in the background. On error it stays open
      // with the error, so the user can retry or cancel.
      onSuccess: () => {
        setIsPendingDelete(false)
        onDeleted(project.id)
      },
    })
  }

  const deleteDialog = (
    <ProjectNavItemDeleteConfirm
      project={project}
      open={isPendingDelete}
      isPending={deleteProject.isPending}
      isError={deleteProject.isError}
      onConfirm={handleDeleteConfirm}
      onCancel={() => setIsPendingDelete(false)}
      // After a successful delete the row lingers until the list refetch drops it — focusing it
      // would let Enter select the deleted project.
      finalFocus={deleteProject.isSuccess ? false : selectButtonRef}
    />
  )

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
    <div>
      {/* Project row */}
      <div
        data-testid="project-row"
        className={cn(
          'h-7 px-2 flex items-center gap-1.5 rounded-sm text-sm group',
          'hover:bg-accent hover:text-accent-foreground',
          isSelected && 'bg-accent text-accent-foreground',
        )}
      >
        {/* Expand/collapse chevron — always rendered so any expanded project
            can be collapsed independently of which project is selected */}
        <button
          className={cn(
            'shrink-0 w-6 h-6 text-muted-foreground hover:text-foreground flex items-center justify-center transition-opacity',
            isExpanded ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100',
          )}
          onClick={() => setIsExpanded((v) => !v)}
          aria-label={isExpanded ? 'Collapse endpoints' : 'Expand endpoints'}
        >
          {isExpanded ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
        </button>
        <button
          ref={selectButtonRef}
          type="button"
          className="flex-1 min-w-0 flex items-center gap-1.5 text-left rounded-sm cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={handleSelect}
          aria-label={`Select project ${project.name}${hint ? ` (${hint})` : ''}`}
        >
          <span
            className={cn(
              'shrink-0 w-4 h-4 rounded-sm flex items-center justify-center text-[10px] font-bold text-white select-none',
              projectAvatarColor(project.name),
            )}
            aria-hidden
          >
            {project.name.charAt(0).toUpperCase()}
          </span>
          <span className="flex min-w-0 shrink items-center gap-1" title={hint ? `${project.name} — ${hint}` : project.name}>
            <span
              className="min-w-0 flex-1 truncate"
              onDoubleClick={isOwner ? (e) => { e.stopPropagation(); setIsEditing(true) } : undefined}
            >
              {project.name}
            </span>
            {project.is_verified && <VerifiedBadge title="Verified project — this is the canonical version" />}
            {hint && <span className="min-w-0 max-w-[50%] truncate whitespace-nowrap text-muted-foreground" aria-hidden>{hint}</span>}
          </span>
          {/* Big spacer — keeps the badge pinned right next to the name instead of
              drifting to the row's far edge, while still pushing the hover-only
              actions cluster below all the way to the right. */}
          <span className="flex-1" aria-hidden />
        </button>
        {/* The gear stays visible on the selected project: Project Settings (auth, headers,
            members, integrations) has no other opener in the sidebar (UX-settings-entry-hidden). */}
        <button
          className={cn(
            'shrink-0 w-6 h-6 items-center justify-center text-muted-foreground hover:text-foreground rounded-sm',
            isSelected ? 'flex' : 'hidden group-hover:flex group-focus-within:flex',
          )}
          onClick={() => openTab({ type: 'project', id: project.id, endpointId: '', projectId: project.id, label: project.name })}
          aria-label={`Open settings for ${project.name}${hint ? ` (${hint})` : ''}`}
          title="Project Settings"
        >
          <Settings size={11} />
        </button>
        <span className="shrink-0 hidden group-hover:flex group-focus-within:flex gap-1">
          {/* Deleting is the owner's (the server 404s anyone else). */}
          {isOwner && (
            <button
              className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-red-700 dark:hover:text-red-400 rounded-sm"
              onClick={handleDeleteOpen}
              aria-label={`Delete ${project.name}${hint ? ` (${hint})` : ''}`}
            >
              <Trash2 size={11} />
            </button>
          )}
        </span>
      </div>

      {/* Inline endpoint list — expansion is independent of selection.
          Both projects can be expanded simultaneously, just like VS Code / Postman. */}
      {isExpanded && (
        <div className="ml-3 border-l border-border/50 pl-1">
          <FolderTreePanel projectId={project.id} canEdit={canEdit} />
        </div>
      )}
      {deleteDialog}
    </div>
  )
}
