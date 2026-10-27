import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  createAuthArea,
  createAuthLogin,
  deleteAuthArea,
  deleteAuthLogin,
  listAuthAreas,
  updateAuthArea,
  updateAuthLogin,
} from '@/features/projects/api'
import { projectsQueryKey } from '@/features/projects/queries/useProjectList'
import type {
  CreateAuthAreaPayload,
  CreateAuthLoginPayload,
  UpdateAuthAreaPayload,
  UpdateAuthLoginPayload,
} from '@/types/authArea'

export const authAreasQueryKey = (projectId: string) => ['projects', projectId, 'auth-areas'] as const

/** The project's auth areas (ADR 039), the default one (*Everything else*) first. */
export function useAuthAreas(projectId: string) {
  return useQuery({
    queryKey: authAreasQueryKey(projectId),
    queryFn: () => listAuthAreas(projectId),
    enabled: !!projectId,
  })
}

/** A login write can change the project's Default login, which `ProjectResource`'s default-auth
 *  fields and the `environments/{environment}/auth-config` endpoints serve to Send (ADR 039 §10). */
function useInvalidateLogins(projectId: string) {
  const queryClient = useQueryClient()
  return () => {
    void queryClient.invalidateQueries({ queryKey: authAreasQueryKey(projectId) })
    void queryClient.invalidateQueries({ queryKey: projectsQueryKey })
    void queryClient.invalidateQueries({ queryKey: ['environment-auth-config'] })
  }
}

export function useCreateAuthArea(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: CreateAuthAreaPayload) => createAuthArea(projectId, payload),
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: authAreasQueryKey(projectId) }) },
  })
}

export function useUpdateAuthArea(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateAuthAreaPayload }) => updateAuthArea(id, payload),
    // A target moved here leaves the area that had it: refetch every area, not just this one.
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: authAreasQueryKey(projectId) }) },
  })
}

export function useDeleteAuthArea(projectId: string) {
  const invalidate = useInvalidateLogins(projectId)
  return useMutation({
    mutationFn: (id: string) => deleteAuthArea(id),
    onSuccess: invalidate,
  })
}

export function useCreateAuthLogin(projectId: string) {
  const invalidate = useInvalidateLogins(projectId)
  return useMutation({
    mutationFn: ({ areaId, payload }: { areaId: string; payload: CreateAuthLoginPayload }) =>
      createAuthLogin(areaId, payload),
    onSuccess: invalidate,
  })
}

export function useUpdateAuthLogin(projectId: string) {
  const invalidate = useInvalidateLogins(projectId)
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateAuthLoginPayload }) => updateAuthLogin(id, payload),
    onSuccess: invalidate,
  })
}

export function useDeleteAuthLogin(projectId: string) {
  const invalidate = useInvalidateLogins(projectId)
  return useMutation({
    mutationFn: (id: string) => deleteAuthLogin(id),
    onSuccess: invalidate,
  })
}
