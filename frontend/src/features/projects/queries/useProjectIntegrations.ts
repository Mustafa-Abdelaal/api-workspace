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
