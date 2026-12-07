import { Play, FileCode2, BookOpen, Clock } from 'lucide-react'
import { useRequestHistoryList } from '@/features/history/queries/useRequestHistory'
import { useUIStore, type TabViewMode, type WorkspaceTab } from '@/lib/store'
import { isTabFullScreen } from '@/lib/splitPanes'
import { useExecutionStore } from '@/stores/executionStore'

export const VIEW_TABS: { id: TabViewMode; label: string; Icon: React.ElementType }[] = [
  { id: 'run',      label: 'Run',      Icon: Play      },
  { id: 'contract', label: 'Contract', Icon: FileCode2  },
  { id: 'examples', label: 'Examples', Icon: BookOpen   },
  { id: 'history',  label: 'History',  Icon: Clock      },
]

const NO_TAB: WorkspaceTab = { type: 'project', id: '', endpointId: '', projectId: '' }

/** The recording a History tab shows (`recordedEntries`: a Send from the tab can prune that row from the
 *  endpoint's History, and the tab must not lose it); a tab that has none reads its row from the endpoint's
 *  History list (server state). */
export function useHistoryTabEntry(tab: WorkspaceTab) {
  const history = useRequestHistoryList(tab.type === 'history' ? tab.endpointId : null)
  const recorded = useExecutionStore((s) => (tab.type === 'history' ? s.recordedEntries[tab.id] : undefined))
  const entry = recorded ?? history.data?.find((e) => e.id === tab.historyEntryId)
  return { history, entry }
}

/** The response shown full screen (UX-response-fullscreen): the sidebar, tab bar, tab headers and Variables panel step
 *  aside, and the panel (RequestPanel, or ScratchpadPanel for the Scratchpad) keeps the request bar, the response and
 *  the editors' side menu. Only the views that have one of those two panels qualify, so a stale flag can never hide the
 *  chrome around a view with no way out. */
export function useTabFullScreen(tab: WorkspaceTab | null) {
  const viewMode = useUIStore((s) => (tab ? s.tabViewModes[tab.id] ?? 'run' : 'run'))
  const flag = useUIStore((s) => (tab ? isTabFullScreen(s.split, s.responseFullScreen, tab.id) : false))
  const { entry } = useHistoryTabEntry(tab ?? NO_TAB)
  const supportsFullScreen = tab !== null
    && ((tab.type === 'endpoint' && viewMode === 'run') || tab.type === 'scratchpad' || tab.type === 'example' || (tab.type === 'history' && !!entry))
  return { fullScreen: flag && supportsFullScreen, supportsFullScreen }
}
