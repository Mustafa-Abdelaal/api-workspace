import { useCallback, useEffect, useRef, useState } from 'react'
import { onlineManager } from '@tanstack/react-query'
import { toast } from 'sonner'
import { AlertDialogAction } from '@/components/ui/alert-dialog'
import { useEndpointList } from '@/features/endpoints/queries/useEndpointList'
import { useProjectIntegrations } from '@/features/projects/queries/useProjectIntegrations'
import { useProjectList } from '@/features/projects/queries/useProjectList'
import { useSaveEndpointDraft } from '@/hooks/useSaveEndpointDraft'
import { canEditProject } from '@/lib/permissions'
import { hasSeededDraft, useUIStore, type WorkspaceTab } from '@/lib/store'

type Save = (onSettled: (ok: boolean) => void) => void
type Report = (tabId: string, save: Save | null) => void

/** Hands the dialog one tab's save, or `null` when saving it is not safe. One per tab, because a
 *  mutation shared by several saves only calls back for the last one. */
function TabSaver({ tab, report }: { tab: WorkspaceTab; report: Report }) {
  const { data: endpoints } = useEndpointList(tab.projectId)
  const { data: projects } = useProjectList()
  const endpoint = endpoints?.find((e) => e.id === tab.endpointId)
  const { save } = useSaveEndpointDraft(tab.id, tab.projectId, endpoint)
  // Until an imported endpoint's integrations are loaded, Save leaves out its method and path.
  const { isSuccess: integrationsLoaded } = useProjectIntegrations(endpoint?.source ? tab.projectId : '')
  const saveable = endpoint !== undefined
    && (!endpoint.source || integrationsLoaded)
    && canEditProject(projects?.find((p) => p.id === tab.projectId))
    // A draft restored after a reload and not opened since has blank secrets that would be saved.
    && hasSeededDraft(tab.id)

  useEffect(() => {
    report(tab.id, saveable ? save : null)
  })

  return null
}

interface LogoutSaveAllProps {
  /** The unsaved endpoint tabs, as they were when Log out was clicked. */
  tabs: WorkspaceTab[]
  saving: boolean
  onSavingChange: (saving: boolean) => void
  /** Every save worked. */
  onSaved: () => void
}

/** The log-out dialog's "Save all", offered only when every one of `tabs` can be saved. */
export function LogoutSaveAll({ tabs, saving, onSavingChange, onSaved }: LogoutSaveAllProps) {
  const savers = useRef(new Map<string, Save>())
  const [ready, setReady] = useState<Record<string, boolean>>({})
  const report = useCallback<Report>((tabId, save) => {
    if (save) savers.current.set(tabId, save)
    else savers.current.delete(tabId)
    setReady((prev) => (prev[tabId] === (save !== null) ? prev : { ...prev, [tabId]: save !== null }))
  }, [])
  const offered = tabs.length > 0 && tabs.every((t) => ready[t.id])

  async function saveAll() {
    // TanStack Query pauses a save started offline, so it never calls back and the dialog stays locked.
    if (!onlineManager.isOnline()) {
      toast.error('You are offline. Nothing was saved.')
      return
    }
    onSavingChange(true)
    const { saveStatus } = useUIStore.getState()
    const results = await Promise.all(
      tabs
        // A retry does not send a tab the first attempt already saved.
        .filter((t) => saveStatus[t.id] === 'unsaved')
        .map((t) => new Promise<boolean>((resolve) => {
          const save = savers.current.get(t.id)
          if (save) save(resolve)
          else resolve(false)
        })),
    )
    onSavingChange(false)
    if (results.every(Boolean)) onSaved()
  }

  return (
    <>
      {tabs.map((tab) => <TabSaver key={tab.id} tab={tab} report={report} />)}
      {offered && (
        <AlertDialogAction
          title="Save every unsaved endpoint tab, then log out"
          disabled={saving}
          onClick={() => { void saveAll() }}
        >
          {saving ? 'Saving…' : 'Save all'}
        </AlertDialogAction>
      )}
    </>
  )
}
