import { useRef, useState, type RefObject } from 'react'
import { Download, ListChecks, MoreHorizontal, PencilLine, Settings, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import type { Project } from '@/types/project'
import { downloadPostmanExport } from '@/lib/downloadPostmanExport'
import { projectCheckTabId } from '@/lib/folderCheck'
import { ContextMenu, ContextMenuTrigger, ContextMenuContent, ContextMenuItem } from '@/components/ui/context-menu'
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { useUpdateProject, useDeleteProject } from '@/features/projects/queries/useProjectMutations'
import { useUIStore } from '@/lib/store'
import { useFolderCheckStore } from '@/stores/folderCheckStore'
import { canEditProject } from '@/lib/permissions'
import { useFocusOnClose } from '@/hooks/useFocusOnClose'
import { FolderTreePanel } from '@/features/folders/components/FolderTreePanel'
import { ProjectNavItemRenameInput } from './ProjectNavItemRenameInput'
import { playEffect } from '@/lib/sakuga'
import { ProjectNavItemDeleteConfirm } from './ProjectNavItemDeleteConfirm'
import { ProjectSwitcher } from './ProjectSwitcher'

interface ProjectNavItemProps {
  /** The project the sidebar shows (one at a time). */
  project: Project
  /** Every project the member can open, for the switcher. */
  projects: Project[]
  hints: Map<string, string>
  onSelect: (id: string) => void
  onCreate: () => void
  createDisabled?: boolean
  onDeleted: (id: string) => void
  /** The switcher button; focus returns here after rename, a cancelled delete and create. */
  switcherRef?: RefObject<HTMLButtonElement | null>
}

/** The selected project's block in the sidebar: the switcher header with its gear and "…" menu, then its Endpoints tree. */
export function ProjectNavItem({ project, projects, hints, onSelect, onCreate, createDisabled, onDeleted, switcherRef }: ProjectNavItemProps) {
  const [isEditing, setIsEditing] = useState(false)
  const [isPendingDelete, setIsPendingDelete] = useState(false)
  const hint = hints.get(project.id)

  const openTab = useUIStore((s) => s.openTab)
  const updateProject = useUpdateProject()
  const deleteProject = useDeleteProject()
  const ownSwitcherRef = useRef<HTMLButtonElement>(null)
  const selectButtonRef = switcherRef ?? ownSwitcherRef
  const renameInputRef = useRef<HTMLInputElement>(null)
  // The rename input replaces this row, so the row's own buttons unmount while it's open — send
  // focus back to the switcher when it closes. The delete dialog does the same through `finalFocus`.
  useFocusOnClose(isEditing, selectButtonRef)
  const canEdit = canEditProject(project)
  // Renaming is the owner's (the server 404s anyone else, ADR 025).
  const isOwner = project.my_role === 'owner'

  function handleRenameCommit(newName: string) {
    updateProject.mutate(
      { id: project.id, payload: { name: newName } },
      {
        // The input is still on screen here (onSettled closes it next), so the effect has a box to play on.
        onSuccess: () => void playEffect(renameInputRef.current, 'rename'),
        onSettled: () => setIsEditing(false),
      },
    )
  }

  function handleOpenSettings() {
    openTab({ type: 'project', id: project.id, endpointId: '', projectId: project.id, label: project.name })
  }

  // The same download as Search everywhere's Export to Postman and the top bar's entry, for this project.
  function handleExport() {
    void downloadPostmanExport(project)
      .then((r) => toast.success(`Exported ${r.fileName}`))
      .catch(() => toast.error('Export failed'))
  }

  function handleCheckProject() {
    useFolderCheckStore.getState().request(projectCheckTabId(project.id))
    openTab({ type: 'folder-check', id: projectCheckTabId(project.id), endpointId: '', projectId: project.id, label: project.name })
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

  // One list for the "…" menu and the right-click menu. Renaming and deleting are the owner's
  // (the server 404s anyone else, ADR 025), so those entries are left out for other members.
  const menuEntries = [
    { key: 'settings', label: 'Settings', icon: <Settings size={12} className="shrink-0" />, onSelect: handleOpenSettings },
    ...(isOwner ? [{ key: 'rename', label: 'Rename', icon: <PencilLine size={12} className="shrink-0" />, onSelect: () => setIsEditing(true) }] : []),
    { key: 'export', label: 'Export to Postman', icon: <Download size={12} className="shrink-0" />, onSelect: handleExport },
    { key: 'check', label: 'Check project', icon: <ListChecks size={12} className="shrink-0" />, onSelect: handleCheckProject },
    ...(isOwner ? [{ key: 'delete', label: 'Delete', icon: <Trash2 size={12} className="shrink-0" />, onSelect: handleDeleteOpen, danger: true }] : []),
  ]
  const dangerClass = 'text-red-700 dark:text-red-400 focus:text-red-700 dark:focus:text-red-400'

  const deleteDialog = (
    <ProjectNavItemDeleteConfirm
      project={project}
      open={isPendingDelete}
      isPending={deleteProject.isPending}
      isError={deleteProject.isError}
      onConfirm={handleDeleteConfirm}
      onCancel={() => setIsPendingDelete(false)}
      // After a successful delete the header lingers until the list refetch drops it — focusing
      // its switcher would reopen a deleted project's list.
      finalFocus={deleteProject.isSuccess ? false : selectButtonRef}
    />
  )

  if (isEditing) {
    return (
      <ProjectNavItemRenameInput
        initialName={project.name}
        isPending={updateProject.isPending}
        inputRef={renameInputRef}
        onCommit={handleRenameCommit}
        onAbort={() => setIsEditing(false)}
      />
    )
  }

  return (
    <div>
      {/* Project header: the switcher, then the gear and the "…" menu, always visible (one project at a time). */}
      <ContextMenu>
      <ContextMenuTrigger>
      <div data-testid="project-row" className="h-8 px-1 flex items-center gap-0.5 border-b border-border/40">
        <ProjectSwitcher
          current={project}
          projects={projects}
          hints={hints}
          onSelect={onSelect}
          onCreate={onCreate}
          createDisabled={createDisabled}
          triggerRef={selectButtonRef}
        />
        {/* Project Settings (auth, headers, members, integrations) has no other opener in the sidebar (UX-settings-entry-hidden). */}
        <button
          type="button"
          className="shrink-0 w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground rounded-sm"
          onClick={handleOpenSettings}
          aria-label={`Open settings for ${project.name}${hint ? ` (${hint})` : ''}`}
          title="Project Settings"
        >
          <Settings size={12} />
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger
            className="shrink-0 w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground rounded-sm"
            aria-label={`More actions for ${project.name}${hint ? ` (${hint})` : ''}`}
            title="More actions"
          >
            <MoreHorizontal size={13} />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {menuEntries.map((entry) => (
              <DropdownMenuItem key={entry.key} className={entry.danger ? dangerClass : undefined} onClick={entry.onSelect}>
                {entry.icon}
                {entry.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      </ContextMenuTrigger>
      <ContextMenuContent>
        {menuEntries.map((entry) => (
          <ContextMenuItem key={entry.key} className={entry.danger ? dangerClass : undefined} onClick={entry.onSelect}>
            {entry.icon}
            {entry.label}
          </ContextMenuItem>
        ))}
      </ContextMenuContent>
      </ContextMenu>

      {/* The tree brings its own "Endpoints" heading; Resources and Workflows follow below it (WorkspacePage). */}
      <div className="pl-1">
        <FolderTreePanel projectId={project.id} canEdit={canEdit} />
      </div>
      {deleteDialog}
    </div>
  )
}
