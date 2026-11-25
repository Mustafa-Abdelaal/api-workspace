import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  createProjectIntegration,
  rotateProjectIntegrationToken,
  deleteProjectIntegration,
  deleteIntegrationContract,
} from '@/features/projects/api'
import { endpointListQueryKey } from '@/features/endpoints/queries/useEndpointList'
import { scenarioSuitesQueryKey } from '@/features/scenarios/queries/useScenarioSuiteList'
import { folderListQueryKey } from '@/features/folders/queries/useFolderMutations'
import { resourcesQueryKey } from '@/features/resources/queries/useResourceList'
import { projectIntegrationsQueryKey } from './useProjectIntegrations'
import { authAreasQueryKey } from './useAuthAreas'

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

/** Removing a source's contract can delete endpoints (ADR 037 §5), so the project's endpoints are
 *  refetched — and with them presence and every endpoint's per-environment contracts, nested under them —
 *  plus its Workflows (detached steps), Login Token Automation settings (a deleted login endpoint), and the
 *  generated folders and Resources the deletion can take with it. */
export function useDeleteIntegrationContract(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ integrationId, contractId, allowMassDelete = false }: { integrationId: string; contractId: string; allowMassDelete?: boolean }) =>
      deleteIntegrationContract(integrationId, contractId, allowMassDelete),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: endpointListQueryKey(projectId) })
      void queryClient.invalidateQueries({ queryKey: scenarioSuitesQueryKey(projectId) })
      void queryClient.invalidateQueries({ queryKey: folderListQueryKey(projectId) })
      void queryClient.invalidateQueries({ queryKey: resourcesQueryKey(projectId) })
      // A deleted login endpoint switches its login's automation off (ADR 037 §5, ADR 039 §9).
      void queryClient.invalidateQueries({ queryKey: authAreasQueryKey(projectId) })
      // The readiness line reads the newest shared contract, which may be the one just removed.
      void queryClient.invalidateQueries({ queryKey: ['integration-readiness', projectId] })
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
