import { useMutation, useQueryClient } from '@tanstack/react-query'
import { createProject, updateProject, deleteProject } from '@/features/projects/api'
import type { CreateProjectPayload, UpdateProjectPayload } from '@/features/projects/api'
import { projectsQueryKey } from './useProjectList'
import { useUIStore } from '@/lib/store'

export function useCreateProject() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: CreateProjectPayload) => createProject(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: projectsQueryKey })
    },
  })
}

export function useUpdateProject() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateProjectPayload }) =>
      updateProject(id, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: projectsQueryKey })
    },
  })
}

export function useDeleteProject() {
  const queryClient = useQueryClient()
  const clearProjectTabs = useUIStore((s) => s.clearProjectTabs)
  return useMutation({
    mutationFn: (id: string) => deleteProject(id),
    onSuccess: (_data, id) => {
      clearProjectTabs(id)
      void queryClient.invalidateQueries({ queryKey: projectsQueryKey })
    },
  })
}
