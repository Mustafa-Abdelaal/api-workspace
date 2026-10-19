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
