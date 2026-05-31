import { useQuery } from '@tanstack/react-query'
import { listProjectMembers } from '@/features/projects/api'

export const projectMembersQueryKey = (projectId: string) =>
  ['projects', projectId, 'members'] as const

export function useProjectMembers(projectId: string) {
  return useQuery({
    queryKey: projectMembersQueryKey(projectId),
    queryFn: () => listProjectMembers(projectId),
    enabled: !!projectId,
  })
}
