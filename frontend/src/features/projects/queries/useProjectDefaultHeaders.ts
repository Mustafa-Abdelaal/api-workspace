import { useQuery } from '@tanstack/react-query'
import { listProjectDefaultHeaders } from '@/features/projects/api'

export const projectDefaultHeadersQueryKey = (projectId: string) =>
  ['projects', projectId, 'default-headers'] as const

export function useProjectDefaultHeaders(projectId: string) {
  return useQuery({
    queryKey: projectDefaultHeadersQueryKey(projectId),
    queryFn: () => listProjectDefaultHeaders(projectId),
    enabled: !!projectId,
  })
}
