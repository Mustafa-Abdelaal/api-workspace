import { useQuery } from '@tanstack/react-query'
import { listFolders } from '@/features/folders/api'
import { folderListQueryKey } from '@/features/folders/queries/useFolderMutations'

export function useFolderList(projectId: string) {
  return useQuery({
    queryKey: folderListQueryKey(projectId),
    queryFn: () => listFolders(projectId),
    enabled: projectId !== '',
  })
}
