import { useQuery } from '@tanstack/react-query'
import { getContractRemovalPreview } from '@/features/projects/api'
/** Not nested under the endpoint list's key: invalidating the endpoints after a removal must not refetch
 *  the preview of the contract just removed (a 404). It is fetched fresh each time the dialog opens. */
export const contractRemovalPreviewQueryKey = (projectId: string, contractId: string) =>
  ['contract-removal-preview', projectId, contractId] as const

/** What removing a stored contract would delete and detach (ADR 037 §5), for the confirm dialog.
 *  `null` disables it (the dialog is closed). Always fetched fresh: it describes the rows as they are now. */
export function useContractRemovalPreview(projectId: string, integrationId: string, contractId: string | null) {
  return useQuery({
    queryKey: contractRemovalPreviewQueryKey(projectId, contractId ?? ''),
    queryFn: () => getContractRemovalPreview(integrationId, contractId as string),
    enabled: !!contractId,
    staleTime: 0,
    gcTime: 0,
  })
}
