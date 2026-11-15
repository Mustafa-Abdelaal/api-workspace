import { useMemo } from 'react'
import { useExecutionStore } from '@/stores/executionStore'
import { useIsSourceManaged } from '@/features/projects/queries/useProjectIntegrations'
import { parseJsonContainer } from '@/lib/readableJson'
import type { Endpoint } from '@/types/endpoint'
import type { WorkspaceTab } from '@/lib/store'

/**
 * Whether the tab's last response can become the endpoint's response Resource, and none is linked yet: a JSON 2xx
 * with a shape to save, on an endpoint tab the member may edit (not a History tab, not a synced endpoint's, whose
 * Resource is the sender's). The summary card's "Use this response" button shows exactly when this is true.
 */
export function useCanUseResponse(tab: WorkspaceTab | undefined, endpoint: Endpoint | null | undefined, canEdit: boolean): boolean {
  const response = useExecutionStore((s) => (tab ? s.tabs[tab.id]?.response ?? null : null))
  const lastExecutedRequest = useExecutionStore((s) => (tab ? s.tabs[tab.id]?.lastExecutedRequest ?? null : null))
  const managed = useIsSourceManaged(endpoint ?? null)
  const body = response?.body
  const hasJsonShape = useMemo(() => !!body && parseJsonContainer(body).ok, [body])
  if (!tab || !endpoint || !response) return false
  const is2xx = response.status >= 200 && response.status < 300
  const showsSavedExample = tab.type === 'example' && lastExecutedRequest === null
  return is2xx && hasJsonShape && !showsSavedExample && canEdit && !managed && tab.type !== 'history' && !endpoint.resource_id
}
