import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { toastApiError } from '@/lib/toastError'
import {
  listEnvironments,
  createEnvironment,
  updateEnvironment,
  deleteEnvironment,
  activateEnvironment,
  listEnvironmentVariables,
  createEnvironmentVariable,
  updateEnvironmentVariable,
  deleteEnvironmentVariable,
  getEnvironmentAuthConfig,
  updateEnvironmentAuthConfig,
} from '@/features/variables/api'
import type { Environment, EnvironmentVariable } from '@/types/variable'

export function environmentListQueryKey(projectId: string) {
  return ['environments', projectId] as const
}

export function environmentVariableQueryKey(envId: string) {
  return ['environment-variables', envId] as const
}

export function environmentAuthConfigQueryKey(envId: string) {
  return ['environment-auth-config', envId] as const
}

// ── Environment list ──────────────────────────────────────────────────────────

export function useEnvironmentList(projectId: string | null) {
  return useQuery({
    queryKey: environmentListQueryKey(projectId ?? ''),
    queryFn: () => listEnvironments(projectId!),
    enabled: projectId != null,
    staleTime: 0,
  })
}

export function useCreateEnvironment(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: { name: string }) => createEnvironment(projectId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: environmentListQueryKey(projectId) })
      toast.success('Environment added')
    },
    onError: (error) => { toastApiError(error) },
  })
}

export function useRenameEnvironment(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) => updateEnvironment(id, { name }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: environmentListQueryKey(projectId) })
      toast.success('Environment renamed')
    },
    onError: (error) => { toastApiError(error) },
  })
}

export function useDeleteEnvironment(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteEnvironment(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: environmentListQueryKey(projectId) })
      toast.success('Environment deleted')
    },
    onError: (error) => { toastApiError(error) },
  })
}

export function useActivateEnvironment(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => activateEnvironment(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: environmentListQueryKey(projectId) })
    },
  })
}

// ── Environment variables ─────────────────────────────────────────────────────

export function useEnvironmentVariableList(envId: string | null) {
  return useQuery({
    queryKey: environmentVariableQueryKey(envId ?? ''),
    queryFn: () => listEnvironmentVariables(envId!),
    enabled: envId != null,
    staleTime: 0,
  })
}

export function useCreateEnvironmentVariable(envId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: { key: string; value: string | null }) =>
      createEnvironmentVariable(envId, payload),
    onSuccess: () => {
      // The backend propagates a newly-added key to every sibling environment in the
      // project (empty value) so all environments always carry the same key set —
      // invalidate every environment's variable list, not just this one, so any other
      // expanded environment panel picks up its new (empty) row immediately.
      void queryClient.invalidateQueries({ queryKey: ['environment-variables'] })
      toast.success('Variable saved')
    },
    onError: (error) => { toastApiError(error) },
  })
}

export function useUpdateEnvironmentVariable(envId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: { key?: string; value?: string | null } }) =>
      updateEnvironmentVariable(id, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: environmentVariableQueryKey(envId) })
      toast.success('Variable saved')
    },
    onError: (error) => { toastApiError(error) },
  })
}

export function useDeleteEnvironmentVariable(envId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteEnvironmentVariable(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: environmentVariableQueryKey(envId) })
      toast.success('Variable removed')
    },
    onError: (error) => { toastApiError(error) },
  })
}

/**
 * Upserts an environment variable by key — creates if missing, updates if the
 * key already exists in the query cache.
 * Used by the chain-rule extraction path in useExecuteRequest.
 */
export function useUpsertEnvironmentVariable(envId: string | null) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ key, value }: { key: string; value: string }) => {
      if (!envId) return
      const cached = queryClient.getQueryData<EnvironmentVariable[]>(
        environmentVariableQueryKey(envId),
      )
      const existing = cached?.find((v) => v.key === key)
      if (existing) {
        return updateEnvironmentVariable(existing.id, { value })
      }
      return createEnvironmentVariable(envId, { key, value })
    },
    onSuccess: () => {
      if (envId) {
        void queryClient.invalidateQueries({ queryKey: environmentVariableQueryKey(envId) })
      }
    },
  })
}

/**
 * Seeds the same key/value into every environment of a project at once — the
 * "Add Variable" convenience action on the merged Project tab (each environment
 * gets its own independent row afterward; this only sets the starting value).
 *
 * Creates are sequential, not parallel: the backend now propagates a newly-added
 * key to every sibling environment (with an empty value) as soon as the first
 * create lands, so a later environment in the loop may already have the key by
 * the time its turn comes up. When that happens, fall back to updating the
 * already-propagated row's value instead of creating a duplicate (which the
 * backend's per-environment key-uniqueness rule would reject with a 422).
 */
export function useCreateVariableInAllEnvironments(environments: Environment[]) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (payload: { key: string; value: string | null }) => {
      const results: EnvironmentVariable[] = []
      for (const env of environments) {
        try {
          results.push(await createEnvironmentVariable(env.id, payload))
        } catch {
          const existing = (await listEnvironmentVariables(env.id)).find((v) => v.key === payload.key)
          if (!existing) throw new Error(`Failed to seed variable "${payload.key}" in environment ${env.id}`)
          results.push(await updateEnvironmentVariable(existing.id, { value: payload.value }))
        }
      }
      return results
    },
    onSuccess: () => {
      for (const env of environments) {
        void queryClient.invalidateQueries({ queryKey: environmentVariableQueryKey(env.id) })
      }
      toast.success(
        environments.length === 1
          ? 'Variable added to 1 environment'
          : `Variable added to ${environments.length} environments`,
      )
    },
    onError: (error) => { toastApiError(error) },
  })
}

// ── Environment Auth Config ─────────────────────────────────────────────────────

export function useEnvironmentAuthConfig(envId: string | null) {
  return useQuery({
    queryKey: environmentAuthConfigQueryKey(envId ?? ''),
    queryFn: () => getEnvironmentAuthConfig(envId!),
    enabled: envId != null,
    staleTime: 0,
  })
}

export function useUpdateEnvironmentAuthConfig(envId: string | null) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: Partial<{
      login_endpoint_id: string | null
      token_path: string | null
      username: string | null
      password: string | null
      username_field: string
      password_field: string
      token_variable_key: string
    }>) => {
      if (!envId) throw new Error('No active environment')
      return updateEnvironmentAuthConfig(envId, payload)
    },
    onSuccess: () => {
      if (envId) {
        void queryClient.invalidateQueries({ queryKey: environmentAuthConfigQueryKey(envId) })
      }
      toast.success('Auth config saved')
    },
    onError: (error) => { toastApiError(error) },
  })
}
