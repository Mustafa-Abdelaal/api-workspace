import { useEffect } from 'react'
import { useUIStore } from '@/lib/store'

/**
 * Endpoint drafts survive a reload (UX-restore-tabs-after-reload), so only unsaved
 * Workflow tabs, whose edits are still lost, ask before leaving the page.
 */
export function countUnsavedWorkflowTabs(
  openTabs: ReadonlyArray<{ id: string; type: string }>,
  saveStatus: Record<string, string>,
): number {
  return openTabs.filter((t) => t.type === 'scenario' && saveStatus[t.id] === 'unsaved').length
}

/** Warns before a reload/close only while a Workflow tab has unsaved edits. */
export function useLeavePageGuard() {
  useEffect(() => {
    function onBeforeUnload(e: BeforeUnloadEvent) {
      const { openTabs, saveStatus } = useUIStore.getState()
      if (countUnsavedWorkflowTabs(openTabs, saveStatus) === 0) return
      e.preventDefault()
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [])
}
