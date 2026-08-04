import { useMutation, useQueryClient } from '@tanstack/react-query'
import { createScenarioRun } from '@/features/scenarios/api'
import { toastApiError } from '@/lib/toastError'
import type { CreateScenarioRunPayload } from '@/types/scenario'
import { scenarioRunsQueryKey } from './useScenarioRunList'

export function useCreateScenarioRun(suiteId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: CreateScenarioRunPayload) => createScenarioRun(suiteId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: scenarioRunsQueryKey(suiteId) })
    },
    onError: (error) => { toastApiError(error) },
  })
}
