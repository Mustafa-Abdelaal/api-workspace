import { useEffect } from 'react'
import { FoldVertical } from 'lucide-react'
import { useFolderList } from '@/features/folders/queries/useFolderList'
import { useSidebarFoldersStore, useHasOpenFolders } from '@/lib/sidebarFolders'
import { useAuthStore } from '@/lib/authStore'

interface CollapseAllFoldersButtonProps {
  projectId: string
  /** The panel's flag: typed filter text or a readiness filter is force-expanding the tree. */
  isFiltering: boolean
  onCollapse: () => void
}

/** Icon button in the Endpoints header that closes every open folder for this project.
 *  Shown to every member (viewers too), disabled while no folder is open or while a
 *  sidebar filter is on (it temporarily expands folders, which must not be collapsed
 *  away). Once the folder list has loaded, prunes stored ids of folders that no longer
 *  exist. */
export function CollapseAllFoldersButton({ projectId, isFiltering, onCollapse }: CollapseAllFoldersButtonProps) {
  const userId = useAuthStore((s) => s.user?.id ?? null)
  const { data: folders } = useFolderList(projectId)
  const hasOpen = useHasOpenFolders(projectId)
  const disabled = !hasOpen || isFiltering

  // Once the folder list has loaded, drop ids of folders that no longer exist. A list that
  // is still loading or failed leaves `folders` undefined, so nothing is pruned.
  useEffect(() => {
    if (!folders) return
    useSidebarFoldersStore.getState().keepOnly(userId, projectId, folders.map((f) => f.id))
  }, [folders, projectId, userId])

  function handleClick() {
    useSidebarFoldersStore.getState().collapseAll(userId, projectId)
    onCollapse()
  }

  return (
    <button
      type="button"
      className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground rounded-sm disabled:opacity-50 disabled:hover:text-muted-foreground"
      onClick={handleClick}
      disabled={disabled}
      aria-label="Collapse all folders"
      title="Collapse all folders"
    >
      <FoldVertical size={12} />
    </button>
  )
}
