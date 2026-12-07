import { forwardRef, type ReactNode, useEffect } from 'react'
import {
  ArrowLeftRight,
  BookOpen,
  Braces,
  FilePlus,
  FolderKanban,
  FolderPlus,
  KeyRound,
  Keyboard,
  Layers,
  Link,
  LogOut,
  Moon,
  Play,
  Send,
  Settings,
  Sparkles,
  Volume2,
  SquarePen,
  Sun,
  Terminal,
  Undo2,
  Columns2,
  Rows2,
  ArrowRightLeft,
  Upload,
  Download,
  Variable,
  Zap,
} from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { MethodBadge } from '@/components/MethodBadge'
import { useProjectList } from '@/features/projects/queries/useProjectList'
import { useAllProjectsEndpointList } from '@/features/endpoints/queries/useAllProjectsEndpointList'
import { useAllProjectsResourceList } from '@/features/resources/queries/useAllProjectsResourceList'
import { useAllProjectsScenarioSuiteList } from '@/features/scenarios/queries/useAllProjectsScenarioSuiteList'
import { useAllProjectsEnvironmentList } from '@/features/variables/queries/useAllProjectsEnvironmentList'
import { useAllEnvironmentVariableLists } from '@/features/variables/queries/useAllEnvironmentVariableLists'
import { useGlobalVariableList } from '@/features/variables/queries/usePersonalVariables'
import { fuzzyScore, fuzzyWordsScore } from '@/lib/fuzzyMatch'
import { endpointWordsScore } from '@/lib/endpointSearch'
import { formatRelativeTime } from '@/lib/formatTime'
import { recentSendScore, sendStatusClass, sendTooltip } from '@/lib/recentSends'
import { useUIStore, type RecentSend } from '@/lib/store'
import {
  BASE_ACTIONS,
  PRESELECT_FIRST_ROW,
  handleResultListKeyDown,
  type GlobalSearchAction,
  type GlobalSearchActionId,
  type VariableSearchHit,
} from '@/lib/searchEverywhere'
import type { Endpoint } from '@/types/endpoint'
import type { Resource } from '@/types/resource'
import type { ScenarioSuite } from '@/types/scenario'
import type { Environment } from '@/types/variable'
import type { Project } from '@/types/project'

/** The most rows one query renders — the best-ranked ones; a longer list is noise. */
const MAX_RESULTS = 50

/** `fuzzyScore` of an exact match, and the small bonus a result from the open project gets. */
const EXACT_SCORE = 1000
const OPEN_PROJECT_BONUS = 5

function bestKeywordScore(keywords: string[] | undefined, query: string): number | null {
  let best: number | null = null
  for (const keyword of keywords ?? []) {
    const score = fuzzyWordsScore(keyword, query)
    if (score !== null && (best === null || score > best)) best = score
  }
  return best
}

/** Environment variables are fetched (one list per environment) only from this query length. */
const MIN_ENVIRONMENT_VARIABLE_QUERY = 2

interface GlobalSearchResultsProps {
  query: string
  theme: 'dark' | 'light'
  /** Commands to match alongside the entities; defaults to `BASE_ACTIONS`. */
  actions?: GlobalSearchAction[]
  onSelectEndpoint: (endpoint: Endpoint, project: Project) => void
  onSelectResource: (resource: Resource, project: Project) => void
  onSelectWorkflow: (suite: ScenarioSuite, project: Project) => void
  onSelectEnvironment: (environment: Environment, project: Project) => void
  onSelectVariable: (hit: VariableSearchHit) => void
  onSelectProject: (project: Project) => void
  onSelectSend: (send: RecentSend) => void
  onSelectAction: (actionId: GlobalSearchActionId) => void
  /** ArrowUp while the first result is focused hands focus back to the search input above
   * it, so keyboard navigation never gets stuck once it has moved off the input. */
  onExitToInput: () => void
  /** The highlight moved with an arrow key, from one row to another. */
  onMove?: (from: HTMLElement, to: HTMLElement) => void
  /** Escape while focus sits on a result button — the input's own Escape handler only
   * fires while focus is still on the input itself. */
  onClose: () => void
  /** Called when the first ranked result changes (so the palette can expose it to screen readers). */
  onFirstResultChange?: (name: string | null) => void
}

type SearchResult =
  | { kind: 'endpoint'; key: string; score: number; endpoint: Endpoint; project: Project }
  | { kind: 'resource'; key: string; score: number; resource: Resource; project: Project }
  | { kind: 'workflow'; key: string; score: number; suite: ScenarioSuite; project: Project }
  | { kind: 'variable'; key: string; score: number; hit: VariableSearchHit }
  | { kind: 'environment'; key: string; score: number; environment: Environment; project: Project }
  | { kind: 'project'; key: string; score: number; project: Project }
  | { kind: 'send'; key: string; score: number; send: RecentSend; project: Project }
  | { kind: 'action'; key: string; score: number; action: GlobalSearchAction }

/** Breaks score ties: the order the categories were listed in before ranking was unified. */
const KIND_ORDER: Record<SearchResult['kind'], number> = {
  endpoint: 0,
  resource: 1,
  workflow: 2,
  variable: 3,
  environment: 4,
  project: 5,
  action: 6,
  send: 7,
}

const KIND_LABEL: Record<SearchResult['kind'], string> = {
  endpoint: 'Endpoint',
  resource: 'Resource',
  workflow: 'Workflow',
  variable: 'Variable',
  environment: 'Environment',
  project: 'Project',
  action: 'Command',
  send: 'Send',
}

/** One palette row: icon, name, an optional preview line, and its type on the right. */
export function SearchResultRow({
  icon,
  label,
  mono = false,
  preview,
  context,
  typeLabel,
  trailing,
  title,
  ariaLabel,
  onClick,
  ariaCurrent,
}: {
  icon: ReactNode
  label: string
  mono?: boolean
  preview?: string
  context?: string
  typeLabel?: string
  /** Extra content at the end of the first line (a status and time, for a send). */
  trailing?: ReactNode
  title?: string
  ariaLabel?: string
  onClick: () => void
  ariaCurrent?: 'true' | 'false'
}) {
  return (
    <button
      type="button"
      className="w-full min-h-7 px-1.5 py-1 flex flex-col gap-0.5 rounded-sm text-left hover:bg-accent/60 focus:outline-none focus-visible:bg-accent focus-visible:text-accent-foreground focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset"
      onClick={onClick}
      aria-current={ariaCurrent}
      aria-label={ariaLabel}
      title={title}
    >
      <span className="w-full flex items-center gap-1.5">
        {icon}
        <span className={`min-w-0 flex-1 truncate text-xs ${mono ? 'font-mono' : ''}`}>{label}</span>
        {typeLabel && <span className="shrink-0 text-[10px] text-muted-foreground">{typeLabel}</span>}
        {trailing}
      </span>
      {(preview || context) && (
        <span className="w-full min-w-0 flex items-center gap-1.5 pl-6 text-[10px] text-muted-foreground">
          {preview && <span className="min-w-0 truncate font-mono">{preview}</span>}
          {context && (
            <span className="min-w-0 truncate" title={context}>
              {context}
            </span>
          )}
        </span>
      )}
    </button>
  )
}

const iconClass = 'shrink-0 text-muted-foreground'

export function ActionIcon({ id, theme }: { id: GlobalSearchActionId; theme: 'dark' | 'light' }) {
  switch (id) {
    case 'new-project':
      return <FolderKanban size={12} className={iconClass} />
    case 'toggle-theme':
      return theme === 'dark' ? <Sun size={12} className={iconClass} /> : <Moon size={12} className={iconClass} />
    case 'toggle-anime-effects':
      return <Sparkles size={12} className={iconClass} />
    case 'toggle-anime-sound':
      return <Volume2 size={12} className={iconClass} />
    case 'open-shortcuts':
      return <Keyboard size={12} className={iconClass} />
    case 'open-postman-words':
      return <BookOpen size={12} className={iconClass} />
    case 'send-request':
      return <Send size={12} className={iconClass} />
    case 'run-workflow':
      return <Play size={12} className={iconClass} />
    case 'switch-environment':
      return <ArrowLeftRight size={12} className={iconClass} />
    case 'switch-login':
      return <KeyRound size={12} className={iconClass} />
    case 'import-postman':
      return <Upload size={12} className={iconClass} />
    case 'import-curl':
      return <Terminal size={12} className={iconClass} />
    case 'export-postman':
      return <Download size={12} className={iconClass} />
    case 'copy-link':
      return <Link size={12} className={iconClass} />
    case 'reopen-closed-tab':
      return <Undo2 size={12} className={iconClass} />
    case 'split-right':
      return <Columns2 size={12} className={iconClass} />
    case 'split-down':
      return <Rows2 size={12} className={iconClass} />
    case 'focus-other-pane':
      return <ArrowRightLeft size={12} className={iconClass} />
    case 'new-request':
      return <SquarePen size={12} className={iconClass} />
    case 'new-endpoint':
      return <FilePlus size={12} className={iconClass} />
    case 'new-folder':
      return <FolderPlus size={12} className={iconClass} />
    case 'project-settings':
      return <Settings size={12} className={iconClass} />
    case 'open-variables':
      return <Variable size={12} className={iconClass} />
    case 'log-out':
      return <LogOut size={12} className={iconClass} />
  }
}

/** Search everywhere's result list (SEARCH-01; first shipped as Phase 6.2 P2-5's
 * cross-project search). Searches every project the user can open — endpoints, Resources,
 * Workflows, environment variables, environments and the projects themselves — plus their own
 * Global variables, kept recent sends and the palette's commands, and ranks all of them in ONE
 * list by how well they match (`fuzzyScore`: exact, then prefix, then substring, then scattered letters), so the
 * best hit is first whatever its type. Each row names its type and, where it costs nothing, a
 * preview (an endpoint's path, a variable's environment). Variable values are never shown here:
 * the Variables panel masks them by role and by key, and the palette doesn't repeat that rule.
 * Fetches every project's lists (not just already-expanded sidebar panels), so a match in a
 * collapsed project still surfaces. No drag, no edit/delete — a jump-to-result list. */
export const GlobalSearchResults = forwardRef<HTMLDivElement, GlobalSearchResultsProps>(function GlobalSearchResults(
  {
    query,
    theme,
    actions = BASE_ACTIONS,
    onSelectEndpoint,
    onSelectResource,
    onSelectWorkflow,
    onSelectEnvironment,
    onSelectVariable,
    onSelectProject,
    onSelectSend,
    onSelectAction,
    onExitToInput,
    onMove,
    onClose,
    onFirstResultChange,
  },
  ref,
) {
  const selectedProjectId = useUIStore((s) => s.selectedProjectId)
  const recentSends = useUIStore((s) => s.recentSends)
  const { data: projects, isLoading: projectsLoading } = useProjectList()
  const projectIds = (projects ?? []).map((p) => p.id)
  const projectsReady = projects !== undefined

  const endpointQueries = useAllProjectsEndpointList(projectIds, projectsReady)
  const resourceQueries = useAllProjectsResourceList(projectIds, projectsReady)
  const workflowQueries = useAllProjectsScenarioSuiteList(projectIds, projectsReady)
  const environmentQueries = useAllProjectsEnvironmentList(projectIds, projectsReady)
  const environmentIds = environmentQueries.flatMap((q) => (q.data ?? []).map((env) => env.id))
  // One request per environment of every project — not worth it for a single letter.
  const searchEnvironmentVariables = query.trim().length >= MIN_ENVIRONMENT_VARIABLE_QUERY
  const environmentVariableQueries = useAllEnvironmentVariableLists(environmentIds, projectsReady && searchEnvironmentVariables)
  const { data: globalVariables, isLoading: globalVariablesLoading } = useGlobalVariableList()

  const isLoading =
    projectsLoading ||
    globalVariablesLoading ||
    endpointQueries.some((q) => q.isLoading) ||
    resourceQueries.some((q) => q.isLoading) ||
    workflowQueries.some((q) => q.isLoading) ||
    environmentQueries.some((q) => q.isLoading) ||
    environmentVariableQueries.some((q) => q.isLoading)

  const results: SearchResult[] = []
  let envIndex = 0
  ;(projects ?? []).forEach((project, i) => {
    for (const endpoint of endpointQueries[i]?.data ?? []) {
      const nameScore = endpoint.name ? fuzzyScore(endpoint.name, query) : null
      const pathScore = fuzzyScore(endpoint.path, query)
      const wordsScore = endpointWordsScore(endpoint, query)
      const score = Math.max(nameScore ?? -1, pathScore ?? -1, wordsScore ?? -1)
      if (score >= 0) results.push({ kind: 'endpoint', key: `endpoint-${endpoint.id}`, score, endpoint, project })
    }
    for (const resource of resourceQueries[i]?.data ?? []) {
      const score = fuzzyWordsScore(resource.name, query)
      if (score !== null) results.push({ kind: 'resource', key: `resource-${resource.id}`, score, resource, project })
    }
    for (const suite of workflowQueries[i]?.data ?? []) {
      const score = fuzzyWordsScore(suite.name, query)
      if (score !== null) results.push({ kind: 'workflow', key: `workflow-${suite.id}`, score, suite, project })
    }
    for (const environment of environmentQueries[i]?.data ?? []) {
      const variables = searchEnvironmentVariables ? (environmentVariableQueries[envIndex]?.data ?? []) : []
      envIndex++
      for (const variable of variables) {
        const score = fuzzyScore(variable.key, query)
        if (score !== null) {
          results.push({
            kind: 'variable',
            key: `variable-${variable.id}`,
            score,
            hit: { scope: 'environment', variable, environment, project },
          })
        }
      }
      const score = fuzzyWordsScore(environment.name, query)
      if (score !== null) results.push({ kind: 'environment', key: `environment-${environment.id}`, score, environment, project })
    }
    const projectScore = fuzzyWordsScore(project.name, query)
    if (projectScore !== null) results.push({ kind: 'project', key: `project-${project.id}`, score: projectScore, project })
    for (const send of recentSends) {
      if (send.projectId !== project.id) continue
      const score = recentSendScore(send, query)
      if (score !== null) results.push({ kind: 'send', key: `send-${send.id}`, score, send, project })
    }
  })
  for (const variable of globalVariables ?? []) {
    const score = fuzzyScore(variable.key, query)
    if (score !== null) results.push({ kind: 'variable', key: `global-variable-${variable.id}`, score, hit: { scope: 'global', variable } })
  }
  for (const action of actions) {
    // The label wins; a hidden keyword only finds the command when the label does not.
    const score = fuzzyWordsScore(action.label, query) ?? bestKeywordScore(action.keywords, query)
    if (score !== null) results.push({ kind: 'action', key: `action-${action.id}`, score, action })
  }

  // Array.prototype.sort is stable, so equal scores keep category, then project, order.
  // The open project's results get a small bonus: enough to win near-ties, never enough to
  // outrank an exact match from another project.
  const rankScore = (r: SearchResult) =>
    r.score < EXACT_SCORE && 'project' in r && r.project.id === selectedProjectId ? r.score + OPEN_PROJECT_BONUS : r.score
  const ranked = results
    .sort((a, b) => rankScore(b) - rankScore(a) || KIND_ORDER[a.kind] - KIND_ORDER[b.kind])
    .slice(0, MAX_RESULTS)

  // Notify the palette of the first result's name for screen reader accessibility.
  const firstResultName = ranked[0] ? getResultName(ranked[0]) : null
  useEffect(() => {
    onFirstResultChange?.(firstResultName)
    return () => onFirstResultChange?.(null)
  }, [firstResultName, onFirstResultChange])

  function getResultName(result: SearchResult): string {
    switch (result.kind) {
      case 'endpoint':
        return result.endpoint.name ?? result.endpoint.path
      case 'resource':
        return result.resource.name
      case 'workflow':
        return result.suite.name
      case 'variable':
        return result.hit.variable.key
      case 'environment':
        return result.environment.name
      case 'project':
        return result.project.name
      case 'send':
        return result.send.name
      case 'action':
        return result.action.label
    }
  }

  if (isLoading && ranked.length === 0) {
    return (
      <div ref={ref} className="px-2 py-1 flex flex-col gap-1">
        <Skeleton className="h-6 w-full" />
        <Skeleton className="h-6 w-4/5" />
      </div>
    )
  }

  if (ranked.length === 0) {
    return (
      <div ref={ref}>
        <p className="px-2 py-1 text-xs text-muted-foreground">No matching results in any project.</p>
      </div>
    )
  }

  function renderResult(result: SearchResult, isFirst: boolean) {
    const typeLabel = KIND_LABEL[result.kind]
    const ariaCurrent = isFirst ? 'true' as const : undefined
    switch (result.kind) {
      case 'endpoint': {
        const { endpoint, project } = result
        return (
          <SearchResultRow
            key={result.key}
            icon={<MethodBadge method={endpoint.method} />}
            label={endpoint.name ?? endpoint.path}
            mono={!endpoint.name}
            preview={endpoint.name ? endpoint.path : undefined}
            context={project.name}
            typeLabel={typeLabel}
            onClick={() => onSelectEndpoint(endpoint, project)}
            ariaCurrent={ariaCurrent}
          />
        )
      }
      case 'resource':
        return (
          <SearchResultRow
            key={result.key}
            icon={<Layers size={12} className={iconClass} />}
            label={result.resource.name}
            context={result.project.name}
            typeLabel={typeLabel}
            onClick={() => onSelectResource(result.resource, result.project)}
            ariaCurrent={ariaCurrent}
          />
        )
      case 'workflow':
        return (
          <SearchResultRow
            key={result.key}
            icon={<Zap size={12} className={iconClass} />}
            label={result.suite.name}
            context={result.project.name}
            typeLabel={typeLabel}
            onClick={() => onSelectWorkflow(result.suite, result.project)}
            ariaCurrent={ariaCurrent}
          />
        )
      case 'variable': {
        const { hit } = result
        return (
          <SearchResultRow
            key={result.key}
            icon={<Variable size={12} className={iconClass} />}
            label={hit.variable.key}
            mono
            context={hit.scope === 'environment' ? `${hit.environment.name} · ${hit.project.name}` : 'Global (only you)'}
            typeLabel={typeLabel}
            onClick={() => onSelectVariable(hit)}
            ariaCurrent={ariaCurrent}
          />
        )
      }
      case 'environment':
        return (
          <SearchResultRow
            key={result.key}
            icon={<Braces size={12} className={iconClass} />}
            label={result.environment.name}
            context={result.project.name}
            typeLabel={typeLabel}
            onClick={() => onSelectEnvironment(result.environment, result.project)}
            ariaCurrent={ariaCurrent}
          />
        )
      case 'project':
        return (
          <SearchResultRow
            key={result.key}
            icon={<Settings size={12} className={iconClass} />}
            label={result.project.name}
            typeLabel={typeLabel}
            onClick={() => onSelectProject(result.project)}
            ariaCurrent={ariaCurrent}
          />
        )
      case 'send': {
        const { send, project } = result
        return (
          <SearchResultRow
            key={result.key}
            icon={<MethodBadge method={send.method} />}
            label={send.name}
            preview={send.url}
            context={project.name}
            typeLabel={typeLabel}
            title={sendTooltip(send)}
            ariaLabel={`Load into Run: ${send.method} ${send.name}`}
            trailing={(
              <>
                <span className={`shrink-0 text-[10px] font-mono ${sendStatusClass(send.status)}`}>{send.status || '—'}</span>
                <span className="shrink-0 text-[10px] text-muted-foreground">{formatRelativeTime(send.sentAt)}</span>
              </>
            )}
            onClick={() => onSelectSend(send)}
            ariaCurrent={ariaCurrent}
          />
        )
      }
      case 'action':
        return (
          <SearchResultRow
            key={result.key}
            icon={<ActionIcon id={result.action.id} theme={theme} />}
            label={result.action.label}
            context={result.action.detail}
            typeLabel={typeLabel}
            onClick={() => onSelectAction(result.action.id)}
            ariaCurrent={ariaCurrent}
          />
        )
    }
  }

  return (
    <div ref={ref} className={`px-1 flex flex-col gap-0.5 ${PRESELECT_FIRST_ROW}`} onKeyDown={(e) => handleResultListKeyDown(e, { onExitToInput, onClose, onMove })}>
      {ranked.map((result, index) => renderResult(result, index === 0))}
    </div>
  )
})
