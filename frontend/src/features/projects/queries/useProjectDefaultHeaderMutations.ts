import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  createProjectDefaultHeader,
  updateProjectDefaultHeader,
  deleteProjectDefaultHeader,
} from '@/features/projects/api'
import { projectDefaultHeadersQueryKey } from './useProjectDefaultHeaders'
import type { CreateProjectDefaultHeaderPayload, UpdateProjectDefaultHeaderPayload } from '@/features/projects/api'

export function useCreateProjectDefaultHeader(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: CreateProjectDefaultHeaderPayload) =>
      createProjectDefaultHeader(projectId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: projectDefaultHeadersQueryKey(projectId) })
    },
  })
}

export function useUpdateProjectDefaultHeader(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateProjectDefaultHeaderPayload }) =>
      updateProjectDefaultHeader(id, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: projectDefaultHeadersQueryKey(projectId) })
    },
  })
}

export function useDeleteProjectDefaultHeader(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteProjectDefaultHeader(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: projectDefaultHeadersQueryKey(projectId) })
    },
  })
}
