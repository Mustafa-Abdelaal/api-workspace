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
