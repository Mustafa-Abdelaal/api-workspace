import { useEffect, useMemo, useState } from 'react'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { PostmanImportTree } from '@/components/workspace/PostmanImportTree'
import { toImportPlanEndpoints, toImportPlanFolders } from '@/lib/endpointAuthTree'
import { buildTargetIndex, governingAreaId, ownerLabels, targetsFromSelection } from '@/lib/authAreas'
import { toastSaveError } from '@/lib/toastError'
import { useUpdateAuthArea } from '@/features/projects/queries/useAuthAreas'
import type { AuthArea } from '@/types/authArea'
import type { Endpoint } from '@/types/endpoint'
import type { Folder } from '@/types/folder'

interface AuthAreaTargetsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  projectId: string
  area: AuthArea
  areas: AuthArea[]
  folders: Folder[]
  /** The project's shared endpoints: an area is shared, so local-only endpoints can't be targets. */
  endpoints: Endpoint[]
}

/**
 * Picks the folders and endpoints an area covers (ADR 039 §1), with the same tri-state tree as
 * **Reassign endpoint auth…**. It opens with the endpoints this area governs today picked; a folder
 * whose every endpoint is picked is saved as a folder, so endpoints added to it later are covered.
 */
export function AuthAreaTargetsDialog({ open, onOpenChange, projectId, area, areas, folders, endpoints }: AuthAreaTargetsDialogProps) {
  const updateArea = useUpdateAuthArea(projectId)
  const index = useMemo(() => buildTargetIndex(areas), [areas])
  const foldersById = useMemo(() => new Map(folders.map((f) => [f.id, f])), [folders])
  const planFolders = useMemo(() => toImportPlanFolders(folders), [folders])
  const planEndpoints = useMemo(() => toImportPlanEndpoints(endpoints), [endpoints])

  const governed = useMemo(
    () => new Set(endpoints.filter((e) => governingAreaId(e, index, foldersById) === area.id).map((e) => e.id)),
    [endpoints, index, foldersById, area.id],
  )
  // Which other area covers a row today, so ticking it can't quietly move it out of that area.
  const rowLabels = useMemo(() => ownerLabels(area.id, areas, folders, endpoints), [area.id, areas, folders, endpoints])
  const [selectedIds, setSelectedIds] = useState<Set<string>>(governed)

  // Reseed once per open, so a refetch while it's open doesn't drop the picks in progress.
  const [seeded, setSeeded] = useState(false)
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot seed per open, guarded by `seeded`
    if (!open) { setSeeded(false); return }
    if (!seeded) {
      setSelectedIds(governed)
      setSeeded(true)
    }
  }, [open, seeded, governed])

  function handleSave() {
    updateArea.mutate(
      { id: area.id, payload: targetsFromSelection(area.id, selectedIds, folders, endpoints, index) },
      {
        onSuccess: () => onOpenChange(false),
        onError: (error) => toastSaveError(error, `"${area.name}"`),
      },
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md max-h-[85vh] overflow-y-auto overflow-x-hidden" resizable maximizable>
        <DialogHeader>
          <DialogTitle>Folders and endpoints in &ldquo;{area.name}&rdquo;</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-3 min-w-0">
          <p className="text-[11px] text-muted-foreground">
            A folder with every endpoint ticked is saved as the folder, so endpoints added to it later
            (by you or a sync push) are in this area too. The area named beside a folder or endpoint covers it today:
            ticking an endpoint another area covers moves it to this one, and what you leave out goes back to the area of its folder, or to the area that
            covers everything else.
            Local-only endpoints aren&apos;t listed: areas are shared with everyone on the project.
          </p>
          <PostmanImportTree
            folders={planFolders}
            endpoints={planEndpoints}
            selectedIds={selectedIds}
            onChange={setSelectedIds}
            rowLabels={rowLabels}
          />
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" className="h-8 text-xs" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button size="sm" className="h-8 text-xs" onClick={handleSave} disabled={updateArea.isPending}>
            {updateArea.isPending ? 'Saving…' : 'Save'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
