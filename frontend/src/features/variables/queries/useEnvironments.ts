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
import { updateProject } from '@/features/projects/api'
import { projectsQueryKey } from '@/features/projects/queries/useProjectList'
import { sourceEnvironmentsQueryKey } from '@/features/projects/queries/useSourceEnvironments'
import { isReservedBaseUrlKey } from '@/lib/interpolation'
import {
  canWriteSharedVariables,
  findCachedOverride,
  upsertVariableOverride,
  upsertVariableOverrideIn,
} from '@/features/variables/queries/usePersonalVariables'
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
      // Source Sync presence names environments (ADR 031 §7).
      void queryClient.invalidateQueries({ queryKey: sourceEnvironmentsQueryKey(projectId) })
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
      // Deleting an environment drops its Source Sync contract (ADR 031 §6).
      void queryClient.invalidateQueries({ queryKey: sourceEnvironmentsQueryKey(projectId) })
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
    // `baseUrl` is reserved — it's `project.base_url` itself (see `isReservedBaseUrlKey`),
    // never a second, per-environment value. Filtered here, at the one shared read path
    // every consumer (interpolation scopes, variable suggestions, the base-URL chip's
    // display) goes through, so a stray row from before this rule existed — or one
    // created directly through the backend — can never surface as a competing value.
    select: (rows) => rows.filter((v) => !isReservedBaseUrlKey(v.key)),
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
 * Used by the chain-rule extraction path in useExecuteRequest, useRunScenarioSuite,
 * ScenarioSuiteEditView's dry-run preview, useRefreshAuthToken, and "Use as variable"
 * (`UseAsVariableButton.tsx`).
 *
 * `key === 'baseUrl'` is redirected to updating `project.base_url` directly instead of
 * creating an `environment_variables` row — see `isReservedBaseUrlKey`. A different
 * host per environment via this key is not a supported concept; from the caller's point
 * of view this is just "saving an environment-scope `baseUrl` variable," but under the
 * hood it's a shortcut for editing the project's own Base URL field, same as at Project
 * scope (`useUpsertProjectVariable`). Requires `projectId` for exactly that redirect —
 * pass `null` only when the caller genuinely cannot resolve one (the reserved key then
 * silently no-ops, matching the `!envId` guard's existing behavior).
 *
 * A key the user has a Variable Override for (in `projectId`) is written to that
 * override instead of the shared row — see `upsertVariableOverride`. A member who may not
 * edit the project writes every other key to their override for `envId` (WF-ANY-01 — see
 * `canWriteSharedVariables`).
 */
export function useUpsertEnvironmentVariable(envId: string | null, projectId: string | null = null) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ key, value }: { key: string; value: string }) => {
      if (isReservedBaseUrlKey(key)) {
        if (!projectId) return
        return updateProject(projectId, { base_url: value })
      }
      // Overridden by this user → their override is what every resolver reads for this
      // key, so write there instead of publishing the value to the shared row.
      if (projectId && findCachedOverride(queryClient, projectId, key, envId)) {
        return upsertVariableOverride(queryClient, projectId, key, value, envId)
      }
      if (!envId) return
      // A member who may not edit the project (WF-ANY-01) keeps the value as their own
      // override for this environment, created if missing: it resolves for them exactly as
      // the shared row would, and nothing shared changes.
      if (projectId && !canWriteSharedVariables(queryClient, projectId)) {
        return upsertVariableOverrideIn(queryClient, projectId, key, value, envId)
      }
      const cached = queryClient.getQueryData<EnvironmentVariable[]>(
        environmentVariableQueryKey(envId),
      )
      const existing = cached?.find((v) => v.key === key)
      if (existing) {
        return updateEnvironmentVariable(existing.id, { value })
      }
      return createEnvironmentVariable(envId, { key, value })
    },
    onSuccess: (updated, { key }) => {
      if (isReservedBaseUrlKey(key)) {
        if (projectId) void queryClient.invalidateQueries({ queryKey: projectsQueryKey })
        return
      }
      if (envId) {
        // Patch the cache synchronously with the mutation's own response (mirrors
        // useUpdateEndpoint's fix in useEndpointMutations.ts) — a caller that reads
        // this variable again immediately after awaiting the mutation (e.g.
        // useExecuteRequest's auto-refresh-and-retry-on-401) would otherwise see the
        // pre-update value until the async invalidate below resolves.
        // Only a shared row goes in this cache — a write routed to the user's override
        // (which also carries `environment_id`, plus `project_id`) patched its own cache.
        if (updated && 'environment_id' in updated && !('project_id' in updated)) {
          queryClient.setQueryData<EnvironmentVariable[]>(environmentVariableQueryKey(envId), (old) => {
            if (!old) return old
            const exists = old.some((v) => v.id === updated.id)
            return exists ? old.map((v) => (v.id === updated.id ? updated : v)) : [...old, updated]
          })
        }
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
      // One setup serves every environment (ADR 039), so every environment's cached copy is stale.
      void queryClient.invalidateQueries({ queryKey: ['environment-auth-config'] })
      // Named after the section that saves it, its only caller (UX-settings-save-feedback).
      toast.success('Login Token Automation saved for every environment')
    },
    onError: (error) => { toastApiError(error) },
  })
}
