import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { toastApiError } from '@/lib/toastError'
import { playUndo } from '@/lib/sakuga/playUndo'
import {
  listEnvironments,
  createEnvironment,
  updateEnvironment,
  deleteEnvironment,
  duplicateEnvironment,
  activateEnvironment,
  deactivateEnvironment,
  listEnvironmentVariables,
  createEnvironmentVariable,
  updateEnvironmentVariable,
  deleteEnvironmentVariable,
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
import type { EnvironmentVariable } from '@/types/variable'

export function environmentListQueryKey(projectId: string) {
  return ['environments', projectId] as const
}

export function environmentVariableQueryKey(envId: string) {
  return ['environment-variables', envId] as const
}

// ── Environment list ──────────────────────────────────────────────────────────

export function useEnvironmentList(projectId: string | null) {
  return useQuery({
    queryKey: environmentListQueryKey(projectId ?? ''),
    queryFn: () => listEnvironments(projectId!),
    // Truthy, not `!= null`: the Scratchpad has no project and passes '' (no `/projects//environments` call).
    enabled: !!projectId,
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

export function useDuplicateEnvironment(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => duplicateEnvironment(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: environmentListQueryKey(projectId) })
      toast.success('Environment duplicated')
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

/** Saves "No Environment" as this account's selection; the caller sets the local pick itself. */
export function useDeactivateEnvironment(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => deactivateEnvironment(projectId),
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
    mutationFn: (payload: { key: string; value: string | null; is_secret?: boolean | null }) =>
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
    mutationFn: ({ id, payload }: { id: string; payload: { key?: string; value?: string | null; is_secret?: boolean | null } }) =>
      updateEnvironmentVariable(id, payload),
    onSuccess: (_data, { payload }) => {
      // The Secret switch belongs to the key, so the server sets it on every environment's row (VAR-SECRET-FLAG).
      void queryClient.invalidateQueries({ queryKey: payload.is_secret !== undefined ? ['environment-variables'] : environmentVariableQueryKey(envId) })
      toast.success('Variable saved')
    },
    onError: (error) => { toastApiError(error) },
  })
}

/** What deleting one environment variable took away: the server removes the key from every
 *  environment of the project, so Undo needs each other environment's value as well. */
interface RemovedEnvironmentKey {
  key: string
  value: string | null
  is_secret: boolean | null
  /** The other environments that held a non-empty value for the key. */
  siblings: { envId: string; value: string }[]
}

/** Re-creates a removed key: one create (the server adds the key, empty, to the other
 *  environments, as it does for any new key), then each other environment's value is put back.
 *  Every environment is tried even if one fails; the first failure is thrown afterwards. */
async function restoreRemovedKey(envId: string, removed: RemovedEnvironmentKey): Promise<void> {
  await createEnvironmentVariable(envId, { key: removed.key, value: removed.value, is_secret: removed.is_secret })
  const outcomes = await Promise.allSettled(
    removed.siblings.map(async (sibling) => {
      const row = (await listEnvironmentVariables(sibling.envId)).find((r) => r.key === removed.key)
      if (row) await updateEnvironmentVariable(row.id, { value: sibling.value })
    }),
  )
  const failed = outcomes.find((o): o is PromiseRejectedResult => o.status === 'rejected')
  if (failed) throw failed.reason
}

/** Deletes an environment variable, then offers Undo. In a shared environment the server removes
 *  the key from every environment: `siblingEnvIds` (the project's other environments) are read
 *  before the delete so Undo can put their values back. A private `local` environment mirrors no
 *  other one, so there `siblingEnvIds` is empty and only that one row goes (and comes back). */
export function useDeleteEnvironmentVariable(envId: string, siblingEnvIds: string[] = [], isLocal = false) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (row: EnvironmentVariable): Promise<RemovedEnvironmentKey> => {
      const siblings = await Promise.all(
        siblingEnvIds.map(async (id) => {
          try {
            const rows = await queryClient.fetchQuery({
              queryKey: environmentVariableQueryKey(id),
              queryFn: () => listEnvironmentVariables(id),
              staleTime: 0,
            })
            const value = rows.find((r) => r.key === row.key)?.value
            return value ? { envId: id, value } : null
          } catch {
            return null
          }
        }),
      )
      await deleteEnvironmentVariable(row.id)
      return {
        key: row.key,
        value: row.value,
        is_secret: row.is_secret ?? null,
        siblings: siblings.filter((s): s is { envId: string; value: string } => s !== null),
      }
    },
    onSuccess: (removed) => {
      void queryClient.invalidateQueries({ queryKey: ['environment-variables'] })
      toast.success(isLocal ? `Removed "${removed.key}"` : `Removed "${removed.key}" from every environment`, {
        action: {
          label: 'Undo',
          onClick: (event) => {
            playUndo(event)
            restoreRemovedKey(envId, removed)
              .catch((error: unknown) => { toastApiError(error) })
              .finally(() => { void queryClient.invalidateQueries({ queryKey: ['environment-variables'] }) })
          },
        },
      })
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
