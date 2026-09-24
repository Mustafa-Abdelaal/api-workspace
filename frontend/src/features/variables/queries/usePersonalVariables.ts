import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { toastApiError } from '@/lib/toastError'
import {
  listGlobalVariables,
  createGlobalVariable,
  updateGlobalVariable,
  deleteGlobalVariable,
  listVariableOverrides,
  createVariableOverride,
  updateVariableOverride,
  deleteVariableOverride,
} from '@/features/variables/api'
import type { GlobalVariable, VariableOverride } from '@/types/variable'

// "Personal" variables: Global variables and per-project Variable Overrides are both
// stored on the signed-in user's own account (so they follow the user between the web
// and desktop builds) and are never visible to any other project member.

export const globalVariableQueryKey = ['global-variables'] as const

export function variableOverrideQueryKey(projectId: string) {
  return ['variable-overrides', projectId] as const
}

// ── Global variables ──────────────────────────────────────────────────────────

export function useGlobalVariableList() {
  return useQuery({
    queryKey: globalVariableQueryKey,
    queryFn: listGlobalVariables,
    staleTime: 0,
  })
}

export function useCreateGlobalVariable() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: { key: string; value: string | null }) => createGlobalVariable(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: globalVariableQueryKey })
      toast.success('Variable saved')
    },
    onError: (error) => { toastApiError(error) },
  })
}

export function useUpdateGlobalVariable() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: { key?: string; value?: string | null } }) =>
      updateGlobalVariable(id, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: globalVariableQueryKey })
      toast.success('Variable saved')
    },
    onError: (error) => { toastApiError(error) },
  })
}

export function useDeleteGlobalVariable() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteGlobalVariable(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: globalVariableQueryKey })
    },
    onError: (error) => { toastApiError(error) },
  })
}

/**
 * Upserts a Global variable by key — updates the cached row with that key if one
 * exists, otherwise creates it. Used by every write-back path that targets Global
 * scope (chain rules, Workflow extraction, "Use as variable").
 */
export function useUpsertGlobalVariable() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ key, value }: { key: string; value: string }) => {
      const cached = queryClient.getQueryData<GlobalVariable[]>(globalVariableQueryKey)
      const existing = cached?.find((v) => v.key === key)
      if (existing) return updateGlobalVariable(existing.id, { value })
      return createGlobalVariable({ key, value })
    },
    onSuccess: (updated) => {
      queryClient.setQueryData<GlobalVariable[]>(globalVariableQueryKey, (old) => {
        if (!old) return old
        return old.some((v) => v.id === updated.id)
          ? old.map((v) => (v.id === updated.id ? updated : v))
          : [...old, updated]
      })
      void queryClient.invalidateQueries({ queryKey: globalVariableQueryKey })
    },
  })
}

// ── Variable overrides ────────────────────────────────────────────────────────

export function useVariableOverrideList(projectId: string | null) {
  return useQuery({
    queryKey: variableOverrideQueryKey(projectId ?? ''),
    queryFn: () => listVariableOverrides(projectId!),
    enabled: projectId != null,
    staleTime: 0,
  })
}

export function useCreateVariableOverride(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: { key: string; value: string | null }) => createVariableOverride(projectId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: variableOverrideQueryKey(projectId) })
    },
    onError: (error) => { toastApiError(error) },
  })
}

export function useUpdateVariableOverride(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: { value?: string | null } }) =>
      updateVariableOverride(id, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: variableOverrideQueryKey(projectId) })
      toast.success('Override saved')
    },
    onError: (error) => { toastApiError(error) },
  })
}

export function useDeleteVariableOverride(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteVariableOverride(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: variableOverrideQueryKey(projectId) })
    },
    onError: (error) => { toastApiError(error) },
  })
}

/** The cached override row for `key` in `projectId`, if the user has one. */
export function findCachedOverride(
  queryClient: QueryClient,
  projectId: string | null,
  key: string,
): VariableOverride | undefined {
  if (!projectId) return undefined
  return queryClient
    .getQueryData<VariableOverride[]>(variableOverrideQueryKey(projectId))
    ?.find((o) => o.key === key)
}

/**
 * Writes `value` into the user's own override for `key` (creating it if missing) and
 * patches the query cache synchronously with the response, so a caller that re-reads
 * the override immediately after awaiting this (e.g. `useExecuteRequest`'s
 * refresh-and-retry-on-401) never sees the stale value.
 *
 * Shared-scope write-backs (`useUpsertEnvironmentVariable`/`useUpsertProjectVariable`)
 * route through this whenever the key is overridden — resolution reads the override
 * first, so writing the shared row instead would be invisible to this user and would
 * publish their value (often a freshly-issued token) to every other project member.
 */
export async function upsertVariableOverride(
  queryClient: QueryClient,
  projectId: string,
  key: string,
  value: string,
): Promise<VariableOverride> {
  const existing = findCachedOverride(queryClient, projectId, key)
  const saved = existing
    ? await updateVariableOverride(existing.id, { value })
    : await createVariableOverride(projectId, { key, value })
  queryClient.setQueryData<VariableOverride[]>(variableOverrideQueryKey(projectId), (old) => {
    if (!old) return [saved]
    return old.some((o) => o.id === saved.id)
      ? old.map((o) => (o.id === saved.id ? saved : o))
      : [...old, saved]
  })
  void queryClient.invalidateQueries({ queryKey: variableOverrideQueryKey(projectId) })
  return saved
}

export function useUpsertVariableOverride(projectId: string | null) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ key, value }: { key: string; value: string }) => {
      if (!projectId) return
      return upsertVariableOverride(queryClient, projectId, key, value)
    },
  })
}
