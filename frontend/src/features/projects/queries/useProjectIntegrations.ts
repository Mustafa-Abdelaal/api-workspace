import { useQuery } from '@tanstack/react-query'
import { listProjectIntegrations } from '@/features/projects/api'

export const projectIntegrationsQueryKey = (projectId: string) =>
  ['projects', projectId, 'integrations'] as const

export function useProjectIntegrations(projectId: string) {
  return useQuery({
    queryKey: projectIntegrationsQueryKey(projectId),
    queryFn: () => listProjectIntegrations(projectId),
    enabled: !!projectId,
  })
}

/** Whether the project has an integration, which makes its imported endpoints managed by sync
 *  (ADR 038 §1). False until the list has loaded. */
export function useProjectHasIntegration(projectId: string): boolean {
  const { data } = useProjectIntegrations(projectId)
  return (data?.length ?? 0) > 0
}

/** Whether an imported endpoint or Resource is source-managed (ADR 038 §1): it has a source key
 *  and its project has an integration. Its source layer (contract, name, description, folder
 *  placement) is read-only in the UI and it has no hand Delete (§2). False for a hand-made row,
 *  and until the project's integrations have loaded. */
export function useIsSourceManaged(row: { project_id: string; source: unknown } | null | undefined): boolean {
  const synced = useProjectHasIntegration(row?.source ? row.project_id : '')
  return !!row?.source && synced
}

/** Whether a write must treat rows with a source key as source-managed: true unless the project's
 *  integrations have loaded and there are none. A pending or failed list counts as managed, so a
 *  Save or a bulk edit never writes sync's fields on a guess (F24-RUN). */
export function useTreatSourcedAsManaged(projectId: string): boolean {
  const { data, isSuccess } = useProjectIntegrations(projectId)
  return !isSuccess || (data?.length ?? 0) > 0
}

/** Whether Save and the dirty diff keep an endpoint's method, path and query keys as saved
 *  (ADR 038 §2, F24-RUN): for an imported endpoint, unless its project is known to have no
 *  integration. Hand-made endpoints always save everything. */
export function useKeepsSourceFields(row: { project_id: string; source: unknown } | null | undefined): boolean {
  const treatAsManaged = useTreatSourcedAsManaged(row?.source ? row.project_id : '')
  return !!row?.source && treatAsManaged
}
