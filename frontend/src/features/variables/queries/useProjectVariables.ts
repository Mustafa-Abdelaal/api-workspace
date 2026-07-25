import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  listProjectVariables,
  createProjectVariable,
  updateProjectVariable,
  deleteProjectVariable,
} from '@/features/variables/api'
import type { ProjectVariable } from '@/types/variable'

export function projectVariableQueryKey(projectId: string) {
  return ['project-variables', projectId] as const
}

export function useProjectVariableList(projectId: string | null) {
  return useQuery({
    queryKey: projectVariableQueryKey(projectId ?? ''),
    queryFn: () => listProjectVariables(projectId!),
    enabled: projectId != null,
    staleTime: 0,
  })
}

export function useCreateProjectVariable(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: { key: string; value: string | null }) =>
      createProjectVariable(projectId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: projectVariableQueryKey(projectId) })
    },
  })
}

export function useUpdateProjectVariable(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: { key?: string; value?: string | null } }) =>
      updateProjectVariable(id, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: projectVariableQueryKey(projectId) })
    },
  })
}

export function useDeleteProjectVariable(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteProjectVariable(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: projectVariableQueryKey(projectId) })
    },
  })
}

/**
 * Upserts a variable by key — creates if missing, updates the existing row
 * if the key already exists in the query cache.
 * Used by the chain-rule extraction path in useExecuteRequest.
 */
export function useUpsertProjectVariable(projectId: string | null) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ key, value }: { key: string; value: string }) => {
      if (!projectId) return
      const cached = queryClient.getQueryData<ProjectVariable[]>(
        projectVariableQueryKey(projectId),
      )
      const existing = cached?.find((v) => v.key === key)
      if (existing) {
        return updateProjectVariable(existing.id, { value })
      }
      return createProjectVariable(projectId, { key, value })
    },
    onSuccess: () => {
      if (projectId) {
        void queryClient.invalidateQueries({ queryKey: projectVariableQueryKey(projectId) })
      }
    },
  })
}
