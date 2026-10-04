import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  createProjectIntegration,
  rotateProjectIntegrationToken,
  deleteProjectIntegration,
  deleteIntegrationContract,
} from '@/features/projects/api'
import { endpointListQueryKey } from '@/features/endpoints/queries/useEndpointList'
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

/** Removing a source's contract can mark endpoints removed (ADR 031 §6), so the project's endpoints are
 *  refetched — and with them presence and every endpoint's per-environment contracts, nested under them. */
export function useDeleteIntegrationContract(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ integrationId, contractId }: { integrationId: string; contractId: string }) =>
      deleteIntegrationContract(integrationId, contractId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: endpointListQueryKey(projectId) })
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
