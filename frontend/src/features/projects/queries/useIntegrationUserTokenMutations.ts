import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  createIntegrationUserToken,
  deleteIntegrationUserToken,
  rotateIntegrationUserToken,
} from '@/features/projects/api'
import { integrationUserTokensQueryKey } from './useIntegrationUserTokens'

export function useCreateIntegrationUserToken(projectId: string, integrationId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => createIntegrationUserToken(integrationId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: integrationUserTokensQueryKey(projectId, integrationId) })
    },
  })
}

export function useRotateIntegrationUserToken(projectId: string, integrationId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (userTokenId: string) => rotateIntegrationUserToken(userTokenId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: integrationUserTokensQueryKey(projectId, integrationId) })
    },
  })
}

export function useDeleteIntegrationUserToken(projectId: string, integrationId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (userTokenId: string) => deleteIntegrationUserToken(userTokenId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: integrationUserTokensQueryKey(projectId, integrationId) })
    },
  })
}
