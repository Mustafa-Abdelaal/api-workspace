import { useMutation, useQueryClient } from '@tanstack/react-query'
import { createFolder, updateFolder, deleteFolder, duplicateFolder } from '@/features/folders/api'
import { endpointListQueryKey } from '@/features/endpoints/queries/useEndpointList'
import { toastApiError } from '@/lib/toastError'
import type { CreateFolderPayload, UpdateFolderPayload } from '@/types/folder'

export function folderListQueryKey(projectId: string) {
  return ['folders', projectId] as const
}

export function useCreateFolder(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: CreateFolderPayload) => createFolder(projectId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: folderListQueryKey(projectId) })
    },
  })
}

export function useUpdateFolder(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateFolderPayload }) =>
      updateFolder(id, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: folderListQueryKey(projectId) })
    },
  })
}

export function useDuplicateFolder(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => duplicateFolder(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: folderListQueryKey(projectId) })
      void queryClient.invalidateQueries({ queryKey: endpointListQueryKey(projectId) })
    },
    onError: (error) => {
      toastApiError(error)
    },
  })
}

export function useDeleteFolder(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteFolder(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: folderListQueryKey(projectId) })
      void queryClient.invalidateQueries({ queryKey: endpointListQueryKey(projectId) })
    },
  })
}
