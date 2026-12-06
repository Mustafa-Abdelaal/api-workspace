import { useEffect } from 'react'
import { countUnsavedSecretDraftTabs, useUIStore } from '@/lib/store'

/**
 * Endpoint drafts survive a reload (UX-restore-tabs-after-reload), so an unsaved Workflow tab,
 * whose edits are still lost, asks before leaving the page.
 */
export function countUnsavedWorkflowTabs(
  openTabs: ReadonlyArray<{ id: string; type: string }>,
  saveStatus: Record<string, string>,
): number {
  return openTabs.filter((t) => t.type === 'scenario' && saveStatus[t.id] === 'unsaved').length
}

/**
 * Warns before a reload/close while a Workflow tab has unsaved edits, or while an unsaved endpoint draft
 * holds a secret the person typed (the saved copy of a draft never keeps a secret, so it would come back blank).
 */
export function useLeavePageGuard() {
  useEffect(() => {
    function onBeforeUnload(e: BeforeUnloadEvent) {
      const { openTabs, saveStatus } = useUIStore.getState()
      if (countUnsavedWorkflowTabs(openTabs, saveStatus) === 0 && countUnsavedSecretDraftTabs() === 0) return
      e.preventDefault()
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [])
}
