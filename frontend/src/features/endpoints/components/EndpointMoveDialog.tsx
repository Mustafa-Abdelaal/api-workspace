import { useState } from 'react'
import { FolderPlus } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { FolderTreePicker } from '@/features/folders/components/FolderTreePicker'
import { useFolderList } from '@/features/folders/queries/useFolderList'
import { useCreateFolder } from '@/features/folders/queries/useFolderMutations'
import { useEndpointList } from '@/features/endpoints/queries/useEndpointList'
import type { Endpoint } from '@/types/endpoint'

interface EndpointMoveDialogProps {
  endpoint: Endpoint
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Overrides the `Move "…" to…` title text (bulk move). */
  title?: string
  /** Ids excluded from the sibling-order calculation in addition to `endpoint.id`
   *  (the other endpoints in a bulk move). */
  movingIds?: string[]
  /** The target folder (`null` = root), the order that puts the endpoint last in it, the
   *  target's folder ids from itself up to its root ancestor (empty for root), and the target's
   *  display name (`'root'` for null). */
  onMove: (folderId: string | null, order: number, folderPath: string[], targetName: string) => void
}

/**
 * "Move to…" for an endpoint (UX-endpoint-move-no-visible) — the keyboard- and click-reachable
 * equivalent of dragging it onto a folder, like `FolderRow`'s folder Move dialog.
 */
export function EndpointMoveDialog({ endpoint, open, onOpenChange, title, movingIds, onMove }: EndpointMoveDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="text-sm font-medium">
            {title ?? `Move “${endpoint.name ?? endpoint.path}” to…`}
          </DialogTitle>
        </DialogHeader>
        <MoveTargets endpoint={endpoint} movingIds={movingIds} onMove={onMove} />
      </DialogContent>
    </Dialog>
  )
}

// Mounted only while the dialog is open, so a sidebar of endpoint rows doesn't hold one folder
// and endpoint list subscription per row (audit 2026-08-17 §5 P2).
function MoveTargets({ endpoint, movingIds, onMove }: Pick<EndpointMoveDialogProps, 'endpoint' | 'movingIds' | 'onMove'>) {
  const { data: folders = [] } = useFolderList(endpoint.project_id)
  const { data: endpoints = [] } = useEndpointList(endpoint.project_id)
  const createFolder = useCreateFolder(endpoint.project_id)
  const [isNaming, setIsNaming] = useState(false)
  const [newName, setNewName] = useState('')

  // The empty state's New folder: creates a root folder, then moves the endpoint into it (a new
  // folder has no siblings, so order 0 and a one-folder path).
  function handleCreate() {
    const name = newName.trim()
    if (!name || createFolder.isPending) return
    createFolder.mutate(
      { name },
      {
        onSuccess: (folder) => onMove(folder.id, 0, [folder.id], folder.name),
        onError: () => toast.error(`Couldn't create "${name}"`),
      },
    )
  }

  function handleChange(folderId: string | null) {
    // Last in the target folder — the same order a drop onto a folder row gives.
    const excluded = new Set([endpoint.id, ...(movingIds ?? [])])
    const siblings = endpoints.filter((e) => e.folder_id === folderId && !excluded.has(e.id))
    const folderPath: string[] = []
    for (let f = folders.find((x) => x.id === folderId); f; f = folders.find((x) => x.id === f?.parent_id)) {
      if (folderPath.includes(f.id)) break
      folderPath.push(f.id)
    }
    const targetName = folders.find((x) => x.id === folderId)?.name ?? 'root'
    onMove(folderId, siblings.length > 0 ? Math.max(...siblings.map((e) => e.order)) + 1 : 0, folderPath, targetName)
  }

  if (folders.length === 0) {
    const help = 'Or use New folder in the sidebar.'
    return (
      <div className="flex flex-col gap-2">
        <DialogDescription className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Tooltip>
            <TooltipTrigger
              className="inline-flex h-6 w-6 -ml-1.5 items-center justify-center rounded-sm text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label="How to add a folder"
            >
              <FolderPlus size={12} aria-hidden />
            </TooltipTrigger>
            <TooltipContent side="bottom" align="start" className="max-w-sm">
              {help}
            </TooltipContent>
          </Tooltip>
          No folders yet
          <span className="sr-only">{help}</span>
        </DialogDescription>
        {isNaming ? (
          <form
            className="flex items-center gap-1.5"
            onSubmit={(e) => { e.preventDefault(); handleCreate() }}
          >
            <Input
              autoFocus
              className="h-7 text-xs"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              aria-label="New folder name"
              placeholder="Folder name"
            />
            <Button type="submit" size="sm" className="h-7 text-xs" disabled={!newName.trim() || createFolder.isPending}>
              Create and move
            </Button>
          </form>
        ) : (
          <Button type="button" variant="outline" size="sm" className="h-7 self-start text-xs gap-1.5" onClick={() => setIsNaming(true)}>
            <FolderPlus size={12} aria-hidden />
            New folder
          </Button>
        )}
      </div>
    )
  }

  return <FolderTreePicker folders={folders} value={endpoint.folder_id} onChange={handleChange} defaultOpen />
}
