import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  listProjectVariables,
  createProjectVariable,
  updateProjectVariable,
  deleteProjectVariable,
} from '@/features/variables/api'
import { updateProject } from '@/features/projects/api'
import { projectsQueryKey } from '@/features/projects/queries/useProjectList'
import { isReservedBaseUrlKey } from '@/lib/interpolation'
import {
  canWriteSharedVariables,
  findCachedOverride,
  upsertVariableOverride,
  upsertVariableOverrideIn,
} from '@/features/variables/queries/usePersonalVariables'
import { useGoverningEnvironment } from '@/hooks/useGoverningEnvironment'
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
    // `baseUrl` is reserved — it's `project.base_url` itself (see
    // `isReservedBaseUrlKey`), never a second, independently-stored project
    // variable. Filtered here, at the one shared read path every consumer (interpolation
    // scopes, variable suggestions, the base-URL chip's display) goes through, so it can
    // never surface anywhere as a competing "project base URL" — including a stray row
    // left over from before this rule existed.
    select: (rows) => rows.filter((v) => !isReservedBaseUrlKey(v.key)),
  })
}

export function useCreateProjectVariable(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: { key: string; value: string | null; is_secret?: boolean | null }) =>
      createProjectVariable(projectId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: projectVariableQueryKey(projectId) })
    },
  })
}

export function useUpdateProjectVariable(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: { key?: string; value?: string | null; is_secret?: boolean | null } }) =>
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
 * Used by the chain-rule extraction path in useExecuteRequest, and by
 * "Use as variable" (`UseAsVariableButton.tsx`).
 *
 * `key === 'baseUrl'` is redirected to updating `project.base_url` directly instead of
 * creating a `project_variables` row — see `isReservedBaseUrlKey`. From the
 * caller's point of view this is just "saving a project-scope `baseUrl` variable"; under
 * the hood it's a shortcut for editing the project's own Base URL field, not a second
 * value that could diverge from it.
 *
 * A key the user has overridden is written to that override; a member who may not edit the
 * project writes every other key to their all-environments override (WF-ANY-01).
 */
export function useUpsertProjectVariable(projectId: string | null) {
  const queryClient = useQueryClient()
  // Which of the user's overrides applies depends on the environment (VAR-01).
  const { environmentId } = useGoverningEnvironment(projectId)
  return useMutation({
    mutationFn: async ({ key, value }: { key: string; value: string }) => {
      if (!projectId) return
      if (isReservedBaseUrlKey(key)) {
        return updateProject(projectId, { base_url: value })
      }
      // Overridden by this user — see useUpsertEnvironmentVariable.
      if (findCachedOverride(queryClient, projectId, key, environmentId)) {
        return upsertVariableOverride(queryClient, projectId, key, value, environmentId)
      }
      // A member who may not edit the project (WF-ANY-01) keeps the value as their own
      // all-environments override — see useUpsertEnvironmentVariable.
      if (!canWriteSharedVariables(queryClient, projectId)) {
        return upsertVariableOverrideIn(queryClient, projectId, key, value, null)
      }
      const cached = queryClient.getQueryData<ProjectVariable[]>(
        projectVariableQueryKey(projectId),
      )
      const existing = cached?.find((v) => v.key === key)
      if (existing) {
        return updateProjectVariable(existing.id, { value })
      }
      return createProjectVariable(projectId, { key, value })
    },
    onSuccess: (_data, { key }) => {
      if (!projectId) return
      if (isReservedBaseUrlKey(key)) {
        void queryClient.invalidateQueries({ queryKey: projectsQueryKey })
      } else {
        void queryClient.invalidateQueries({ queryKey: projectVariableQueryKey(projectId) })
      }
    },
  })
}
