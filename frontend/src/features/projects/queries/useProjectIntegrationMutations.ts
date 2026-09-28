import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  createProjectIntegration,
  rotateProjectIntegrationToken,
  deleteProjectIntegration,
} from '@/features/projects/api'
import { projectIntegrationsQueryKey } from './useProjectIntegrations'

export function useCreateProjectIntegration(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (key: string) => createProjectIntegration(projectId, key),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: projectIntegrationsQueryKey(projectId) })
    },
  })
}

export function useRotateProjectIntegrationToken(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (integrationId: string) => rotateProjectIntegrationToken(integrationId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: projectIntegrationsQueryKey(projectId) })
    },
  })
}

export function useDeleteProjectIntegration(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (integrationId: string) => deleteProjectIntegration(integrationId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: projectIntegrationsQueryKey(projectId) })
    },
  })
}
