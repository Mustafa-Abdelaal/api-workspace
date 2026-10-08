import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { importOpenApi, type OpenApiImportTarget } from '@/features/projects/api'
import type { OpenApiImportBody } from '@/lib/importOpenApi'

/**
 * The Import dialog's preview: a dry run of the file against the chosen destination. It writes
 * nothing, so it is a query keyed by the file, the destination and the override choice. A new
 * project's name doesn't change what the import would do, so it isn't part of the key.
 */
export function useOpenApiImportPreview(
  fileKey: string,
  body: OpenApiImportBody,
  target: OpenApiImportTarget | null,
  override: boolean,
) {
  return useQuery({
    queryKey: ['openapi-import-preview', fileKey, target?.mode ?? null, target?.mode === 'existing' ? target.projectId : null, override],
    queryFn: () => importOpenApi(target!, body, true, override),
    enabled: target !== null,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  })
}

export function useOpenApiImport() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ target, body, override }: { target: OpenApiImportTarget; body: OpenApiImportBody; override: boolean }) =>
      importOpenApi(target, body, false, override),
    // An import can touch the project list and the project's folders, endpoints, DTOs, Resources,
    // fields and variables, so everything cached is refetched rather than a hand-kept key list —
    // except the preview, whose dry run would now only repeat what was just applied.
    onSuccess: () =>
      queryClient.invalidateQueries({ predicate: (query) => query.queryKey[0] !== 'openapi-import-preview' }),
  })
}
