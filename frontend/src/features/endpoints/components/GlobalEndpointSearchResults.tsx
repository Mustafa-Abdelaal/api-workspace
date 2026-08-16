import { Skeleton } from '@/components/ui/skeleton'
import { MethodBadge } from '@/components/MethodBadge'
import { useProjectList } from '@/features/projects/queries/useProjectList'
import { useAllProjectsEndpointList } from '@/features/endpoints/queries/useAllProjectsEndpointList'
import { matchesEndpointQuery } from '@/lib/endpointSearch'
import type { Endpoint } from '@/types/endpoint'
import type { Project } from '@/types/project'

interface GlobalEndpointSearchResultsProps {
  query: string
  onSelect: (endpoint: Endpoint, project: Project) => void
}

/** Phase 6.2 P2-5 — flat, read-only cross-project result list, swapped in for the normal
 * folder/endpoint tree when a `FolderTreePanel`'s search scope is `'global'`. Fetches every
 * one of the current user's projects' endpoints (not just already-expanded sidebar panels),
 * so a match in a collapsed project still surfaces here. No drag, no edit/delete — this is a
 * jump-to-result list, not a tree node (unlike `EndpointRow`). */
export function GlobalEndpointSearchResults({ query, onSelect }: GlobalEndpointSearchResultsProps) {
  const { data: projects, isLoading: projectsLoading } = useProjectList()
  const projectIds = (projects ?? []).map((p) => p.id)
  const endpointQueries = useAllProjectsEndpointList(projectIds, projects !== undefined)

  const isLoading = projectsLoading || endpointQueries.some((q) => q.isLoading)

  const results: { endpoint: Endpoint; project: Project }[] = []
  ;(projects ?? []).forEach((project, i) => {
    const endpoints = endpointQueries[i]?.data ?? []
    for (const endpoint of endpoints) {
      if (matchesEndpointQuery(endpoint, query)) results.push({ endpoint, project })
    }
  })

  if (isLoading) {
    return (
      <div className="px-2 py-1 flex flex-col gap-1">
        <Skeleton className="h-6 w-full" />
        <Skeleton className="h-6 w-4/5" />
      </div>
    )
  }

  if (results.length === 0) {
    return <p className="px-2 py-1 text-xs text-muted-foreground">No matching endpoints in any project.</p>
  }

  return (
    <div className="px-1 flex flex-col gap-0.5">
      {results.map(({ endpoint, project }) => (
        <button
          key={endpoint.id}
          type="button"
          className="w-full min-h-7 px-1.5 py-1 flex flex-col gap-0.5 rounded-sm text-left hover:bg-accent hover:text-accent-foreground"
          onClick={() => onSelect(endpoint, project)}
        >
          <span className="flex items-center gap-1.5">
            <MethodBadge method={endpoint.method} />
            {endpoint.name ? (
              <span className="min-w-0 flex-1 truncate text-xs">{endpoint.name}</span>
            ) : (
              <span className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">{endpoint.path}</span>
            )}
          </span>
          <span className="truncate pl-6 text-[10px] text-muted-foreground" title={project.name}>
            {project.name}
          </span>
        </button>
      ))}
    </div>
  )
}
