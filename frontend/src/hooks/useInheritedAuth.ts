import { useCallback, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useAuthAreas } from '@/features/projects/queries/useAuthAreas'
import { useProjectList } from '@/features/projects/queries/useProjectList'
import { useEndpointList } from '@/features/endpoints/queries/useEndpointList'
import { listFolders } from '@/features/folders/api'
import { folderListQueryKey } from '@/features/folders/queries/useFolderMutations'
import { resolveInheritedAuth, type InheritedAuth } from '@/lib/authAreas'
import type { AuthConfig } from '@/lib/authInjector'

/**
 * Resolves `inherit` for any endpoint of a project (ADR 039 §1): the viewer's active login in the
 * area that governs it. Every send path (Send, a Workflow run, a step's Send) and every place that
 * names the inherited auth reads it from here, so they can't disagree. Until the areas load, the
 * project's default-auth fields (the Default login) stand in.
 */
export function useInheritedAuthResolver(projectId: string | null | undefined) {
  const id = projectId ?? ''
  const { data: areas } = useAuthAreas(id)
  const { data: projects } = useProjectList()
  const { data: endpoints } = useEndpointList(id)
  // The same query as `useFolderList`, which has no guard for a missing project.
  const { data: folders } = useQuery({
    queryKey: folderListQueryKey(id),
    queryFn: () => listFolders(id),
    enabled: !!id,
  })
  const project = projects?.find((p) => p.id === projectId)

  return useCallback(
    (endpointId: string | null | undefined, runAsLoginId?: string | null): InheritedAuth =>
      resolveInheritedAuth(
        {
          areas,
          folders,
          endpoints,
          projectDefault: {
            authType: project?.default_auth_type,
            authConfig: project?.default_auth_config as AuthConfig | null | undefined,
          },
        },
        endpointId,
        runAsLoginId,
      ),
    [areas, folders, endpoints, project?.default_auth_type, project?.default_auth_config],
  )
}

/** `inherit` resolved for one endpoint (`null`: a request with no endpoint, governed by the default
 *  area), or for the login a Workflow step runs as (ADR 039 §7). */
export function useInheritedAuth(
  projectId: string | null | undefined,
  endpointId: string | null | undefined,
  runAsLoginId?: string | null,
): InheritedAuth {
  const resolve = useInheritedAuthResolver(projectId)
  return useMemo(() => resolve(endpointId, runAsLoginId), [resolve, endpointId, runAsLoginId])
}
