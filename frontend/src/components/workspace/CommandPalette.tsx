import { useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { History } from 'lucide-react'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { useUIStore } from '@/lib/store'
import { activateEnvironment } from '@/features/variables/api'
import { environmentListQueryKey } from '@/features/variables/queries/useEnvironments'
import { GlobalSearchResults, type GlobalSearchActionId } from '@/features/endpoints/components/GlobalSearchResults'
import type { Endpoint } from '@/types/endpoint'
import type { Resource } from '@/types/resource'
import { ApiError } from '@/lib/api'
import type { ScenarioSuite } from '@/types/scenario'
import type { Environment } from '@/types/variable'
import type { Project } from '@/types/project'

interface CommandPaletteProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

/** The workspace's cross-project, cross-entity command palette (2026-08-22 UX audit,
 * "Command palette" §21 opportunity — first slice). Promoted from `GlobalSearchResults`
 * being rendered inline inside `FolderTreePanel`'s sidebar (only reachable while the
 * sidebar is open/wide enough) to a real overlay reachable from anywhere in the
 * workspace. Reuses `GlobalSearchResults` verbatim — same entities, same dependency-free
 * fuzzy match, no new dependency added. `Ctrl+K` is unchanged (still focuses the
 * sidebar's own project-scoped tree filter in `FolderTreePanel`); `Ctrl+Shift+K` now
 * opens this palette instead of swapping the sidebar into a global-scope inline list. */
export function CommandPalette({ open, onOpenChange }: CommandPaletteProps) {
  const [query, setQuery] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const resultsRef = useRef<HTMLDivElement>(null)
  const queryClient = useQueryClient()

  const theme = useUIStore((s) => s.theme)
  const toggleTheme = useUIStore((s) => s.toggleTheme)
  const setSelectedProject = useUIStore((s) => s.setSelectedProject)
  const openTab = useUIStore((s) => s.openTab)
  const recordRecentEndpoint = useUIStore((s) => s.recordRecentEndpoint)
  const openResourceFieldManager = useUIStore((s) => s.openResourceFieldManager)
  const setActiveScenarioSuiteId = useUIStore((s) => s.setActiveScenarioSuiteId)
  const triggerOpenScenarioSuite = useUIStore((s) => s.triggerOpenScenarioSuite)
  const setActiveEnvironment = useUIStore((s) => s.setActiveEnvironment)
  const triggerShortcutsDialog = useUIStore((s) => s.triggerShortcutsDialog)
  const setIsCreatingProject = useUIStore((s) => s.setIsCreatingProject)
  const recentSearchQueries = useUIStore((s) => s.recentSearchQueries)
  const recordRecentSearchQuery = useUIStore((s) => s.recordRecentSearchQuery)

  function close(recordQuery: boolean) {
    if (recordQuery && query.trim()) recordRecentSearchQuery(query)
    onOpenChange(false)
    setQuery('')
  }

  function handleEndpointSelect(endpoint: Endpoint, project: Project) {
    setSelectedProject(project.id)
    openTab({ type: 'endpoint', id: endpoint.id, endpointId: endpoint.id, projectId: project.id })
    recordRecentEndpoint({
      endpointId: endpoint.id,
      projectId: project.id,
      method: endpoint.method,
      name: endpoint.name ?? endpoint.path,
      path: endpoint.path,
    })
    close(true)
  }

  function handleResourceSelect(resource: Resource, project: Project) {
    setSelectedProject(project.id)
    openResourceFieldManager(resource.id)
    close(true)
  }

  function handleWorkflowSelect(suite: ScenarioSuite, project: Project) {
    setSelectedProject(project.id)
    setActiveScenarioSuiteId(suite.id)
    triggerOpenScenarioSuite()
    close(true)
  }

  // Activates the environment directly via the API + a targeted invalidation, rather than
  // the `useActivateEnvironment(selectedProjectId)` mutation hook — that hook would still be
  // bound to the *previous* render's selectedProjectId in this same synchronous handler,
  // since `setSelectedProject` above only takes effect next render.
  function handleEnvironmentSelect(environment: Environment, project: Project) {
    setSelectedProject(project.id)
    const previous = useUIStore.getState().activeEnvironmentId
    setActiveEnvironment(environment.id)
    activateEnvironment(environment.id)
      .catch((error: unknown) => {
        // Only a server rejection undoes the local pick — a request cut off by a reload or
        // navigation (or never sent) leaves this browser's selection standing.
        if (error instanceof ApiError) setActiveEnvironment(previous)
        toast.error('Failed to activate environment')
      })
      .finally(() => {
        void queryClient.invalidateQueries({ queryKey: environmentListQueryKey(project.id) })
      })
    close(true)
  }

  function handleActionSelect(actionId: GlobalSearchActionId) {
    if (actionId === 'toggle-theme') toggleTheme()
    else if (actionId === 'open-shortcuts') triggerShortcutsDialog()
    else setIsCreatingProject(true)
    close(true)
  }

  function handleProjectSelect(project: Project) {
    setSelectedProject(project.id)
    openTab({ type: 'project', id: project.id, endpointId: '', projectId: project.id, label: project.name })
    close(true)
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setQuery('')
        onOpenChange(next)
      }}
    >
      <DialogContent
        className="top-24 -translate-y-0 sm:max-w-lg gap-0 p-0"
        initialFocus={inputRef}
        showCloseButton={false}
        aria-label="Command palette"
      >
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <div className="p-2 border-b border-border">
          <input
            ref={inputRef}
            className="w-full h-8 text-sm bg-background border border-border rounded-sm px-2 placeholder:text-muted-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring"
            placeholder="Search endpoints, resources, workflows, environments, projects…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault()
                close(false)
                return
              }
              if (query.trim() && e.key === 'ArrowDown') {
                e.preventDefault()
                resultsRef.current?.querySelector<HTMLButtonElement>('button')?.focus()
              }
            }}
            aria-label="Command palette search"
          />
        </div>

        <div className="max-h-96 overflow-y-auto p-1">
          {!query.trim() && recentSearchQueries.length > 0 && (
            <div className="px-1 py-1.5 flex flex-col gap-1">
              <span className="px-1 text-[10px] font-medium text-muted-foreground uppercase tracking-wide">
                Recent searches
              </span>
              <div className="flex flex-col gap-0.5">
                {recentSearchQueries.map((q) => (
                  <button
                    key={q}
                    type="button"
                    className="w-full min-h-7 px-1.5 py-1 flex items-center gap-1.5 rounded-sm text-left hover:bg-accent hover:text-accent-foreground"
                    onClick={() => setQuery(q)}
                  >
                    <History size={12} className="shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1 truncate text-xs">{q}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {!query.trim() && recentSearchQueries.length === 0 && (
            <p className="px-2 py-3 text-xs text-muted-foreground text-center">
              Search endpoints, resources, workflows, environments, and projects.
            </p>
          )}

          {query.trim() && (
            <GlobalSearchResults
              ref={resultsRef}
              query={query}
              theme={theme}
              onSelectEndpoint={handleEndpointSelect}
              onSelectResource={handleResourceSelect}
              onSelectWorkflow={handleWorkflowSelect}
              onSelectEnvironment={handleEnvironmentSelect}
              onSelectProject={handleProjectSelect}
              onSelectAction={handleActionSelect}
              onExitToInput={() => inputRef.current?.focus()}
              onClose={() => close(false)}
            />
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
