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
import type { SaveStatus, WorkspaceTab } from '@/lib/store'

/** An endpoint or Workflow tab whose edits would be lost by closing it. */
export function hasUnsavedEdits(tab: WorkspaceTab, saveStatusByTab: Record<string, SaveStatus>): boolean {
  return (tab.type === 'endpoint' || tab.type === 'scenario') && saveStatusByTab[tab.id] === 'unsaved'
}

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
  const discardScenarioDraft = useUIStore((s) => s.discardScenarioDraft)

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
    if (tab && hasUnsavedEdits(tab, saveStatusByTab)) {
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
            {pendingClose?.type === 'scenario'
              ? 'This workflow has unsaved changes. Cancel to go back and save it, or discard the changes and close.'
              : `\u201c${pendingCloseEndpoint?.name || pendingCloseEndpoint?.path || 'This endpoint'}\u201d has unsaved changes. Save them before closing, or discard them?`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => setPendingClose(null)}>Cancel</AlertDialogCancel>
          <Button
            variant="outline"
            className="h-8 text-xs border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
            onClick={() => {
              if (!pendingClose) return
              // closeTab keeps a workflow's draft for reopening, so Discard drops it explicitly.
              if (pendingClose.type === 'endpoint') clearDraft(pendingClose.id)
              else discardScenarioDraft(pendingClose.id)
              closeTab(pendingClose.id)
              setPendingClose(null)
            }}
          >
            Discard changes
          </Button>
          {pendingClose?.type !== 'scenario' && (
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
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )

  return { requestClose, dialog }
}
