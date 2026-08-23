import { forwardRef, type KeyboardEvent } from 'react'
import { Layers, Zap, Braces, FolderKanban, Keyboard, Moon, Settings, Sun } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { MethodBadge } from '@/components/MethodBadge'
import { useProjectList } from '@/features/projects/queries/useProjectList'
import { useAllProjectsEndpointList } from '@/features/endpoints/queries/useAllProjectsEndpointList'
import { useAllProjectsResourceList } from '@/features/resources/queries/useAllProjectsResourceList'
import { useAllProjectsScenarioSuiteList } from '@/features/scenarios/queries/useAllProjectsScenarioSuiteList'
import { useAllProjectsEnvironmentList } from '@/features/variables/queries/useAllProjectsEnvironmentList'
import { matchesEndpointQuery } from '@/lib/endpointSearch'
import { fuzzyMatch } from '@/lib/fuzzyMatch'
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
  onSelectProject: (project: Project) => void
  onSelectAction: (actionId: GlobalSearchActionId) => void
  /** ArrowUp while the first result is focused hands focus back to the search input above
   * it, so keyboard navigation never gets stuck once it has moved off the input. */
  onExitToInput: () => void
  /** Escape while focus sits on a result button — the input's own Escape handler only
   * fires while focus is still on the input itself. */
  onClose: () => void
}

/** Context-free workspace actions — reachable regardless of what's selected, unlike
 * "New Endpoint"/"New Workflow" which need a project already open. Deliberately small:
 * still no new fuzzy-search dependency and no `Ctrl+K` reassignment, matching the
 * boundary the 2026-08-20/21 UX audit sessions drew for this opportunity. */
const ACTIONS: { id: GlobalSearchActionId; label: string }[] = [
  { id: 'new-project', label: 'New project' },
  { id: 'toggle-theme', label: 'Toggle theme' },
  { id: 'open-shortcuts', label: 'Keyboard shortcuts' },
]

/** Phase 6.2 P2-5 — flat, read-only cross-project result list. Originally swapped in for
 * the normal folder/endpoint tree when a `FolderTreePanel`'s search scope was `'global'`;
 * as of the 2026-08-22 command-palette slice it's mounted inside `CommandPalette.tsx`'s
 * overlay instead (`Ctrl+Shift+K`), reachable regardless of sidebar state — this component
 * itself is unchanged, still pure/prop-driven. Fetches every one of the current user's
 * projects' endpoints (not just already-expanded sidebar panels), so a match in a collapsed
 * project still surfaces here. No drag, no edit/delete — this is a jump-to-result list, not
 * a tree node (unlike `EndpointRow`).
 *
 * 2026-08-21 UX audit — broadened from endpoints-only to also surface Resources, Workflows,
 * Environments, and context-free Actions, since `Ctrl+K` is the app's only cross-entity
 * search surface and was spending it on the narrowest slice of what a user might be
 * looking for.
 *
 * 2026-08-21 UX audit follow-up — added a Projects category (jump straight to a project's
 * Settings tab without opening it in the sidebar first) and real keyboard navigation:
 * previously a keyboard-only user could type a query here but had no way to select a
 * result without reaching for the mouse. `ArrowDown` from the search input (wired in
 * `FolderTreePanel`) focuses the first result button; from there, plain DOM focus moves
 * between buttons in document order (`handleKeyDown` below), so `Enter`/`Space` activate a
 * result via native button semantics with no extra state to keep in sync. */
export const GlobalSearchResults = forwardRef<HTMLDivElement, GlobalSearchResultsProps>(function GlobalSearchResults(
  {
    query,
    theme,
    onSelectEndpoint,
    onSelectResource,
    onSelectWorkflow,
    onSelectEnvironment,
    onSelectProject,
    onSelectAction,
    onExitToInput,
    onClose,
  },
  ref,
) {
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
      if (fuzzyMatch(resource.name, query)) resourceResults.push({ resource, project })
    }
    for (const suite of workflowQueries[i]?.data ?? []) {
      if (fuzzyMatch(suite.name, query)) workflowResults.push({ suite, project })
    }
    for (const environment of environmentQueries[i]?.data ?? []) {
      if (fuzzyMatch(environment.name, query)) environmentResults.push({ environment, project })
    }
  })

  const projectResults = (projects ?? []).filter((project) => fuzzyMatch(project.name, query))
  const actionResults = ACTIONS.filter((action) => fuzzyMatch(action.label, query))

  const totalResults =
    endpointResults.length +
    resourceResults.length +
    workflowResults.length +
    environmentResults.length +
    projectResults.length +
    actionResults.length

  function handleKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'Escape') {
      e.preventDefault()
      onClose()
      return
    }
    const target = e.target as HTMLElement
    if (target.tagName !== 'BUTTON') return
    const buttons = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button'))
    const idx = buttons.indexOf(target as HTMLButtonElement)
    if (idx === -1) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      buttons[idx + 1]?.focus()
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (idx === 0) onExitToInput()
      else buttons[idx - 1]?.focus()
    }
  }

  if (isLoading) {
    return (
      <div ref={ref} className="px-2 py-1 flex flex-col gap-1">
        <Skeleton className="h-6 w-full" />
        <Skeleton className="h-6 w-4/5" />
      </div>
    )
  }

  if (totalResults === 0) {
    return (
      <div ref={ref}>
        <p className="px-2 py-1 text-xs text-muted-foreground">No matching results in any project.</p>
      </div>
    )
  }

  return (
    <div ref={ref} className="px-1 flex flex-col gap-0.5" onKeyDown={handleKeyDown}>
      {endpointResults.map(({ endpoint, project }) => (
        <button
          key={`endpoint-${endpoint.id}`}
          type="button"
          className="w-full min-h-7 px-1.5 py-1 flex flex-col gap-0.5 rounded-sm text-left hover:bg-accent/60 focus:outline-none focus-visible:bg-accent focus-visible:text-accent-foreground focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset"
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
          className="w-full min-h-7 px-1.5 py-1 flex flex-col gap-0.5 rounded-sm text-left hover:bg-accent/60 focus:outline-none focus-visible:bg-accent focus-visible:text-accent-foreground focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset"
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
          className="w-full min-h-7 px-1.5 py-1 flex flex-col gap-0.5 rounded-sm text-left hover:bg-accent/60 focus:outline-none focus-visible:bg-accent focus-visible:text-accent-foreground focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset"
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
          className="w-full min-h-7 px-1.5 py-1 flex flex-col gap-0.5 rounded-sm text-left hover:bg-accent/60 focus:outline-none focus-visible:bg-accent focus-visible:text-accent-foreground focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset"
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

      {projectResults.map((project) => (
        <button
          key={`project-${project.id}`}
          type="button"
          className="w-full min-h-7 px-1.5 py-1 flex items-center gap-1.5 rounded-sm text-left hover:bg-accent/60 focus:outline-none focus-visible:bg-accent focus-visible:text-accent-foreground focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset"
          onClick={() => onSelectProject(project)}
        >
          <Settings size={12} className="shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1 truncate text-xs">{project.name}</span>
        </button>
      ))}

      {actionResults.map((action) => (
        <button
          key={`action-${action.id}`}
          type="button"
          className="w-full min-h-7 px-1.5 py-1 flex items-center gap-1.5 rounded-sm text-left hover:bg-accent/60 focus:outline-none focus-visible:bg-accent focus-visible:text-accent-foreground focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset"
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
})
