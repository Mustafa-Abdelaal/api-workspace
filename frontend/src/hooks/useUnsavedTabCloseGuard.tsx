import { useState } from 'react'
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
import { Button } from '@/components/ui/button'
import { useSaveEndpointDraft } from '@/hooks/useSaveEndpointDraft'
import { useEndpointList } from '@/features/endpoints/queries/useEndpointList'
import { useUIStore } from '@/lib/store'
import type { WorkspaceTab } from '@/lib/store'

/**
 * Guards closing a single endpoint tab that still has unsaved edits — shared by every
 * place a tab can be closed (TabBar's own × button and overflow-menu row, WorkspacePage's
 * Ctrl+W/Cmd+W, and the Electron IPC close-tab handler) so none of them can bypass the
 * "auto-save was removed" protection by calling the store's closeTab() directly. Before
 * this, only the tab-strip's × button checked `saveStatus` first — Ctrl+W and the
 * Electron menu shortcut discarded an unsaved edit with zero warning (2026-08-30 harden
 * pass, following the manual-save rework shipped the same day).
 */
export function useUnsavedTabCloseGuard() {
  const openTabs = useUIStore((s) => s.openTabs)
  const saveStatusByTab = useUIStore((s) => s.saveStatus)
  const closeTab = useUIStore((s) => s.closeTab)
  const clearDraft = useUIStore((s) => s.clearDraft)

  const [pendingClose, setPendingClose] = useState<WorkspaceTab | null>(null)
  const { data: pendingCloseEndpoints } = useEndpointList(
    pendingClose?.type === 'endpoint' ? pendingClose.projectId : '',
  )
  const pendingCloseEndpoint = pendingClose?.type === 'endpoint'
    ? pendingCloseEndpoints?.find((e) => e.id === pendingClose.endpointId)
    : undefined
  const { save: savePendingClose, isSaving: isSavingPendingClose } = useSaveEndpointDraft(
    pendingClose?.id ?? '',
    pendingClose?.projectId ?? '',
    pendingCloseEndpoint,
  )

  function requestClose(id: string) {
    const tab = openTabs.find((t) => t.id === id)
    if (tab?.type === 'endpoint' && saveStatusByTab[id] === 'unsaved') {
      setPendingClose(tab)
      return
    }
    closeTab(id)
  }

  const dialog = (
    <AlertDialog open={pendingClose !== null} onOpenChange={(open) => { if (!open) setPendingClose(null) }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Unsaved changes</AlertDialogTitle>
          <AlertDialogDescription>
            &ldquo;{pendingCloseEndpoint?.name || pendingCloseEndpoint?.path || 'This endpoint'}&rdquo; has unsaved
            changes. Save them before closing, or discard them?
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => setPendingClose(null)}>Cancel</AlertDialogCancel>
          <Button
            variant="outline"
            className="h-8 text-xs border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
            onClick={() => {
              if (!pendingClose) return
              clearDraft(pendingClose.id)
              closeTab(pendingClose.id)
              setPendingClose(null)
            }}
          >
            Discard changes
          </Button>
          <AlertDialogAction
            disabled={isSavingPendingClose}
            onClick={() => {
              if (!pendingClose) return
              savePendingClose((ok) => {
                if (ok) {
                  closeTab(pendingClose.id)
                  setPendingClose(null)
                }
              })
            }}
          >
            {isSavingPendingClose ? 'Saving…' : 'Save and close'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )

  return { requestClose, dialog }
}
