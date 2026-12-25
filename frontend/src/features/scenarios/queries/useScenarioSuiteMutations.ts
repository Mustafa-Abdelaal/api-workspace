import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  createScenarioSuite,
  updateScenarioSuite,
  deleteScenarioSuite,
  restoreScenarioSuite,
  duplicateScenarioSuite,
  dismissDetachedStep,
} from '@/features/scenarios/api'
import { toastApiError } from '@/lib/toastError'
import type { CreateScenarioSuitePayload, ScenarioSuite, UpdateScenarioSuitePayload } from '@/types/scenario'
import { useScenarioRunStore } from '@/stores/scenarioRunStore'
import { scenarioSuitesQueryKey } from './useScenarioSuiteList'
import { scenarioRunsQueryKey } from './useScenarioRunList'

/** A save's `adopt` hands the saved workflow back to the draft it came from. It runs from the hook, so
 * it still happens when the view that saved has unmounted (`mutate`'s own callbacks don't). */
type AdoptSaved = (saved: ScenarioSuite) => void

export function useCreateScenarioSuite(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ payload }: { payload: CreateScenarioSuitePayload; adopt?: AdoptSaved }) =>
      createScenarioSuite(projectId, payload),
    onSuccess: (created, { adopt }) => {
      adopt?.(created)
      // Write the created suite into the cached list before the refetch lands — the
      // create-mode Workflow tab swaps to `created.id` synchronously right after this
      // (ScenarioTabView's handleSaved), and a list still missing it would mount that
      // tab's Edit view in create mode and seed an empty, sticky draft under the real id.
      queryClient.setQueryData<ScenarioSuite[]>(scenarioSuitesQueryKey(projectId), (old) =>
        old ? [...old.filter((s) => s.id !== created.id), created] : old,
      )
      void queryClient.invalidateQueries({ queryKey: scenarioSuitesQueryKey(projectId) })
      toast.success('Workflow created')
    },
    onError: (error) => { toastApiError(error) },
  })
}

export function useUpdateScenarioSuite(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateScenarioSuitePayload; adopt?: AdoptSaved }) =>
      updateScenarioSuite(id, payload),
    onSuccess: (saved, { adopt }) => {
      adopt?.(saved)
      void queryClient.invalidateQueries({ queryKey: scenarioSuitesQueryKey(projectId) })
    },
  })
}

export function useDeleteScenarioSuite(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteScenarioSuite(id),
    onSuccess: (_, id) => {
      useScenarioRunStore.getState().clearWorkflowVariables(id)
      void queryClient.invalidateQueries({ queryKey: scenarioSuitesQueryKey(projectId) })
    },
  })
}

/** Undo after a delete: the Workflow comes back under its own id, so its run history comes back too. */
export function useRestoreScenarioSuite(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => restoreScenarioSuite(id),
    onSuccess: (restored) => {
      queryClient.setQueryData<ScenarioSuite[]>(scenarioSuitesQueryKey(projectId), (old) =>
        old ? [...old.filter((s) => s.id !== restored.id), restored] : old,
      )
      void queryClient.invalidateQueries({ queryKey: scenarioSuitesQueryKey(projectId) })
      void queryClient.invalidateQueries({ queryKey: scenarioRunsQueryKey(restored.id) })
      toast.success(`Restored "${restored.name}"`)
    },
    onError: (error) => { toastApiError(error) },
  })
}

export function useDuplicateScenarioSuite(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => duplicateScenarioSuite(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: scenarioSuitesQueryKey(projectId) })
      toast.success('Workflow duplicated')
    },
    onError: (error) => { toastApiError(error) },
  })
}

/** Dismisses the note on a step sync detached from its deleted endpoint (ADR 037 §6.4). */
export function useDismissDetachedStep(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ suiteId, stepId }: { suiteId: string; stepId: string }) => dismissDetachedStep(suiteId, stepId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: scenarioSuitesQueryKey(projectId) })
    },
    onError: (error) => { toastApiError(error) },
  })
}
