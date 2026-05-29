import { useQuery } from '@tanstack/react-query'
import { listExamples } from '@/features/examples/api'
import { exampleListQueryKey } from '@/features/examples/queries/useExampleMutations'

export function useExampleList(endpointId: string) {
  return useQuery({
    queryKey: exampleListQueryKey(endpointId),
    queryFn: () => listExamples(endpointId),
  })
}
