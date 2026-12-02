import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useEndpointList } from '@/features/endpoints/queries/useEndpointList'
import { useMoveEndpoint } from '@/features/endpoints/queries/useMoveEndpoint'
import { EndpointMoveDialog } from './EndpointMoveDialog'
import { useEndpointSelection } from '@/lib/endpointSelectionStore'
import { playUndo } from '@/lib/sakuga/playUndo'
import type { Endpoint } from '@/types/endpoint'

interface EndpointSelectionBarProps {
  projectId: string
}

function orderedSelectedIds(ids: string[], endpoints: Endpoint[]): string[] {
  if (typeof document !== 'undefined') {
    const domItems = Array.from(document.querySelectorAll<HTMLElement>('[data-tree-movable]'))
    const domOrder = domItems
      .map((el) => el.getAttribute('data-tree-id'))
      .filter((id): id is string => !!id)
    if (domOrder.length > 0) {
      const selected = new Set(ids)
      const ordered = domOrder.filter((id) => selected.has(id))
      const missing = ids.filter((id) => !ordered.includes(id))
      if (ordered.length > 0) return [...ordered, ...missing]
    }
  }
  const endpointOrder = endpoints.map((e) => e.id)
  const ordered = endpointOrder.filter((id) => ids.includes(id))
  const missing = ids.filter((id) => !ordered.includes(id))
  return [...ordered, ...missing]
}

export function EndpointSelectionBar({ projectId }: EndpointSelectionBarProps) {
  const ids = useEndpointSelection((s) => s.ids)
  const clear = useEndpointSelection((s) => s.clear)
  const { data: endpoints = [] } = useEndpointList(projectId)
  const moveEndpoint = useMoveEndpoint()

  useEffect(() => {
    if (endpoints.length === 0) return
    const valid = new Set(endpoints.map((e) => e.id))
    const current = useEndpointSelection.getState().ids
    const pruned = current.filter((id) => valid.has(id))
    if (pruned.length !== current.length) {
      useEndpointSelection.setState({ ids: pruned })
    }
  }, [endpoints])

  const validIds = ids.filter((id) => endpoints.some((e) => e.id === id))

  const [dialogOpen, setDialogOpen] = useState(false)

  useEffect(() => {
    return () => {
      useEndpointSelection.getState().clear()
    }
  }, [])

  if (validIds.length === 0) return null

  const firstEndpoint = endpoints.find((e) => validIds.includes(e.id))

  async function handleMove(
    folderId: string | null,
    order: number,
    folderPath: string[],
    targetName: string,
  ) {
    const ordered = orderedSelectedIds(validIds, endpoints)
    const toMove = ordered.filter((id) => {
      const ep = endpoints.find((e) => e.id === id)
      return !!ep && ep.folder_id !== folderId
    })
    if (toMove.length === 0) {
      setDialogOpen(false)
      return
    }
    const previous = toMove.map((id) => {
      const ep = endpoints.find((e) => e.id === id)!
      return { id, folder_id: ep.folder_id, order: ep.order }
    })

    let movedCount = 0
    let failed = false
    for (let i = 0; i < toMove.length; i++) {
      const id = toMove[i]
      try {
        await moveEndpoint.mutateAsync({ id, projectId, folder_id: folderId, order: order + i })
        movedCount++
      } catch {
        failed = true
        break
      }
    }

    setDialogOpen(false)

    if (failed) {
      toast.error(`Moved ${movedCount} of ${toMove.length}`)
      const movedSet = new Set(toMove.slice(0, movedCount))
      const remaining = validIds.filter((id) => !movedSet.has(id))
      useEndpointSelection.setState({ ids: remaining, anchorId: useEndpointSelection.getState().anchorId })
      return
    }

    toast.success(`Moved ${toMove.length} endpoint${toMove.length === 1 ? '' : 's'} to ${targetName}`, {
      action: {
        label: 'Undo',
        onClick: (event) => {
          playUndo(event)
          void (async () => {
            let failed = false
            for (const p of previous) {
              try {
                await moveEndpoint.mutateAsync({ id: p.id, projectId, folder_id: p.folder_id, order: p.order })
              } catch {
                failed = true
              }
            }
            if (failed) toast.error('Undo incomplete')
          })()
        },
      },
    })
    clear()
    const firstMoved = toMove[0]
    requestAnimationFrame(() => {
      for (const treeId of [firstMoved, ...folderPath]) {
        const target = document.querySelector<HTMLElement>(`[data-tree-id="${treeId}"]`)
        if (target) {
          target.focus()
          return
        }
      }
    })
  }

  return (
    <>
      <div
        role="toolbar"
        aria-label="Selected endpoints"
        className="sticky bottom-0 z-10 flex h-8 items-center gap-2 border-t border-border bg-background px-2"
      >
        <Tooltip>
          <TooltipTrigger
            className="inline-flex h-5 min-w-5 items-center justify-center rounded-sm bg-primary/10 px-1 text-xs font-medium text-primary"
          >
            {validIds.length}
          </TooltipTrigger>
          <TooltipContent side="top">
            {validIds.length} endpoint{validIds.length === 1 ? '' : 's'} selected
          </TooltipContent>
        </Tooltip>
        <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => setDialogOpen(true)}>
          Move to…
        </Button>
        <Tooltip>
          <TooltipTrigger
            className="ml-auto inline-flex h-6 w-6 items-center justify-center rounded-sm text-muted-foreground hover:text-foreground"
            aria-label="Clear selection"
            onClick={() => clear()}
          >
            <X size={12} aria-hidden />
          </TooltipTrigger>
          <TooltipContent side="top">Clear selection</TooltipContent>
        </Tooltip>
      </div>
      {firstEndpoint && (
        <EndpointMoveDialog
          endpoint={firstEndpoint}
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          title={`Move ${validIds.length} endpoint${validIds.length === 1 ? '' : 's'} to…`}
          movingIds={validIds}
          onMove={handleMove}
        />
      )}
    </>
  )
}
