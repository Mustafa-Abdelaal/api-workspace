import { Layers, Zap, Braces, FolderKanban, Keyboard, Moon, Sun } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { MethodBadge } from '@/components/MethodBadge'
import { useProjectList } from '@/features/projects/queries/useProjectList'
import { useAllProjectsEndpointList } from '@/features/endpoints/queries/useAllProjectsEndpointList'
import { useAllProjectsResourceList } from '@/features/resources/queries/useAllProjectsResourceList'
import { useAllProjectsScenarioSuiteList } from '@/features/scenarios/queries/useAllProjectsScenarioSuiteList'
import { useAllProjectsEnvironmentList } from '@/features/variables/queries/useAllProjectsEnvironmentList'
import { matchesEndpointQuery } from '@/lib/endpointSearch'
import type { Endpoint } from '@/types/endpoint'
import type { Resource } from '@/types/resource'
import type { ScenarioSuite } from '@/types/scenario'
import type { Environment } from '@/types/variable'
import type { Project } from '@/types/project'

export type GlobalSearchActionId = 'toggle-theme' | 'open-shortcuts' | 'new-project'

interface GlobalSearchResultsProps {
  query: string
  theme: 'dark' | 'light'
  onSelectEndpoint: (endpoint: Endpoint, project: Project) => void
  onSelectResource: (resource: Resource, project: Project) => void
  onSelectWorkflow: (suite: ScenarioSuite, project: Project) => void
  onSelectEnvironment: (environment: Environment, project: Project) => void
  onSelectAction: (actionId: GlobalSearchActionId) => void
}

function matchesNameQuery(name: string, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  return name.toLowerCase().includes(q)
}

/** Context-free workspace actions — reachable regardless of what's selected, unlike
 * "New Endpoint"/"New Workflow" which need a project already open. Deliberately small:
 * the 2026-08-20 UX audit's command-palette opportunity is scoped down to this slice
 * rather than a full fuzzy action palette (new dependency, `Ctrl+K` reassignment). */
const ACTIONS: { id: GlobalSearchActionId; label: string }[] = [
  { id: 'new-project', label: 'New project' },
  { id: 'toggle-theme', label: 'Toggle theme' },
  { id: 'open-shortcuts', label: 'Keyboard shortcuts' },
]

/** Phase 6.2 P2-5 — flat, read-only cross-project result list, swapped in for the normal
 * folder/endpoint tree when a `FolderTreePanel`'s search scope is `'global'`. Fetches every
 * one of the current user's projects' endpoints (not just already-expanded sidebar panels),
 * so a match in a collapsed project still surfaces here. No drag, no edit/delete — this is a
 * jump-to-result list, not a tree node (unlike `EndpointRow`).
 *
 * 2026-08-21 UX audit — broadened from endpoints-only to also surface Resources, Workflows,
 * and Environments, since `Ctrl+K` is the app's only cross-entity search surface and was
 * spending it on the narrowest slice of what a user might be looking for. */
export function GlobalSearchResults({
  query,
  theme,
  onSelectEndpoint,
  onSelectResource,
  onSelectWorkflow,
  onSelectEnvironment,
  onSelectAction,
}: GlobalSearchResultsProps) {
  const { data: projects, isLoading: projectsLoading } = useProjectList()
  const projectIds = (projects ?? []).map((p) => p.id)
  const projectsReady = projects !== undefined

  const endpointQueries = useAllProjectsEndpointList(projectIds, projectsReady)
  const resourceQueries = useAllProjectsResourceList(projectIds, projectsReady)
  const workflowQueries = useAllProjectsScenarioSuiteList(projectIds, projectsReady)
  const environmentQueries = useAllProjectsEnvironmentList(projectIds, projectsReady)

  const isLoading =
    projectsLoading ||
    endpointQueries.some((q) => q.isLoading) ||
    resourceQueries.some((q) => q.isLoading) ||
    workflowQueries.some((q) => q.isLoading) ||
    environmentQueries.some((q) => q.isLoading)

  const endpointResults: { endpoint: Endpoint; project: Project }[] = []
  const resourceResults: { resource: Resource; project: Project }[] = []
  const workflowResults: { suite: ScenarioSuite; project: Project }[] = []
  const environmentResults: { environment: Environment; project: Project }[] = []

  ;(projects ?? []).forEach((project, i) => {
    for (const endpoint of endpointQueries[i]?.data ?? []) {
      if (matchesEndpointQuery(endpoint, query)) endpointResults.push({ endpoint, project })
    }
    for (const resource of resourceQueries[i]?.data ?? []) {
      if (matchesNameQuery(resource.name, query)) resourceResults.push({ resource, project })
    }
    for (const suite of workflowQueries[i]?.data ?? []) {
      if (matchesNameQuery(suite.name, query)) workflowResults.push({ suite, project })
    }
    for (const environment of environmentQueries[i]?.data ?? []) {
      if (matchesNameQuery(environment.name, query)) environmentResults.push({ environment, project })
    }
  })

  const actionResults = ACTIONS.filter((action) => matchesNameQuery(action.label, query))

  const totalResults =
    endpointResults.length +
    resourceResults.length +
    workflowResults.length +
    environmentResults.length +
    actionResults.length

  if (isLoading) {
    return (
      <div className="px-2 py-1 flex flex-col gap-1">
        <Skeleton className="h-6 w-full" />
        <Skeleton className="h-6 w-4/5" />
      </div>
    )
  }

  if (totalResults === 0) {
    return <p className="px-2 py-1 text-xs text-muted-foreground">No matching results in any project.</p>
  }

  return (
    <div className="px-1 flex flex-col gap-0.5">
      {endpointResults.map(({ endpoint, project }) => (
        <button
          key={`endpoint-${endpoint.id}`}
          type="button"
          className="w-full min-h-7 px-1.5 py-1 flex flex-col gap-0.5 rounded-sm text-left hover:bg-accent hover:text-accent-foreground"
          onClick={() => onSelectEndpoint(endpoint, project)}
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

      {resourceResults.map(({ resource, project }) => (
        <button
          key={`resource-${resource.id}`}
          type="button"
          className="w-full min-h-7 px-1.5 py-1 flex flex-col gap-0.5 rounded-sm text-left hover:bg-accent hover:text-accent-foreground"
          onClick={() => onSelectResource(resource, project)}
        >
          <span className="flex items-center gap-1.5">
            <Layers size={12} className="shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate text-xs">{resource.name}</span>
          </span>
          <span className="truncate pl-6 text-[10px] text-muted-foreground" title={project.name}>
            {project.name}
          </span>
        </button>
      ))}

      {workflowResults.map(({ suite, project }) => (
        <button
          key={`workflow-${suite.id}`}
          type="button"
          className="w-full min-h-7 px-1.5 py-1 flex flex-col gap-0.5 rounded-sm text-left hover:bg-accent hover:text-accent-foreground"
          onClick={() => onSelectWorkflow(suite, project)}
        >
          <span className="flex items-center gap-1.5">
            <Zap size={12} className="shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate text-xs">{suite.name}</span>
          </span>
          <span className="truncate pl-6 text-[10px] text-muted-foreground" title={project.name}>
            {project.name}
          </span>
        </button>
      ))}

      {environmentResults.map(({ environment, project }) => (
        <button
          key={`environment-${environment.id}`}
          type="button"
          className="w-full min-h-7 px-1.5 py-1 flex flex-col gap-0.5 rounded-sm text-left hover:bg-accent hover:text-accent-foreground"
          onClick={() => onSelectEnvironment(environment, project)}
        >
          <span className="flex items-center gap-1.5">
            <Braces size={12} className="shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate text-xs">{environment.name}</span>
          </span>
          <span className="truncate pl-6 text-[10px] text-muted-foreground" title={project.name}>
            {project.name}
          </span>
        </button>
      ))}

      {actionResults.map((action) => (
        <button
          key={`action-${action.id}`}
          type="button"
          className="w-full min-h-7 px-1.5 py-1 flex items-center gap-1.5 rounded-sm text-left hover:bg-accent hover:text-accent-foreground"
          onClick={() => onSelectAction(action.id)}
        >
          {action.id === 'new-project' && <FolderKanban size={12} className="shrink-0 text-muted-foreground" />}
          {action.id === 'toggle-theme' &&
            (theme === 'dark' ? (
              <Sun size={12} className="shrink-0 text-muted-foreground" />
            ) : (
              <Moon size={12} className="shrink-0 text-muted-foreground" />
            ))}
          {action.id === 'open-shortcuts' && <Keyboard size={12} className="shrink-0 text-muted-foreground" />}
          <span className="min-w-0 flex-1 truncate text-xs">{action.label}</span>
        </button>
      ))}
    </div>
  )
}
