import { useMutation, useQueryClient } from '@tanstack/react-query'
import { setAdminProjectVerified } from '@/features/admin/api'
import { adminProjectsQueryKey } from './useAdminProjects'

export function useSetAdminProjectVerified() {
  const qc = useQueryClient()

  return useMutation({
    mutationFn: ({ projectId, isVerified }: { projectId: string; isVerified: boolean }) =>
      setAdminProjectVerified(projectId, isVerified),
    onSuccess: () => void qc.invalidateQueries({ queryKey: adminProjectsQueryKey }),
  })
}
