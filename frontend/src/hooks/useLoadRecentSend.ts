import { useCallback } from 'react'
import { useUIStore } from '@/lib/store'
import type { RecentSend } from '@/lib/store'

/** "Load into Run" for a "My recent sends" row: opens the send's endpoint tab and leaves the load
 *  pending; WorkspacePage finishes it once that tab's endpoint and History are loaded (or says why not). */
export function useLoadRecentSend(): (send: RecentSend) => void {
  const setSelectedProject = useUIStore((s) => s.setSelectedProject)
  const openTab = useUIStore((s) => s.openTab)
  const setPendingSendLoad = useUIStore((s) => s.setPendingSendLoad)

  return useCallback((send: RecentSend) => {
    setSelectedProject(send.projectId)
    openTab({ type: 'endpoint', id: send.endpointId, endpointId: send.endpointId, projectId: send.projectId })
    setPendingSendLoad({ entryId: send.id, endpointId: send.endpointId })
  }, [setSelectedProject, openTab, setPendingSendLoad])
}
