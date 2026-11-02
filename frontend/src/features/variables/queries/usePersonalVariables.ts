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
import { applicableOverrides } from '@/lib/interpolation'
import { canEditProject } from '@/lib/permissions'
import { projectsQueryKey } from '@/features/projects/queries/useProjectList'
import type { GlobalVariable, VariableOverride } from '@/types/variable'
import type { Project } from '@/types/project'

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
    mutationFn: (payload: { key: string; value: string | null; is_secret?: boolean | null }) => createGlobalVariable(payload),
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
    mutationFn: ({ id, payload }: { id: string; payload: { key?: string; value?: string | null; is_secret?: boolean | null } }) =>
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
    mutationFn: (payload: { key: string; value: string | null; is_secret?: boolean | null; environment_id?: string | null }) =>
      createVariableOverride(projectId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: variableOverrideQueryKey(projectId) })
    },
    onError: (error) => { toastApiError(error) },
  })
}

export function useUpdateVariableOverride(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: { value?: string | null; is_secret?: boolean | null; environment_id?: string | null } }) =>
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

/** Whether the signed-in member may write `projectId`'s shared environment and project
 *  variables (`my_can_edit`, ADR 025), read from the cached project list. A member who may
 *  not has their write-backs (Workflow extraction, Send chain rules, "Use as variable", token
 *  refreshes) saved to their own Variable Override instead (WF-ANY-01). A project that isn't
 *  cached counts as editable: the write then goes to the shared row as before, and the server
 *  still enforces the right. */
export function canWriteSharedVariables(queryClient: QueryClient, projectId: string | null): boolean {
  if (!projectId) return true
  const project = queryClient.getQueryData<Project[]>(projectsQueryKey)?.find((p) => p.id === projectId)
  return project ? canEditProject(project) : true
}

/** The cached override row that resolution reads for `key` in `projectId` under
 *  `environmentId` (`null` = no environment selected): that environment's own override,
 *  else the all-environments one (VAR-01 — see `applicableOverrides`). */
export function findCachedOverride(
  queryClient: QueryClient,
  projectId: string | null,
  key: string,
  environmentId: string | null,
): VariableOverride | undefined {
  if (!projectId) return undefined
  const rows = queryClient.getQueryData<VariableOverride[]>(variableOverrideQueryKey(projectId)) ?? []
  return applicableOverrides(rows, environmentId).find((o) => o.key === key)
}

/** The cached override row for `key` saved for exactly `environmentId` — `null` is the
 *  all-environments row, not "whichever applies". */
export function findCachedOverrideIn(
  queryClient: QueryClient,
  projectId: string | null,
  key: string,
  environmentId: string | null,
): VariableOverride | undefined {
  if (!projectId) return undefined
  return queryClient
    .getQueryData<VariableOverride[]>(variableOverrideQueryKey(projectId))
    ?.find((o) => o.key === key && (o.environment_id ?? null) === environmentId)
}

/** Updates `existing` (or creates the row in `environmentId`) and patches the query cache
 *  synchronously with the response, so a caller that re-reads the override immediately
 *  after awaiting this (e.g. `useExecuteRequest`'s refresh-and-retry-on-401) never sees
 *  the stale value. */
async function saveOverride(
  queryClient: QueryClient,
  projectId: string,
  existing: VariableOverride | undefined,
  key: string,
  value: string,
  environmentId: string | null,
): Promise<VariableOverride> {
  const saved = existing
    ? await updateVariableOverride(existing.id, { value })
    : await createVariableOverride(projectId, { key, value, environment_id: environmentId })
  queryClient.setQueryData<VariableOverride[]>(variableOverrideQueryKey(projectId), (old) => {
    if (!old) return [saved]
    return old.some((o) => o.id === saved.id)
      ? old.map((o) => (o.id === saved.id ? saved : o))
      : [...old, saved]
  })
  void queryClient.invalidateQueries({ queryKey: variableOverrideQueryKey(projectId) })
  return saved
}

/**
 * Writes `value` into the override that applies for `key` under `environmentId` (that
 * environment's own, else the all-environments one), creating an all-environments
 * override when the user has neither. Tokens go through `upsertVariableOverrideIn` instead.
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
  environmentId: string | null,
): Promise<VariableOverride> {
  const existing = findCachedOverride(queryClient, projectId, key, environmentId)
  return saveOverride(queryClient, projectId, existing, key, value, existing?.environment_id ?? null)
}

/** Writes `value` into the override saved for exactly `environmentId` (`null` = all
 *  environments), creating it if missing. What a variable chip's override field saves, and
 *  where a token issued for the user's own login or OAuth 2.0 client goes: a token belongs to
 *  the environment it was issued in, so an all-environments row would carry, say, a Staging
 *  token to Production and beat Production's own token there (ADR 036 §4). */
export async function upsertVariableOverrideIn(
  queryClient: QueryClient,
  projectId: string,
  key: string,
  value: string,
  environmentId: string | null,
): Promise<VariableOverride> {
  const existing = findCachedOverrideIn(queryClient, projectId, key, environmentId)
  return saveOverride(queryClient, projectId, existing, key, value, environmentId)
}

export function useUpsertVariableOverrideIn(projectId: string | null) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ key, value, environmentId }: { key: string; value: string; environmentId: string | null }) => {
      if (!projectId) return
      return upsertVariableOverrideIn(queryClient, projectId, key, value, environmentId)
    },
    onError: (error) => { toastApiError(error) },
  })
}
