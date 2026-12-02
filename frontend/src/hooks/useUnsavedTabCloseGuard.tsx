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
import { useScenarioSuiteList } from '@/features/scenarios/queries/useScenarioSuiteList'
import { useProjectList } from '@/features/projects/queries/useProjectList'
import { canEditProject } from '@/lib/permissions'
import { useUIStore } from '@/lib/store'
import type { SaveStatus, WorkspaceTab } from '@/lib/store'

/** An endpoint or Workflow tab whose edits would be lost by closing it. */
export function hasUnsavedEdits(tab: WorkspaceTab, saveStatusByTab: Record<string, SaveStatus>): boolean {
  return (tab.type === 'endpoint' || tab.type === 'scenario') && saveStatusByTab[tab.id] === 'unsaved'
}

/**
 * Guards closing a single endpoint tab that still has unsaved edits — shared by every
 * place a tab can be closed (TabBar's own × button and overflow-menu row, and WorkspacePage's
 * Alt+W shortcut) so none of them can bypass the "auto-save was removed" protection by
 * calling the store's closeTab() directly. Before this, only the tab-strip's × button
 * checked `saveStatus` first — the keyboard shortcut discarded an unsaved edit with zero
 * warning (2026-08-30 harden pass, following the manual-save rework shipped the same day).
 * `onClosing` runs just before a confirmed close (Discard, or Save that worked) removes the tab,
 * while its element is still on the page; Cancel never calls it.
 */
export function useUnsavedTabCloseGuard(onClosing?: (tabId: string) => void) {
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
  // Named the way its tab is: a brand-new Workflow has no saved suite yet, so "Untitled Workflow".
  const { data: pendingCloseSuites } = useScenarioSuiteList(
    pendingClose?.type === 'scenario' ? pendingClose.projectId : '',
  )
  const pendingCloseSuiteName = pendingClose?.type === 'scenario'
    ? pendingCloseSuites?.find((s) => s.id === pendingClose.id)?.name || 'Untitled Workflow'
    : undefined
  // A member who can't edit the project is never offered a save that can only 403.
  const { data: projects } = useProjectList()
  const canEditPendingClose = canEditProject(projects?.find((p) => p.id === pendingClose?.projectId))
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
              ? `\u201c${pendingCloseSuiteName}\u201d has unsaved changes. Cancel to go back and save it, or discard the changes and close.`
              : canEditPendingClose
                ? `\u201c${pendingCloseEndpoint?.name || pendingCloseEndpoint?.path || 'This endpoint'}\u201d has unsaved changes. Save them before closing, or discard them?`
                : `\u201c${pendingCloseEndpoint?.name || pendingCloseEndpoint?.path || 'This endpoint'}\u201d has changes that can\u2019t be saved (view only). Cancel to keep editing, or discard them and close.`}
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
              onClosing?.(pendingClose.id)
              closeTab(pendingClose.id)
              setPendingClose(null)
            }}
          >
            Discard changes
          </Button>
          {pendingClose?.type !== 'scenario' && canEditPendingClose && (
          <AlertDialogAction
            disabled={isSavingPendingClose}
            onClick={() => {
              if (!pendingClose) return
              savePendingClose((ok) => {
                if (ok) {
                  onClosing?.(pendingClose.id)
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

  // The tab waiting on the dialog, so a caller can tell a cancelled close (back to null, tab still open) from a done one.
  return { requestClose, dialog, pendingCloseId: pendingClose?.id ?? null }
}
