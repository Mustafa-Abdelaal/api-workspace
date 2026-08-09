import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  createScenarioSuite,
  updateScenarioSuite,
  deleteScenarioSuite,
  duplicateScenarioSuite,
} from '@/features/scenarios/api'
import { toastApiError } from '@/lib/toastError'
import type { CreateScenarioSuitePayload, UpdateScenarioSuitePayload } from '@/types/scenario'
import { scenarioSuitesQueryKey } from './useScenarioSuiteList'

export function useCreateScenarioSuite(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: CreateScenarioSuitePayload) => createScenarioSuite(projectId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: scenarioSuitesQueryKey(projectId) })
      toast.success('Scenario suite created')
    },
    onError: (error) => { toastApiError(error) },
  })
}

export function useUpdateScenarioSuite(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateScenarioSuitePayload }) =>
      updateScenarioSuite(id, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: scenarioSuitesQueryKey(projectId) })
    },
  })
}

export function useDeleteScenarioSuite(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteScenarioSuite(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: scenarioSuitesQueryKey(projectId) })
    },
  })
}

export function useDuplicateScenarioSuite(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => duplicateScenarioSuite(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: scenarioSuitesQueryKey(projectId) })
      toast.success('Scenario suite duplicated')
    },
    onError: (error) => { toastApiError(error) },
  })
}
