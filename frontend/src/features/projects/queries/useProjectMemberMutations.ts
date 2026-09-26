import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  addProjectMember,
  updateProjectMember,
  removeProjectMember,
} from '@/features/projects/api'
import { projectMembersQueryKey } from './useProjectMembers'
import { projectsQueryKey } from './useProjectList'
import type { AddProjectMemberPayload, UpdateProjectMemberPayload } from '@/features/projects/api'

export function useAddProjectMember(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: AddProjectMemberPayload) => addProjectMember(projectId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: projectMembersQueryKey(projectId) })
      void queryClient.invalidateQueries({ queryKey: projectsQueryKey })
    },
  })
}

export function useUpdateProjectMember(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ memberId, payload }: { memberId: string; payload: UpdateProjectMemberPayload }) =>
      updateProjectMember(memberId, payload),
    // Returned so the mutation stays pending until the refetched row lands — the Can edit
    // checkbox would otherwise re-enable while still showing the old value.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: projectMembersQueryKey(projectId) }),
  })
}

export function useRemoveProjectMember(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (memberId: string) => removeProjectMember(memberId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: projectMembersQueryKey(projectId) })
      void queryClient.invalidateQueries({ queryKey: projectsQueryKey })
    },
  })
}
