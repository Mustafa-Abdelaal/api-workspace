import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  activateAuthLogin,
  createAuthArea,
  createAuthLogin,
  deleteAuthArea,
  deleteAuthLogin,
  listAuthAreas,
  updateAuthArea,
  updateAuthLogin,
} from '@/features/projects/api'
import { projectsQueryKey } from '@/features/projects/queries/useProjectList'
import { scenarioSuitesQueryKey } from '@/features/scenarios/queries/useScenarioSuiteList'
import type {
  AuthArea,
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
 *  fields serve (ADR 039 §10). */
function useInvalidateLogins(projectId: string) {
  const queryClient = useQueryClient()
  return () => {
    void queryClient.invalidateQueries({ queryKey: authAreasQueryKey(projectId) })
    void queryClient.invalidateQueries({ queryKey: projectsQueryKey })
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

/** Deleting a login clears the Run as of every Workflow step that ran as it (ADR 039 §7), so the
 *  project's Workflows are refetched too. */
function useInvalidateLoginsAndWorkflows(projectId: string) {
  const queryClient = useQueryClient()
  const invalidate = useInvalidateLogins(projectId)
  return () => {
    invalidate()
    void queryClient.invalidateQueries({ queryKey: scenarioSuitesQueryKey(projectId) })
  }
}

export function useDeleteAuthArea(projectId: string) {
  const invalidate = useInvalidateLoginsAndWorkflows(projectId)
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
  const invalidate = useInvalidateLoginsAndWorkflows(projectId)
  return useMutation({
    mutationFn: (id: string) => deleteAuthLogin(id),
    onSuccess: invalidate,
  })
}

/** Switches the viewer's own active login in its area (ADR 039 §3); a teammate's stays as it is. */
export function useActivateAuthLogin() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (loginId: string) => activateAuthLogin(loginId),
    // The area's own project, not the hook's: a caller that re-renders with another project (the
    // palette closing, the project changing) while the request is out still updates the right list.
    onSuccess: (area) => {
      queryClient.setQueryData<AuthArea[]>(authAreasQueryKey(area.project_id), (areas) =>
        areas?.map((existing) => (existing.id === area.id ? area : existing)),
      )
    },
  })
}
