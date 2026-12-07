import { useState, useEffect, useRef, useCallback, useMemo, useId } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Play, FileCode2, BookOpen, Clock, ShieldCheck, Plus, PanelLeft, Terminal, Upload, Zap } from 'lucide-react'
import { cn } from '@/lib/utils'
import { MethodBadge } from '@/components/MethodBadge'
import { useWindowWidth } from '@/hooks/useWindowWidth'
import { useGoverningEnvironment } from '@/hooks/useGoverningEnvironment'
import { useCanUseResponse } from '@/hooks/useCanUseResponse'
import { usePersonalVariableScopes } from '@/hooks/usePersonalVariableScopes'
import { useImportLegacyGlobalVariables } from '@/hooks/useImportLegacyGlobalVariables'
import { useUnsavedTabCloseGuard } from '@/hooks/useUnsavedTabCloseGuard'
import { useLeavePageGuard } from '@/hooks/useLeavePageGuard'
import { computeShellCollapse } from '@/lib/workspaceShellLayout'
import { Button } from '@/components/ui/button'
import { WorkspaceErrorBoundary } from '@/components/WorkspaceErrorBoundary'
import { TabErrorBoundary } from '@/components/TabErrorBoundary'
import { LazyLoadBoundary } from '@/components/LazyLoadBoundary'
import { useRetryableLazy } from '@/hooks/useRetryableLazy'
import { TopBar } from '@/components/workspace/TopBar'
import { SkipToRequest } from '@/components/workspace/SkipToRequest'
import { TabBar } from '@/components/workspace/TabBar'
import { EndpointSummaryCard } from '@/components/workspace/EndpointSummaryCard'
import { ProjectPanel } from '@/features/projects/components/ProjectPanel'
import { ProjectCreateModal } from '@/features/projects/components/ProjectCreateModal'
import { ResourcePanel } from '@/features/resources/components/ResourcePanel'
import { ScenarioSuitePanel } from '@/features/scenarios/components/ScenarioSuitePanel'
import { RequestPanel } from '@/features/request/components/RequestPanel'
import { ScratchpadPanel } from '@/features/request/components/ScratchpadPanel'
import { ContractView } from '@/features/dtos/components/ContractView'
import { ContractWorkflowUsage } from '@/features/dtos/components/ContractWorkflowUsage'
import { ExampleManager } from '@/features/examples/components/ExampleManager'
import { ExampleTabHeader } from '@/features/examples/components/ExampleTabHeader'
import { useExampleList } from '@/features/examples/queries/useExampleList'
import { RequestJournal } from '@/components/journal/RequestJournal'
import { HistoryTabHeader } from '@/components/journal/HistoryTabHeader'
import { useRequestHistoryList } from '@/features/history/queries/useRequestHistory'
import { historyTabId, buildHistoryDraftSeed } from '@/lib/historyTab'
import { EndpointFormModal } from '@/features/endpoints/components/EndpointFormModal'
import { SaveStatusIndicator } from '@/features/request/components/SaveStatusIndicator'
import { EndpointSourceBadges } from '@/features/endpoints/components/EndpointSourceBadges'
import { useSaveEndpointDraft } from '@/hooks/useSaveEndpointDraft'
import { useUIStore, useActiveTab, type RecentEndpoint, type FavoriteEndpoint } from '@/lib/store'
import { openWorkflowFromLink, useWorkflowLinkQuery } from '@/lib/workflowLink'
import { useEndpointList } from '@/features/endpoints/queries/useEndpointList'
import { useProjectList } from '@/features/projects/queries/useProjectList'
import { useProjectHasIntegration } from '@/features/projects/queries/useProjectIntegrations'
import { useRestoreFromHistory } from '@/hooks/useRestoreFromHistory'
import { RecentSendsList } from '@/components/workspace/RecentSendsList'
import { useInheritedAuth } from '@/hooks/useInheritedAuth'
import type { RequestChangeLine, RequestSnapshot } from '@/lib/requestChanges'
import { useExecutionStore, type TabExecution } from '@/stores/executionStore'
import { toast } from 'sonner'
import { useEnvironmentList, useActivateEnvironment, useEnvironmentVariableList } from '@/features/variables/queries/useEnvironments'
import { useProjectVariableList } from '@/features/variables/queries/useProjectVariables'
import { resolveEffectiveBaseUrl, resolveBaseUrlSource, buildEnvironmentScope, buildVariableMap } from '@/lib/interpolation'
import { authInjectionKeys } from '@/lib/authInjector'
import { canEditProject } from '@/lib/permissions'
import { ApiError } from '@/lib/api'
import type { Project } from '@/types/project'
import type { Endpoint } from '@/types/endpoint'
import type { JournalEntry } from '@/types/execution'
import { handleTablistKeyDown } from '@/lib/tablistKeys'
import { useDoubleShift } from '@/hooks/useDoubleShift'
import { isEditableTarget } from '@/lib/isEditableTarget'
import { isMacPlatform } from '@/lib/platform'
import { playEffect } from '@/lib/sakuga'
import { isFirstVisitOfBrowser } from '@/lib/sakuga/playChrome'
import { VariableOverrideProjectContext } from '@/features/request/components/variableOverrideProject'

// Loaded on first use (UX-perf-no-route-splitting): none of these is on the first screen —
// Project Settings and Workflow tabs open on demand, the Variables panel starts closed.
// Each sits in a LazyLoadBoundary whose Try again re-imports it.
const loadProjectSettingsView = () =>
  import('@/features/projects/components/ProjectSettingsView').then((m) => ({ default: m.ProjectSettingsView }))
const loadScenarioTabView = () =>
  import('@/features/scenarios/components/ScenarioTabView').then((m) => ({ default: m.ScenarioTabView }))
const loadGlobalVariablesPanel = () =>
  import('@/features/variables/components/GlobalVariablesPanel').then((m) => ({ default: m.GlobalVariablesPanel }))

type ViewMode = 'run' | 'contract' | 'examples' | 'history'

const VIEW_TABS: { id: ViewMode; label: string; Icon: React.ElementType }[] = [
  { id: 'run',      label: 'Run',      Icon: Play      },
  { id: 'contract', label: 'Contract', Icon: FileCode2  },
  { id: 'examples', label: 'Examples', Icon: BookOpen   },
  { id: 'history',  label: 'History',  Icon: Clock      },
]

// ── Empty state shown when no project/endpoint is selected ────────────────────

function EmptyState({
  hasProject,
  hasAnyProjects,
  onNewProject,
  canEdit,
  onNewEndpoint,
  onImport,
  onNewWorkflow,
  onOpenScratchpad,
  recentEndpoints,
  favoriteEndpoints,
  projects,
  onOpenRecent,
}: {
  hasProject: boolean
  /** Whether this account has any projects at all — distinguishes a true first-run
   *  user from a returning one who simply hasn't picked a project this session
   *  (e.g. right after logging back in). Both used to render the same "Create your
   *  first project" hero, which falsely called an established, five-project user a
   *  first-timer (2026-08-20 UX audit P1-1). */
  hasAnyProjects: boolean
  onNewProject: () => void
  /** Whether the user may edit the selected project — without it the New endpoint and Import
   *  cards are not shown (they would do nothing); a view-only member gets the quick request and
   *  workflow cards instead, because editing is the only gate (owner preference 9). */
  canEdit: boolean
  onNewEndpoint: () => void
  /** Opens the same Postman / OpenAPI / cURL import dialog as the top bar's Import. */
  onImport: () => void
  /** Opens a blank workflow tab in edit mode — what the sidebar's Blank button does. Workflows
   *  are not gated on edit rights, so a view-only member gets the same card. */
  onNewWorkflow: () => void
  /** Opens the singleton, project-agnostic Scratchpad tab — previously reachable only
   *  as an incidental side effect of Import-from-cURL while no endpoint tab was active,
   *  with no direct, discoverable entry point anywhere in the UI (2026-09-16 friction
   *  audit). Surfaced here as a lower-commitment alternative to "New Endpoint" for
   *  the "I just need to hit this URL" persona (CLAUDE.md §20's core tension) — no
   *  project or saved endpoint required first. */
  onOpenScratchpad: () => void
  /** Recently opened endpoints (any project) — fills the returning-user empty state
   *  with somewhere to go instead of a dead hero (2026-08-20 UX audit §21). */
  recentEndpoints: RecentEndpoint[]
  /** Endpoints explicitly starred by the user (any project) — listed above Recent
   *  since it's a deliberate choice rather than a byproduct of navigation. */
  favoriteEndpoints: FavoriteEndpoint[]
  projects: Project[] | undefined
  onOpenRecent: (recent: RecentEndpoint) => void
}) {
  // empty-appear plays once when the empty state shows up (it only mounts while no tab is open, so opening a
  // tab and closing the last one is a fresh appearance, and a re-render or another tab never replays it).
  const rootRef = useRef<HTMLDivElement>(null)
  const played = useRef(false)
  useEffect(() => {
    if (played.current) return
    played.current = true
    void playEffect(rootRef.current, 'empty-appear')
  }, [])

  if (!hasProject && hasAnyProjects) {
    return (
      <div ref={rootRef} className="relative flex flex-col items-center justify-center gap-3 h-full px-8 overflow-hidden">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_35%,oklch(0.55_0.05_247_/_8%),transparent_55%)] dark:bg-[radial-gradient(circle_at_50%_35%,oklch(0.55_0.05_247_/_12%),transparent_55%)]"
        />
        <div className="relative text-center">
          <p className="text-sm font-medium text-foreground">Select a project</p>
        </div>
        {favoriteEndpoints.length > 0 && (
          <div className="relative flex flex-col gap-1 w-full max-w-sm" role="list" aria-label="Favorite endpoints">
            <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground px-1">
              Favorites
            </span>
            {favoriteEndpoints.map((favorite) => {
              const projectName = projects?.find((p) => p.id === favorite.projectId)?.name
              return (
                <button
                  key={favorite.endpointId}
                  role="listitem"
                  onClick={() => onOpenRecent(favorite)}
                  className="flex items-center gap-2 rounded-sm border border-border/50 bg-background/60 px-2 py-1.5 text-left hover:bg-muted/40 hover:border-border transition-colors"
                >
                  <MethodBadge method={favorite.method} className="w-auto" />
                  <span className="flex-1 min-w-0 truncate text-xs text-foreground">{favorite.name}</span>
                  {projectName && (
                    <span className="shrink-0 text-[10px] text-muted-foreground truncate max-w-24">{projectName}</span>
                  )}
                </button>
              )
            })}
          </div>
        )}
        {recentEndpoints.length > 0 && (
          <div className="relative flex flex-col gap-1 w-full max-w-sm" role="list" aria-label="Recently opened endpoints">
            <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground px-1">
              Recent
            </span>
            {recentEndpoints.map((recent) => {
              const projectName = projects?.find((p) => p.id === recent.projectId)?.name
              return (
                <button
                  key={recent.endpointId}
                  role="listitem"
                  onClick={() => onOpenRecent(recent)}
                  className="flex items-center gap-2 rounded-sm border border-border/50 bg-background/60 px-2 py-1.5 text-left hover:bg-muted/40 hover:border-border transition-colors"
                >
                  <MethodBadge method={recent.method} className="w-auto" />
                  <span className="flex-1 min-w-0 truncate text-xs text-foreground">{recent.name}</span>
                  {projectName && (
                    <span className="shrink-0 text-[10px] text-muted-foreground truncate max-w-24">{projectName}</span>
                  )}
                </button>
              )
            })}
          </div>
        )}
        {/* Scratchpad doesn't require a project — offered here too so picking a
            project is never a precondition for sending one quick request (2026-09-16
            friction audit; matches the other two empty-state branches below). */}
        <Button size="sm" variant="ghost" className="relative h-8 px-3 text-xs" onClick={onOpenScratchpad}>
          <Terminal size={12} className="mr-1.5" />
          Or send a quick request
        </Button>
      </div>
    )
  }

  if (hasProject) {
    return (
      <div ref={rootRef} className="relative flex flex-col items-center justify-center gap-6 h-full px-8 overflow-hidden">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_35%,oklch(0.55_0.05_247_/_8%),transparent_55%)] dark:bg-[radial-gradient(circle_at_50%_35%,oklch(0.55_0.05_247_/_12%),transparent_55%)]"
        />
        <div className="relative text-center">
          <p className="text-sm font-medium text-foreground mb-1">Select an endpoint</p>
          {canEdit && <p className="text-xs text-muted-foreground">Or create one to start defining requests and contracts</p>}
        </div>
        {/* The project's real starting points: an icon and a short title per card, the longer
            sentence in the tooltip. Editors get New endpoint, Import and New workflow; a view-only
            member gets the two things they can use (a quick request, a workflow run) instead of a
            card that would do nothing. */}
        <div role="group" aria-label="Get started" className={`relative grid gap-3 w-full ${canEdit ? 'grid-cols-3 max-w-lg' : 'grid-cols-2 max-w-sm'}`}>
          {canEdit ? (
            <>
              <FeatureCard
                icon={<Plus size={16} className="text-muted-foreground" />}
                title="New endpoint"
                tooltip="Save a request — method + path — that you can send, document and validate."
                onClick={onNewEndpoint}
              />
              <FeatureCard
                icon={<Upload size={16} className="text-muted-foreground" />}
                title="Import"
                tooltip="Bring in a Postman collection, OpenAPI file or cURL command from Import in the top bar."
                onClick={onImport}
              />
              <FeatureCard
                icon={<Zap size={16} className="text-muted-foreground" />}
                title="New workflow"
                tooltip="Chain endpoints into steps that run in order, or race one request from many threads."
                onClick={onNewWorkflow}
              />
            </>
          ) : (
            <>
              <FeatureCard
                icon={<Terminal size={16} className="text-muted-foreground" />}
                title="Send a quick request"
                tooltip="Send one request to any URL without saving anything."
                onClick={onOpenScratchpad}
              />
              <FeatureCard
                icon={<Zap size={16} className="text-muted-foreground" />}
                title="New workflow"
                tooltip="Chain endpoints into steps that run in order, or race one request from many threads."
                onClick={onNewWorkflow}
              />
            </>
          )}
        </div>
        {canEdit && (
          <div className="relative flex items-center gap-3">
            <Button size="sm" variant="ghost" className="h-8 px-3 text-xs" onClick={onOpenScratchpad}>
              <Terminal size={12} className="mr-1.5" />
              Or send a quick request
            </Button>
          </div>
        )}
      </div>
    )
  }

  return (
    <div ref={rootRef} className="relative flex flex-col items-center justify-center gap-6 h-full px-8 overflow-hidden">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_35%,oklch(0.55_0.05_247_/_8%),transparent_55%)] dark:bg-[radial-gradient(circle_at_50%_35%,oklch(0.55_0.05_247_/_12%),transparent_55%)]"
      />
      <div className="relative text-center">
        <p className="text-sm font-medium text-foreground mb-1">Postboy</p>
        <p className="text-xs text-muted-foreground">Create a project to get started</p>
      </div>
      {/* Plain-text cards: with no project yet there is nothing for them to open. Workflows
          is the second pillar, so it is named here rather than Examples (2026-10-11 UX audit). */}
      <div className="relative grid grid-cols-3 gap-3 max-w-lg w-full">
        <FeatureCard
          icon={<FileCode2 size={16} className="text-muted-foreground" />}
          title="Request Schemas"
          body="Describe each request's shape and validate inputs before they hit your API."
        />
        <FeatureCard
          icon={<ShieldCheck size={16} className="text-muted-foreground" />}
          title="Drift Detection"
          body="Validate live responses against your resource contract automatically on every run."
        />
        <FeatureCard
          icon={<Zap size={16} className="text-muted-foreground" />}
          title="Workflows"
          body="Chain endpoints into steps that run in order, or race one request from many threads."
        />
      </div>
      <div className="relative flex items-center gap-3">
        <Button size="sm" className="h-8 px-3 text-xs" onClick={onNewProject}>
          <Plus size={12} className="mr-1.5" />
          Create your first project
        </Button>
        <Button size="sm" variant="ghost" className="h-8 px-3 text-xs" onClick={onOpenScratchpad}>
          <Terminal size={12} className="mr-1.5" />
          Or send a quick request
        </Button>
      </div>
    </div>
  )
}

function FeatureCard({
  icon,
  title,
  body,
  tooltip,
  onClick,
}: {
  icon: React.ReactNode
  title: string
  /** Optional one-line description under the title; empty-state cards leave it out and
   *  put the sentence in `tooltip` instead. */
  body?: string
  /** Hover text holding the full sentence the card no longer shows. */
  tooltip?: string
  /** Makes the card a button that starts this action; without it the card is plain text
   *  and shows no hover, so it never looks clickable when it isn't. */
  onClick?: () => void
}) {
  const titleId = useId()
  const bodyId = useId()
  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        title={tooltip}
        aria-labelledby={titleId}
        aria-describedby={body ? bodyId : undefined}
        className="border border-border rounded p-3 flex flex-col gap-2 bg-muted/10 text-left hover:bg-muted/30 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {icon}
        <span id={titleId} className="text-xs font-medium text-foreground">{title}</span>
        {body && <span id={bodyId} className="text-[11px] text-muted-foreground leading-relaxed">{body}</span>}
      </button>
    )
  }
  return (
    <div title={tooltip} className="border border-border rounded p-3 flex flex-col gap-2 bg-muted/10">
      {icon}
      <p className="text-xs font-medium text-foreground">{title}</p>
      {body && <p className="text-[11px] text-muted-foreground leading-relaxed">{body}</p>}
    </div>
  )
}

// ── WorkspacePage ─────────────────────────────────────────────────────────────

export function WorkspacePage() {
  const [ProjectSettingsView, retryProjectSettingsView] = useRetryableLazy(loadProjectSettingsView)
  const [ScenarioTabView, retryScenarioTabView] = useRetryableLazy(loadScenarioTabView)
  const [GlobalVariablesPanel, retryGlobalVariablesPanel] = useRetryableLazy(loadGlobalVariablesPanel)
  const [searchParams, setSearchParams] = useSearchParams()
  useImportLegacyGlobalVariables()
  const selectedProjectId = useUIStore((s) => s.selectedProjectId)
  const setSelectedProject = useUIStore((s) => s.setSelectedProject)
  const globalVariablesPanelOpen = useUIStore((s) => s.globalVariablesPanelOpen)
  const variablesPanelWidth = useUIStore((s) => s.variablesPanelWidth)
  const setVariablesPanelWidth = useUIStore((s) => s.setVariablesPanelWidth)
  const sidebarWidth = useUIStore((s) => s.sidebarWidth)
  const setSidebarWidth = useUIStore((s) => s.setSidebarWidth)

  // Responsive shell collapse (P0-1): below MIN_CENTER_WIDTH, the sidebar switches
  // from a flex sibling to an overlay/drawer instead of shrinking the center
  // request-bar column below the point where its controls (the Send button)
  // become unreachable. The Variables panel stays a normal flex sibling — see
  // workspaceShellLayout.ts for why an overlay wouldn't help there. See also
  // docs/rules/frontend.md.
  const windowWidth = useWindowWidth()
  const { sidebarOverlay } = computeShellCollapse({
    windowWidth,
    sidebarWidth,
    variablesPanelWidth,
    variablesPanelOpen: globalVariablesPanelOpen,
  })
  const [sidebarDrawerOpen, setSidebarDrawerOpen] = useState(false)
  const activeTab = useActiveTab()
  const workflowQuery = useWorkflowLinkQuery(activeTab)
  const closeTab = useUIStore((s) => s.closeTab)
  // Alt+W shares this guard with TabBar's own × button (2026-08-30 harden pass) — same
  // "don't discard an unsaved endpoint edit" check.
  const { requestClose, dialog: unsavedTabCloseDialog } = useUnsavedTabCloseGuard()
  const openTab = useUIStore((s) => s.openTab)
  const reopenClosedTab = useUIStore((s) => s.reopenClosedTab)
  const requestBaseUrlFocus = useUIStore((s) => s.requestBaseUrlFocus)
  const recordRecentEndpoint = useUIStore((s) => s.recordRecentEndpoint)
  const recentEndpoints = useUIStore((s) => s.recentEndpoints)
  const favoriteEndpoints = useUIStore((s) => s.favoriteEndpoints)
  const reconcileTabsWithProjects = useUIStore((s) => s.reconcileTabsWithProjects)
  const openTabs = useUIStore((s) => s.openTabs)
  const activeTabId = useUIStore((s) => s.activeTabId)
  const toggleGlobalVariablesPanel = useUIStore((s) => s.toggleGlobalVariablesPanel)
  const showGlobalVariablesPanel = useUIStore((s) => s.showGlobalVariablesPanel)
  const setGlobalVariablesPanelTab = useUIStore((s) => s.setGlobalVariablesPanelTab)
  const toggleTheme = useUIStore((s) => s.toggleTheme)
  const triggerSidebarSearch = useUIStore((s) => s.triggerSidebarSearch)
  const triggerCommandPalette = useUIStore((s) => s.triggerCommandPalette)
  const setActiveSubTab = useUIStore((s) => s.setActiveSubTab)
  const setIsCreatingProject = useUIStore((s) => s.setIsCreatingProject)
  const isCreatingProject = useUIStore((s) => s.isCreatingProject)
  const pendingNewFolderProjectId = useUIStore((s) => s.pendingNewFolderProjectId)
  const setActiveTab = useUIStore((s) => s.setActiveTab)
  const openScratchpad = useUIStore((s) => s.openScratchpad)
  const triggerUrlBarFocus = useUIStore((s) => s.triggerUrlBarFocus)
  const triggerScenarioPanel = useUIStore((s) => s.triggerScenarioPanel)
  const setScenarioTabViewMode = useUIStore((s) => s.setScenarioTabViewMode)
  const triggerImportEntrypoint = useUIStore((s) => s.triggerImportEntrypoint)
  const triggerRunActiveScenarioSuite = useUIStore((s) => s.triggerRunActiveScenarioSuite)
  const formatDraftBody = useUIStore((s) => s.formatDraftBody)
  const activeEnvironmentId = useUIStore((s) => s.activeEnvironmentId)
  const setActiveEnvironment = useUIStore((s) => s.setActiveEnvironment)
  const openResourceFieldManager = useUIStore((s) => s.openResourceFieldManager)
  const activeProjectSettingsSubTab = useUIStore((s) => s.activeProjectSettingsSubTab)
  const setProjectSettingsSubTab = useUIStore((s) => s.setProjectSettingsSubTab)
  const dragStartRef = useRef<{ startX: number; startWidth: number } | null>(null)
  const sidebarDrawerRef = useRef<HTMLElement>(null)
  const mainRef = useRef<HTMLElement>(null)

  // Closing the drawer drops a pending New project request too: the panel that would clear it
  // is unmounted while the drawer is closed, so a leftover flag would make the next request a
  // no-op (the open effect below only reacts to the flag changing).
  const closeSidebarDrawer = useCallback(() => {
    setSidebarDrawerOpen(false)
    if (isCreatingProject) setIsCreatingProject(false)
  }, [isCreatingProject, setIsCreatingProject])

  // Escape closes the sidebar drawer when it's open (P0-1), matching the Dialog
  // primitive's own Escape-to-close convention elsewhere in the app.
  useEffect(() => {
    if (!sidebarDrawerOpen) return
    function onKeyDown(e: KeyboardEvent) {
      // A handler that already used the Escape (clearing the endpoint selection, cancelling
      // an inline name input) owns it; only an unhandled Escape closes the drawer.
      if (e.key === 'Escape' && !e.defaultPrevented) closeSidebarDrawer()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [sidebarDrawerOpen, closeSidebarDrawer])

  // UX-palette-narrow-window-drawer — on a narrow window the sidebar is a closed drawer, so
  // New folder / New project would open an input nobody can see; slide the drawer open first.
  useEffect(() => {
    if (!sidebarOverlay) return
    if (pendingNewFolderProjectId === null && !isCreatingProject) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- opening the drawer in response to a cross-panel store request (the palette, the sidebar buttons, Alt+Shift+N), not a render-derived value
    setSidebarDrawerOpen(true)
  }, [sidebarOverlay, pendingNewFolderProjectId, isCreatingProject])

  // Endpoint drafts survive a reload; only unsaved Workflow tabs warn before leaving (UX-no-leave-prompt-for-endpoint-drafts).
  useLeavePageGuard()

  // Move focus into the drawer on open so keyboard/screen-reader users get the same
  // "focus moved somewhere" signal a Dialog gives (found via /impeccable audit — the
  // drawer opened with focus left on <body>, no indication anything happened).
  useEffect(() => {
    if (sidebarDrawerOpen && !sidebarDrawerRef.current?.contains(document.activeElement)) sidebarDrawerRef.current?.focus()
  }, [sidebarDrawerOpen])

  const handlePanelDragStart = useCallback((e: React.MouseEvent) => {
    e.preventDefault()
    dragStartRef.current = { startX: e.clientX, startWidth: variablesPanelWidth }

    function onMouseMove(ev: MouseEvent) {
      if (!dragStartRef.current) return
      const delta = dragStartRef.current.startX - ev.clientX
      const next = Math.max(200, Math.min(window.innerWidth / 2, dragStartRef.current.startWidth + delta))
      setVariablesPanelWidth(Math.round(next))
    }

    function onMouseUp() {
      dragStartRef.current = null
      document.removeEventListener('mousemove', onMouseMove)
      document.removeEventListener('mouseup', onMouseUp)
    }

    document.addEventListener('mousemove', onMouseMove)
    document.addEventListener('mouseup', onMouseUp)
  }, [variablesPanelWidth, setVariablesPanelWidth])

  const sidebarDragStartRef = useRef<{ startX: number; startWidth: number } | null>(null)

  const handleSidebarDragStart = useCallback((e: React.MouseEvent) => {
    e.preventDefault()
    sidebarDragStartRef.current = { startX: e.clientX, startWidth: sidebarWidth }

    function onMouseMove(ev: MouseEvent) {
      if (!sidebarDragStartRef.current) return
      const delta = ev.clientX - sidebarDragStartRef.current.startX
      const next = Math.max(180, Math.min(window.innerWidth / 2, sidebarDragStartRef.current.startWidth + delta))
      setSidebarWidth(Math.round(next))
    }

    function onMouseUp() {
      sidebarDragStartRef.current = null
      document.removeEventListener('mousemove', onMouseMove)
      document.removeEventListener('mouseup', onMouseUp)
    }

    document.addEventListener('mousemove', onMouseMove)
    document.addEventListener('mouseup', onMouseUp)
  }, [sidebarWidth, setSidebarWidth])

  // Fetch the full endpoint object for the active tab (data is cached from TabBar/sidebar)
  // Example and History tabs run against their endpoint too (same base URL, auth and variables).
  // A History tab is an editable scratch copy: Send replays it as recorded, and its edits are never saved.
  const isRequestTab = activeTab?.type === 'endpoint' || activeTab?.type === 'example' || activeTab?.type === 'history'
  const { data: endpoints } = useEndpointList(isRequestTab ? (activeTab?.projectId ?? '') : '')
  const activeEndpoint = isRequestTab
    ? endpoints?.find((e) => e.id === activeTab?.endpointId)
    : undefined
  const activeProjectSynced = useProjectHasIntegration(activeEndpoint?.source ? activeEndpoint.project_id : '')
  const { data: activeEndpointExamples } = useExampleList(activeTab?.type === 'example' ? activeTab.endpointId : null)
  // A History tab shows the recording it was opened with (`recordedEntries`: a Send from the tab can prune
  // that row from the endpoint's History, and the tab must not lose it); a tab that has none reads its
  // row from the endpoint's History list (server state).
  const activeHistory = useRequestHistoryList(activeTab?.type === 'history' ? activeTab.endpointId : null)
  const activeRecordedEntry = useExecutionStore((s) => (activeTab?.type === 'history' ? s.recordedEntries[activeTab.id] : undefined))
  const activeHistoryEntry = activeRecordedEntry ?? activeHistory.data?.find((e) => e.id === activeTab?.historyEntryId)

  // Save status + the manual Save action live at this level (not just inside RequestPanel)
  // so the Run/Contract/Examples/History tab row below can show them directly — folding
  // what used to be RequestPanel's own separate "endpoint context row" into the view-mode
  // tab row, removing one full stacked band from the Run view (2026-09-14 layout pass).
  // `saveStatus` is global Zustand state (not RequestPanel-local), and `useSaveEndpointDraft`
  // is cheap/idempotent to call a second time here — the same "duplicate hook, shared cache"
  // pattern EndpointSummaryCard already uses for its own DTO/resource queries.
  const activeTabSaveStatus = useUIStore((s) => (activeTab ? s.saveStatus[activeTab.id] : undefined))
  const { save: saveActiveEndpointDraft } = useSaveEndpointDraft(
    activeTab?.id ?? '',
    activeTab?.type === 'endpoint' ? (activeTab.projectId ?? '') : '',
    // Never an Example tab's endpoint — its draft is a scratch copy, not the endpoint's.
    activeTab?.type === 'endpoint' ? activeEndpoint : undefined,
  )

  // Resolve base URL for the active endpoint's project.
  //
  // `resolvedBaseUrl` stays the RAW `project.base_url` template — RequestPanel forwards
  // it into useExecuteRequest's `projectBaseUrl` option, which does its own resolution
  // at send time with live scopes; passing an already-resolved string there would
  // double-resolve it (an env `baseUrl` override would look like it's winning a second
  // time against a value that no longer contains the `{{baseUrl}}` placeholder to check).
  // `displayBaseUrl`/`displayBaseUrlSource` are the resolved value + which field is
  // driving it, for the URL bar chip to *display* — same resolution useExecuteRequest.ts
  // applies when it actually sends the request, so the chip never diverges from Send.
  const { data: projects, isPending: projectsPending } = useProjectList()
  const activeProject = projects?.find((p) => p.id === activeTab?.projectId)
  const resolvedBaseUrl = activeProject?.base_url ?? ''
  // `|| null`, not `?? null` — a scratchpad tab's `projectId` is `''` (not `null`/
  // `undefined`), which `??` doesn't catch. `useProjectVariableList`/`useEnvironmentList`
  // (via `useGoverningEnvironment`) gate their query on `projectId != null`, so `''` slipped
  // through as a truthy-looking string and fired `/api/projects//variables` and
  // `/api/projects//environments` (double-slash, 404) every time a Scratchpad tab was
  // active — previously unnoticed because Scratchpad had no direct, discoverable entry
  // point (2026-09-16 friction audit; found immediately after adding one).
  const { data: displayBaseUrlProjectVars = [] } = useProjectVariableList(activeTab?.projectId || null)
  // Resolved against the active tab's own project, not the raw global
  // `activeEnvironmentId` (used below for the top-bar cycling shortcut, which is
  // legitimately about the raw global value) — otherwise the chip could resolve a
  // foreign project's environment variable while Send resolves the tab's own (F-V3).
  const { environmentId: displayGoverningEnvironmentId } = useGoverningEnvironment(activeTab?.projectId || null)
  const { data: displayBaseUrlEnvVars = [] } = useEnvironmentVariableList(displayGoverningEnvironmentId)
  const { globalScope: displayGlobalScope, overrideScope: displayOverrideScope } =
    usePersonalVariableScopes(activeTab?.projectId || null)
  const sessionOverrides = useUIStore((s) => s.sessionOverrides)
  // `envScope`/`projectScope` still feed general `{{var}}` interpolation inside the
  // Base URL template (e.g. a genuinely different, non-`baseUrl`-named variable) — kept
  // in the flat list below so the chip's preview never diverges from what Send actually
  // resolves. Neither can ever supply the special `baseUrl` key itself anymore: both
  // `useEnvironmentVariableList`/`useProjectVariableList` filter it out at the source
  // (see `isReservedBaseUrlKey`), which is why `NamedVariableScopes`/`resolveBaseUrlSource`
  // (attribution only, not general interpolation) no longer names either scope at all.
  const baseUrlScopes = useMemo(
    () => ({ session: sessionOverrides, global: displayGlobalScope }),
    [sessionOverrides, displayGlobalScope],
  )
  const baseUrlScopeList = useMemo(() => {
    const envScope = buildEnvironmentScope(displayBaseUrlEnvVars, displayBaseUrlProjectVars)
    const projectScope = buildVariableMap(displayBaseUrlProjectVars.map((v) => ({ key: v.key, value: v.value ?? '' })))
    return [baseUrlScopes.session, displayOverrideScope, envScope, projectScope, baseUrlScopes.global]
  }, [baseUrlScopes, displayOverrideScope, displayBaseUrlEnvVars, displayBaseUrlProjectVars])
  const displayBaseUrl = resolveEffectiveBaseUrl(resolvedBaseUrl, baseUrlScopeList)
  const displayBaseUrlSource = resolveBaseUrlSource(resolvedBaseUrl, baseUrlScopes)
  const canEditActiveProject = canEditProject(activeProject)
  const requestExtract = useUIStore((s) => s.requestExtract)
  const canUseResponse = useCanUseResponse(activeTab ?? undefined, activeEndpoint, canEditActiveProject)
  const selectedProject = projects?.find((p) => p.id === selectedProjectId)
  const canEditSelectedProject = canEditProject(selectedProject)

  // Ctrl/Cmd+Shift+E cycles through these — scoped to the project whose endpoint is active.
  const { data: environments = [] } = useEnvironmentList(selectedProjectId)
  const activateEnvironment = useActivateEnvironment(selectedProjectId ?? '')

  // First-run clarity: with exactly one project in the workspace, open it automatically
  // instead of leaving the user on a "select a project" empty state every session. The
  // official Postboy API project, which every account belongs to, doesn't count, so an
  // invited member still lands in the project they were invited to.
  useEffect(() => {
    if (selectedProjectId !== null || !projects) return
    const own = projects.filter((p) => !p.is_official)
    const only = own.length === 1 ? own[0] : projects.length === 1 ? projects[0] : null
    if (only) {
      setSelectedProject(only.id)
      // The welcome plays once per browser, on the first time this auto-open happens.
      const main = mainRef.current
      if (main && isFirstVisitOfBrowser()) void playEffect(main, 'first-welcome')
    }
  }, [selectedProjectId, projects, setSelectedProject])

  // Deep link: ?p=<projectId>&e=<endpointId> (endpoint tab) or ?p=<projectId>&s=<subTab>
  // (project tab, from the continuous mirror below) opens that tab directly, then strips
  // the params — a write-only, one-directional affordance (2026-08-20/22 UX audit
  // follow-ups, deep-linkable-endpoint-URLs opportunity). Deliberately opens a live tab via
  // the same openTab() every other entry point uses, rather than restoring a session
  // snapshot — there is nothing here that can go stale the way a full state-restore link
  // could. A bad/stale link (deleted endpoint/project) is handled by the existing "prune
  // stale persisted tabs" effect below, which auto-closes any tab that doesn't resolve — no
  // extra validation needed.
  useEffect(() => {
    const projectId = searchParams.get('p')
    if (!projectId) return
    // ?p=&w= (optionally &run=) opens a saved Workflow tab instead — then the mirror
    // effect below re-writes the address bar with ?p=&w=.
    if (openWorkflowFromLink(searchParams)) {
      setSearchParams({}, { replace: true })
      return
    }
    const endpointId = searchParams.get('e')
    if (endpointId) {
      setSelectedProject(projectId)
      openTab({ type: 'endpoint', id: endpointId, endpointId, projectId })
    } else {
      const subTab = searchParams.get('s')
      setSelectedProject(projectId)
      openTab({ type: 'project', id: projectId, endpointId: '', projectId })
      if (subTab) setProjectSettingsSubTab(projectId, subTab as never)
    }
    setSearchParams({}, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- deliberately runs once for whatever params the page loaded with; re-running on every searchParams change would re-fire right after the strip above clears them
  }, [])

  // Live URL mirror (deep-linkable-endpoint-URLs, continuous-sync slice): as the active
  // tab changes, keep ?p=/?e=/?s= in sync via history.replaceState (react-router's
  // `replace` option) so the address bar is always a valid, copyable link for whatever
  // endpoint or project tab is open — without the explicit "Copy Link" context-menu action.
  // Deliberately `replace`, never `push` — this is a passive mirror, not tab-switch browser
  // history (no popstate wiring, no back/forward-through-tabs support; that's the larger,
  // still-deferred half of this opportunity). Project tabs mirror their active sub-tab too
  // (2026-08-22 UX audit follow-up — previously only endpoint tabs got a URL at all, so
  // reloading or sharing a link while e.g. Contract Health was open silently lost that
  // context). Scratchpad tabs still clear the params — no addressable identity yet. A saved
  // Workflow tab mirrors ?p=&w= (plus &run= for an expanded History run) by this effect below.
  useEffect(() => {
    if (activeTab?.type === 'endpoint') {
      setSearchParams({ p: activeTab.projectId, e: activeTab.endpointId }, { replace: true })
    } else if (workflowQuery) {
      // A saved Workflow tab is linkable: ?p=&w=, plus &run= for an expanded History run.
      setSearchParams(new URLSearchParams(workflowQuery), { replace: true })
    } else if (activeTab?.type === 'project') {
      const subTab = activeProjectSettingsSubTab[activeTab.projectId] ?? 'overview'
      setSearchParams({ p: activeTab.projectId, s: subTab }, { replace: true })
    } else {
      setSearchParams({}, { replace: true })
    }
  }, [activeTab?.type, activeTab?.projectId, activeTab?.endpointId, activeProjectSettingsSubTab, workflowQuery, setSearchParams])

  // Drop persisted tabs referencing projects the current user doesn't own — e.g. a stale
  // tab restored from localStorage after a different account signs in on the same browser.
  useEffect(() => {
    if (projects) {
      reconcileTabsWithProjects(projects.map((p) => p.id))
    }
  }, [projects, reconcileTabsWithProjects])

  const handleOpenBaseUrlSettings = useCallback(() => {
    if (!activeTab) return
    requestBaseUrlFocus(activeTab.projectId)
    openTab({ type: 'project', id: activeTab.projectId, endpointId: '', projectId: activeTab.projectId, label: activeProject?.name })
  }, [activeTab, activeProject?.name, openTab, requestBaseUrlFocus])

  // Base URL chip CTA when a variable is the authoritative source (P0-1) — Project
  // Settings would have zero effect on the resolved value in that state, so route to
  // where it's actually set instead. The Variables panel's "Project" tab already merges
  // flat project variables with every environment's own (`GlobalVariablesPanel.tsx`'s
  // `ProjectTab`), so a session/environment/project-variable win all belong there; only a
  // `global`-scope win needs the separate "Global" tab (audit F-B2 — the CTA used to
  // always open "Project" regardless of which scope actually won).
  const handleOpenBaseUrlVariable = useCallback(() => {
    showGlobalVariablesPanel()
    setGlobalVariablesPanelTab(displayBaseUrlSource === 'global' ? 'global' : 'project')
  }, [showGlobalVariablesPanel, setGlobalVariablesPanelTab, displayBaseUrlSource])

  // What `inherit` sends for the active endpoint: the viewer's active login in its area (ADR 039),
  // resolved the way `useExecuteRequest` resolves it.
  const activeInheritedAuth = useInheritedAuth(activeTab?.projectId, activeEndpoint?.id)
  // Same helper and inputs `useExecuteRequest` masks shared requests with.
  const activeEndpointCredentialKeys = useMemo(
    () => authInjectionKeys(
      activeEndpoint?.auth_type,
      activeEndpoint?.auth_config,
      activeInheritedAuth.authType,
      activeInheritedAuth.authConfig,
    ),
    [activeEndpoint?.auth_type, activeEndpoint?.auth_config, activeInheritedAuth.authType, activeInheritedAuth.authConfig],
  )
  const restoreFromHistory = useRestoreFromHistory({
    tab: activeTab?.type === 'endpoint' ? activeTab : undefined,
    endpoint: activeEndpoint,
    projectDefaultAuthType: activeInheritedAuth.authType,
    projectDefaultAuthConfig: activeInheritedAuth.authConfig,
  })

  const [viewMode, setViewMode] = useState<ViewMode>('run')
  // The response shown full screen (UX-response-fullscreen): the sidebar, tab bar, tab headers and Variables panel
  // step aside, and the panel (RequestPanel, or ScratchpadPanel for the Scratchpad) keeps the request bar, the
  // response and the editors' side menu. Only the views that have one of those two panels qualify, so a stale
  // flag can never hide the chrome around a view with no way out.
  const setResponseFullScreen = useUIStore((s) => s.setResponseFullScreen)
  const fullScreenFlag = useUIStore((s) => (activeTab ? s.responseFullScreen[activeTab.id] ?? false : false))
  const supportsFullScreen = !!activeTab
    && ((activeTab.type === 'endpoint' && viewMode === 'run') || activeTab.type === 'scratchpad' || activeTab.type === 'example' || (activeTab.type === 'history' && !!activeHistoryEntry))
  const fullScreen = fullScreenFlag && supportsFullScreen
  // Every way into the Variables panel (its top bar toggle, the "set in Variables" and "define this variable" links,
  // "New environment…") leaves full screen in the store, since the panel is not shown there.
  /** The sidebar is hidden in full screen, so a shortcut that acts on it (search, Workflows, new project) leaves first. */
  const leaveFullScreenForChrome = useCallback(() => {
    if (fullScreen && activeTab) setResponseFullScreen(activeTab.id, false)
  }, [fullScreen, activeTab, setResponseFullScreen])
  /** At most one load mark; shown only while it belongs to the active tab and the tab's execution state is
   *  still the very object that was current at load time: every Send, error, Stop or clear writes a new one,
   *  so any of them clears the marks. `before` is the tab as it was before the load (the editors mark changes
   *  against it); `kept` the hidden values the load kept instead of restoring. */
  const [historyLoad, setHistoryLoad] = useState<{
    tabId: string
    before: RequestSnapshot
    kept: RequestChangeLine[]
    pathWarnings: string[]
    executionAtLoad: TabExecution | undefined
  } | null>(null)
  const activeTabExecution = useExecutionStore((s) => s.tabs[activeTab?.id ?? ''])

  /** History's "Load into Run" (the History view's row action and a "My recent sends" row share it). */
  function loadEntryIntoRun(entry: JournalEntry) {
    if (!activeTab) return
    const result = restoreFromHistory(entry)
    if (!result) {
      // The endpoint is still loading its journal — can't rebase onto it yet.
      toast.warning('Endpoint still loading. Try again.')
      return
    }
    // Read here (in the click handler, not render) so a later Send can clear the marks.
    const execution = useExecutionStore.getState().tabs[activeTab.id]
    const pathWarnings: string[] = []
    if (!result.pathMatched) {
      pathWarnings.push('This request was sent to a different path than the endpoint has now; it was loaded with the current path.')
    }
    if (result.pathVariablesChanged) {
      pathWarnings.push("A variable in this endpoint's path has a different value now than when this was sent, so Send will go to the new address.")
    }
    const kept = result.lines.filter((line) => line.kind === 'kept')
    const changed = result.lines.length - kept.length
    if (changed === 0 && pathWarnings.length === 0) {
      // A load that changes nothing still says so (and why), never a silent return to the same screen.
      setHistoryLoad(null)
      toast.info(kept.length > 0 ? 'Loaded. Hidden values were kept.' : 'Loaded. Nothing changed.')
    } else {
      setHistoryLoad({ tabId: activeTab.id, before: result.before, kept, pathWarnings, executionAtLoad: execution })
    }
    setViewMode('run')
  }

  // A "My recent sends" row opened its endpoint's tab and left the send to load here: once that tab is active
  // and its endpoint is loaded, find the entry in the endpoint's server history (it keeps 50 per endpoint, so
  // it may be gone) and load it. Every outcome clears the request, so a click never does nothing.
  const pendingSendLoad = useUIStore((s) => s.pendingSendLoad)
  const setPendingSendLoad = useUIStore((s) => s.setPendingSendLoad)
  const pendingLoadHistory = useRequestHistoryList(pendingSendLoad?.endpointId)
  const loadAgain = (pending: NonNullable<typeof pendingSendLoad>) => setPendingSendLoad(pending)
  const pendingLoadTabActive = activeTab?.type === 'endpoint' && activeTab.endpointId === pendingSendLoad?.endpointId
  useEffect(() => {
    if (!pendingSendLoad) return
    if (!pendingLoadTabActive) {
      setPendingSendLoad(null)
      // Only a tab that closed itself means the endpoint is gone; a user who moved to another tab just
      // cancels the load.
      const tabStillOpen = openTabs.some((t) => t.type === 'endpoint' && t.endpointId === pendingSendLoad.endpointId)
      if (!tabStillOpen) toast.warning('That endpoint no longer exists.')
      return
    }
    if (!activeEndpoint || !pendingLoadHistory.isSuccess || pendingLoadHistory.isFetching) {
      if (pendingLoadHistory.isError) {
        setPendingSendLoad(null)
        toast.warning('History unavailable', { action: { label: 'Retry', onClick: () => loadAgain(pendingSendLoad) } })
      }
      return
    }
    setPendingSendLoad(null)
    const entry = pendingLoadHistory.data.find((e) => e.id === pendingSendLoad.entryId)
    if (!entry) {
      toast.warning('That send is no longer in History.')
      return
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- hands a click's pending request to the freshly loaded tab; there is no event handler to run it in
    loadEntryIntoRun(entry)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- loadEntryIntoRun is re-created each render; the effect runs on the inputs below
  }, [pendingSendLoad, pendingLoadTabActive, openTabs, activeEndpoint, pendingLoadHistory.isSuccess, pendingLoadHistory.isFetching, pendingLoadHistory.isError, pendingLoadHistory.data])
  const [isProjectModalOpen, setIsProjectModalOpen] = useState(false)
  const [isEndpointModalOpen, setIsEndpointModalOpen] = useState(false)
  // Search everywhere's "New endpoint": only presses made while mounted count.
  const newEndpointTrigger = useUIStore((s) => s.newEndpointTrigger)
  const handledNewEndpointTriggerRef = useRef(newEndpointTrigger)
  useEffect(() => {
    if (newEndpointTrigger === handledNewEndpointTriggerRef.current) return
    handledNewEndpointTriggerRef.current = newEndpointTrigger
    // eslint-disable-next-line react-hooks/set-state-in-effect -- synchronizing to a cross-panel store trigger (the palette's New endpoint), not a render-driven derivation
    if (canEditSelectedProject) setIsEndpointModalOpen(true)
  }, [newEndpointTrigger, canEditSelectedProject])

  function handleEndpointCreated(endpoint: Endpoint) {
    setIsEndpointModalOpen(false)
    openTab({ type: 'endpoint', id: endpoint.id, endpointId: endpoint.id, projectId: endpoint.project_id })
    recordRecentEndpoint({
      endpointId: endpoint.id,
      projectId: endpoint.project_id,
      method: endpoint.method,
      name: endpoint.name ?? endpoint.path,
      path: endpoint.path,
    })
  }

  function handleNewWorkflow() {
    if (!selectedProjectId) return
    const tabId = crypto.randomUUID()
    openTab({ type: 'scenario', id: tabId, endpointId: '', projectId: selectedProjectId })
    setScenarioTabViewMode(tabId, 'edit')
  }

  function handleOpenRecent(recent: RecentEndpoint) {
    setSelectedProject(recent.projectId)
    openTab({ type: 'endpoint', id: recent.endpointId, endpointId: recent.endpointId, projectId: recent.projectId })
    recordRecentEndpoint(recent)
  }

  // Reset view to Run whenever the active tab changes
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setViewMode('run')
  }, [activeTab?.id])

  // Search everywhere's "Send request" — only the Run view mounts the request panel that
  // answers it, so switch there; the panel then sends the pending command once it mounts.
  const sendActiveRequestTrigger = useUIStore((s) => s.sendActiveRequestTrigger)
  useEffect(() => {
    if (sendActiveRequestTrigger === 0) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- synchronizing to an external command trigger, not a render-driven derivation
    setViewMode('run')
  }, [sendActiveRequestTrigger])

  // Prune stale persisted tabs whose endpoint no longer exists — and Example tabs whose
  // example has since been deleted.
  useEffect(() => {
    if (isRequestTab && activeTab && endpoints !== undefined && activeEndpoint === undefined) {
      closeTab(activeTab.id, { remember: false })
    } else if (
      activeTab?.type === 'example' &&
      activeEndpointExamples !== undefined &&
      !activeEndpointExamples.some((e) => e.id === activeTab.exampleId)
    ) {
      closeTab(activeTab.id, { remember: false })
    }
  }, [activeTab, isRequestTab, endpoints, activeEndpoint, activeEndpointExamples, closeTab])

  // Close active tab (the last one too, same as its × button), toggle theme and new project use
  // Alt chords — the one binding for each, identical on the web and in the desktop app.
  // Browsers keep Ctrl/Cmd+W, Ctrl+Shift+T and Ctrl+Shift+N for themselves (close tab, reopen
  // tab, new incognito window) and never deliver them to a page, so no shortcut uses them.
  // Matched by `code` because Option+letter types a different character on macOS.
  // (Alt+Shift+T/B/A/I are taken by Chrome.) The desktop app swallows Ctrl/Cmd+W in main.js
  // only so it cannot close the window by accident.
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.altKey && !e.ctrlKey && !e.metaKey && !e.getModifierState('AltGraph')) {
        // On a Mac, Option+Shift+digit or bracket types a character people use (€ ’ ”): in a text field those
        // chords are left to type. The letter chords (W, D, N, E, F) keep firing there, as W, D and N always did.
        // (Alt+Shift+L lives in LoginSwitcher, not in this handler.)
        if (
          e.shiftKey &&
          isMacPlatform() &&
          isEditableTarget(e.target) &&
          (/^Digit[1-4]$/.test(e.code) || e.code === 'BracketLeft' || e.code === 'BracketRight')
        ) return
        if (!e.shiftKey && e.code === 'KeyW') {
          e.preventDefault()
          if (activeTabId) requestClose(activeTabId)
        } else if (e.shiftKey && e.code === 'KeyW') {
          // Reopen closed tab: Chrome keeps Alt+Shift+T for itself, so the chord sits next to Alt+W.
          e.preventDefault()
          reopenClosedTab()
        } else if (e.shiftKey && e.code === 'KeyD') {
          e.preventDefault()
          toggleTheme()
        } else if (e.shiftKey && e.code === 'KeyN') {
          e.preventDefault()
          leaveFullScreenForChrome()
          setIsCreatingProject(true)
        } else if (e.shiftKey && e.code === 'KeyE') {
          // New endpoint: only where the member can add one (the palette command is gated the same way).
          e.preventDefault()
          if (projectsPending && selectedProjectId) return // the project list is still loading
          if (!selectedProject) toast.info('Open a project first') // none open, a stale id or a failed list
          else if (!canEditSelectedProject) toast.info("View only: can't add endpoints here")
          else {
            leaveFullScreenForChrome()
            setIsEndpointModalOpen(true)
          }
        } else if (e.shiftKey && e.code === 'KeyF') {
          // Full-screen response (Alt+Shift+F), only on the views that have one.
          e.preventDefault()
          if (activeTab && supportsFullScreen) setResponseFullScreen(activeTab.id, !fullScreen)
        } else if (e.shiftKey && /^Digit[1-4]$/.test(e.code)) {
          // Switch view (Alt+Shift+1–4: Run, Contract, Examples, History), only where the view row is shown, an
          // endpoint tab. Alt+1–4 alone are the browser's tab switch. Matched by `code`, since Shift changes `key`.
          e.preventDefault()
          if (activeTab?.type === 'endpoint') setViewMode(VIEW_TABS[Number(e.code.slice(5)) - 1].id)
        } else if (e.shiftKey && (e.code === 'BracketLeft' || e.code === 'BracketRight')) {
          // Previous / next open tab (Alt+Shift+[ and ]): browsers keep Ctrl+Tab and Alt+arrows for themselves.
          e.preventDefault()
          const currentIndex = openTabs.findIndex((t) => t.id === activeTabId)
          if (openTabs.length > 0) {
            const step = e.code === 'BracketRight' ? 1 : -1
            const nextTab = openTabs[(Math.max(currentIndex, 0) + step + openTabs.length) % openTabs.length]
            setActiveTab(nextTab.id)
          }
        }
        return
      }

      if (!(e.metaKey || e.ctrlKey)) return

      // Ctrl+K — focus sidebar endpoint search
      if (!e.shiftKey && e.key === 'k') {
        e.preventDefault()
        leaveFullScreenForChrome()
        triggerSidebarSearch()
        return
      }

      // Ctrl+Shift+K — open Search everywhere (also Shift twice, below)
      if (e.shiftKey && e.key === 'K') {
        e.preventDefault()
        triggerCommandPalette()
        return
      }

      // Ctrl+Shift+V — toggle Variables panel. In a text field it is the browser's "paste as
      // plain text", so it is left alone there (the braces icon opens the panel from a field).
      if (e.shiftKey && e.key === 'V') {
        if (isEditableTarget(e.target)) return
        e.preventDefault()
        toggleGlobalVariablesPanel()
        return
      }

      // Ctrl+Shift+S — scroll the sidebar to the Workflows section
      if (e.shiftKey && e.key === 'S') {
        e.preventDefault()
        leaveFullScreenForChrome()
        triggerScenarioPanel()
        return
      }

      // Ctrl+Shift+R — open + run the active workflow
      if (e.shiftKey && e.key === 'R') {
        e.preventDefault()
        triggerRunActiveScenarioSuite()
        return
      }

      // Ctrl/Cmd+L — focus the URL bar
      if (!e.shiftKey && e.key === 'l') {
        e.preventDefault()
        triggerUrlBarFocus()
        return
      }

      // Ctrl/Cmd+O — open Import (Postman / OpenAPI), as in Postman
      if (!e.shiftKey && !e.altKey && e.key === 'o') {
        e.preventDefault()
        triggerImportEntrypoint()
        return
      }

      // Ctrl+Shift+F — format (pretty-print) the active tab's JSON request body
      if (e.shiftKey && e.key === 'F') {
        e.preventDefault()
        if (activeTabId) formatDraftBody(activeTabId)
        return
      }

      // Ctrl+Shift+E — cycle to the next environment for the active project
      if (e.shiftKey && e.key === 'E') {
        e.preventDefault()
        if (environments.length === 0) return
        const currentIndex = environments.findIndex((env) => env.id === activeEnvironmentId)
        const next = environments[(currentIndex + 1) % environments.length]
        const previous = activeEnvironmentId
        setActiveEnvironment(next.id)
        // Only a server rejection undoes the local pick — a request cut off by a reload or
        // navigation (or never sent) leaves this browser's selection standing.
        activateEnvironment.mutate(next.id, {
          onError: (error) => { if (error instanceof ApiError) setActiveEnvironment(previous) },
        })
        return
      }

      // Ctrl/Cmd+1-9 — switch to the Nth open tab
      if (!e.shiftKey && e.key >= '1' && e.key <= '9') {
        const tab = openTabs[Number(e.key) - 1]
        if (tab) {
          e.preventDefault()
          setActiveTab(tab.id)
        }
        return
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [
    reopenClosedTab,
    activeTabId,
    openTabs,
    canEditSelectedProject,
    selectedProjectId,
    selectedProject,
    projectsPending,
    activeTab,
    supportsFullScreen,
    fullScreen,
    setResponseFullScreen,
    requestClose,
    toggleGlobalVariablesPanel,
    toggleTheme,
    triggerSidebarSearch,
    triggerCommandPalette,
    setIsCreatingProject,
    setActiveTab,
    triggerUrlBarFocus,
    triggerImportEntrypoint,
    triggerScenarioPanel,
    leaveFullScreenForChrome,
    triggerRunActiveScenarioSuite,
    formatDraftBody,
    environments,
    activeEnvironmentId,
    setActiveEnvironment,
    activateEnvironment,
  ])

  // Shift twice — Search everywhere, PhpStorm-style (SEARCH-01); ignored while typing.
  useDoubleShift(triggerCommandPalette)

  // Shared between the inline sidebar and its overlay/drawer form (P0-1) — the
  // wrapper changes, this content never does.
  const sidebarBody = (
    <>
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        <div className="flex-1 min-h-0 overflow-y-auto" data-testid="sidebar-scroll">
          <ProjectPanel />
          {selectedProjectId && (
            <ResourcePanel projectId={selectedProjectId} canEdit={canEditSelectedProject} />
          )}
          {selectedProjectId && (
            <ScenarioSuitePanel projectId={selectedProjectId} />
          )}
        </div>
        {selectedProjectId && (
          <RecentSendsList projectId={selectedProjectId} />
        )}
      </div>
      {/* 4px drag handle on right border */}
      <div
        className="w-1 shrink-0 cursor-col-resize hover:bg-accent/50 transition-colors"
        onMouseDown={handleSidebarDragStart}
        onDoubleClick={() => setSidebarWidth(256)}
        title="Drag to resize · Double-click to reset"
        role="separator"
        aria-label="Resize sidebar"
      />
    </>
  )

  // Shared between the inline Variables panel and its overlay/drawer form (P0-1).
  const variablesBody = (
    <>
      {/* 4px drag handle on left border */}
      <div
        className="w-1 shrink-0 cursor-col-resize hover:bg-accent/50 transition-colors border-l border-border"
        onMouseDown={handlePanelDragStart}
        onDoubleClick={() => setVariablesPanelWidth(340)}
        title="Drag to resize · Double-click to reset"
        role="separator"
        aria-label="Resize variables panel"
      />
      <div className="flex-1 min-w-0 border-l border-border flex flex-col overflow-hidden">
        <LazyLoadBoundary label="the Variables panel" onRetry={retryGlobalVariablesPanel}>
          <GlobalVariablesPanel />
        </LazyLoadBoundary>
      </div>
    </>
  )

  // Shared by endpoint tabs (Run view) and Example tabs — both are a request against
  // `activeTab.endpointId`; only the chrome around it differs. An Example tab has no
  // Contract view of its own, so its contract links open the endpoint's tab instead.
  const openActiveEndpointTab = () => {
    if (activeEndpoint) openTab({ type: 'endpoint', id: activeEndpoint.id, endpointId: activeEndpoint.id, projectId: activeEndpoint.project_id })
  }
  // A `{{var}}` chip's override field saves to the tab's own project (VAR-01).
  const requestPanel = activeTab && (
    <VariableOverrideProjectContext.Provider value={activeTab.projectId || null}>
      <RequestPanel
        tab={activeTab}
        canEdit={canEditActiveProject}
        resolvedBaseUrl={resolvedBaseUrl}
        displayBaseUrl={displayBaseUrl}
        displayBaseUrlSource={displayBaseUrlSource}
        // Going to the contract leaves full screen, or the Run view tab would put the user straight back in it.
        onNavigateToContract={() => {
          setResponseFullScreen(activeTab.id, false)
          if (activeTab.type === 'example' || activeTab.type === 'history') openActiveEndpointTab()
          else setViewMode('contract')
        }}
        onNavigateToContractField={(resourceId, fieldName) => {
          setResponseFullScreen(activeTab.id, false)
          if (activeTab.type === 'example' || activeTab.type === 'history') {
            openActiveEndpointTab()
            return
          }
          setViewMode('contract')
          openResourceFieldManager(resourceId, fieldName)
        }}
        onOpenBaseUrlSettings={handleOpenBaseUrlSettings}
        onOpenBaseUrlVariable={handleOpenBaseUrlVariable}
        historyLoad={
          activeTab.type === 'endpoint' && historyLoad != null && historyLoad.tabId === activeTab.id && activeTabExecution === historyLoad.executionAtLoad
            ? { before: historyLoad.before, kept: historyLoad.kept, pathWarnings: historyLoad.pathWarnings, onDismiss: () => setHistoryLoad(null) }
            : undefined
        }
      />
    </VariableOverrideProjectContext.Provider>
  )

  // "Open in new tab" on a History row: the recording becomes the new tab's own draft and
  // response (keyed by the tab id, never the endpoint's), written here once and only when the
  // tab is not already open — no network call, and reopening just focuses the tab.
  const openHistoryRowInTab = (entry: JournalEntry) => {
    if (!activeTab) return
    const tabId = historyTabId(entry.id)
    if (!useUIStore.getState().openTabs.some((t) => t.id === tabId)) {
      useUIStore.getState().initDraft(tabId, buildHistoryDraftSeed(entry))
      const execution = useExecutionStore.getState()
      // The recording is the What changed baseline, and its request is linked to the recorded response so
      // Copy as cURL and the cURL preview use it until the tab sends one of its own.
      execution.setRecordedEntry(tabId, entry)
      if (entry.status === 0) {
        execution.setError(tabId, 'No response recorded: the request failed before one arrived.')
      } else {
        execution.setSuccess(tabId, entry.response)
      }
      execution.setLastExecutedRequest(tabId, entry.request)
    }
    openTab({
      type: 'history',
      id: tabId,
      endpointId: entry.endpointId ?? activeTab.endpointId,
      projectId: activeTab.projectId,
      historyEntryId: entry.id,
    })
  }

  return (
    <WorkspaceErrorBoundary>
    <div className="h-screen flex flex-col overflow-hidden bg-background text-foreground">
      <SkipToRequest />
      <TopBar />

      <div className="flex flex-1 min-h-0 overflow-hidden relative">
        {/* Sidebar — inline flex sibling once there's room for it */}
        {!sidebarOverlay && (
          <aside hidden={fullScreen} data-focus-area="sidebar" className="shrink-0 flex border-r border-border overflow-hidden bg-sidebar" style={{ width: sidebarWidth }}>
            {sidebarBody}
          </aside>
        )}

        {/* Sidebar — collapsed to an overlay/drawer below the shell's minimum center
            width (P0-1). A slim edge tab reopens it without permanently stealing space
            from the center column the way a flex sibling would. */}
        {sidebarOverlay && !sidebarDrawerOpen && !fullScreen && (
          <button
            type="button"
            onClick={() => setSidebarDrawerOpen(true)}
            aria-label="Open sidebar"
            title="Open sidebar"
            className="absolute left-0 top-1/2 -translate-y-1/2 z-40 h-16 w-4 flex items-center justify-center rounded-r-md border border-l-0 border-border bg-sidebar text-muted-foreground hover:text-foreground hover:bg-accent/50 transition-colors"
          >
            <PanelLeft size={12} />
          </button>
        )}
        {sidebarOverlay && sidebarDrawerOpen && !fullScreen && (
          <>
            <div
              className="absolute inset-0 z-40 bg-black/10 supports-backdrop-filter:backdrop-blur-xs"
              aria-hidden
              onClick={closeSidebarDrawer}
            />
            <aside
              ref={sidebarDrawerRef}
              tabIndex={-1}
              data-focus-area="sidebar"
              className="absolute inset-y-0 left-0 z-50 flex border-r border-border bg-sidebar shadow-lg overflow-hidden outline-none"
              style={{ width: sidebarWidth }}
              aria-label="Sidebar"
            >
              {sidebarBody}
            </aside>
          </>
        )}

        {/* Main content area */}
        <main ref={mainRef} tabIndex={-1} data-focus-area="main" className="flex-1 min-w-0 flex overflow-hidden outline-none">
          {/* Center column */}
          <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
            {/* Stays mounted (its shortcuts and scroll position) while the response is full screen. */}
            <div hidden={fullScreen} className="contents">
              <TabBar />
            </div>
            {unsavedTabCloseDialog}

            {activeTab ? (
              <TabErrorBoundary key={activeTab.id}>
              {activeTab.type === 'scratchpad' ? (
                <div className="flex-1 overflow-hidden">
                  <ScratchpadPanel />
                </div>
              ) : activeTab.type === 'project' ? (
                <div className="flex-1 overflow-hidden">
                  <LazyLoadBoundary label="Project Settings" onRetry={retryProjectSettingsView}>
                    <ProjectSettingsView projectId={activeTab.projectId} />
                  </LazyLoadBoundary>
                </div>
              ) : activeTab.type === 'scenario' ? (
                <LazyLoadBoundary label="this Workflow" onRetry={retryScenarioTabView}>
                  <ScenarioTabView tabId={activeTab.id} projectId={activeTab.projectId} />
                </LazyLoadBoundary>
              ) : activeTab.type === 'example' ? (
                <>
                  {!fullScreen && <ExampleTabHeader tab={activeTab} endpoint={activeEndpoint} />}
                  <div className="flex-1 overflow-hidden flex flex-col">{requestPanel}</div>
                </>
              ) : activeTab.type === 'history' ? (
                <>
                  {!fullScreen && <HistoryTabHeader tabId={activeTab.id} endpoint={activeEndpoint} entry={activeHistoryEntry} />}
                  <div className="flex-1 overflow-hidden flex flex-col">
                    {activeHistoryEntry ? (
                      requestPanel
                    ) : activeHistory.isError ? (
                      <div className="flex-1 flex flex-col items-center justify-center gap-2 px-3 text-center">
                        <p className="text-xs text-muted-foreground">Couldn’t load this row</p>
                        <button
                          type="button"
                          className="h-7 px-2 text-xs font-medium text-primary bg-primary/6 dark:bg-primary/10 hover:ring-1 hover:ring-inset hover:ring-primary/40 dark:hover:bg-primary/15 rounded-sm transition-colors"
                          onClick={() => void activeHistory.refetch()}
                        >
                          Retry
                        </button>
                      </div>
                    ) : activeHistory.isSuccess ? (
                      <div className="flex-1 flex flex-col items-center justify-center gap-2 px-3 text-center">
                        <p className="text-xs text-muted-foreground" title="History keeps the latest 50 requests per endpoint.">Row no longer in History</p>
                        {activeEndpoint && (
                          <button
                            type="button"
                            className="h-7 px-2 text-xs font-medium text-primary bg-primary/6 dark:bg-primary/10 hover:ring-1 hover:ring-inset hover:ring-primary/40 dark:hover:bg-primary/15 rounded-sm transition-colors"
                            onClick={openActiveEndpointTab}
                          >
                            Open endpoint
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="flex-1 flex items-center justify-center px-3 text-center">
                        <p className="text-xs text-muted-foreground">Loading…</p>
                      </div>
                    )}
                  </div>
                </>
              ) : (
              <>
                {/* View mode toggle */}
                <div hidden={fullScreen} className="@container h-8 shrink-0 flex items-center gap-0.5 px-3 border-b border-border bg-background">
                  {/* Only the four tabs are the tablist — the source badges and the save cluster
                      beside them aren't tabs (A11Y-06). */}
                  <div role="tablist" onKeyDown={handleTablistKeyDown} aria-label="Endpoint view mode" className="shrink-0 flex items-center gap-0.5">
                  {VIEW_TABS.map(({ id, label, Icon }) => (
                    <button
                      key={id}
                      role="tab"
                      aria-selected={viewMode === id}
                      className={cn(
                        // shrink-0: these 4 tabs must never compress to make room for the
                        // description/save cluster on the right — that cluster (min-w-0 +
                        // its own truncate) is the one designed to give way on a narrow tab
                        // (hardening pass, 2026-09-14).
                        'shrink-0 flex items-center gap-1.5 px-2.5 h-6 rounded text-xs font-medium transition-colors',
                        // Brand-colored, not just a gray pill a shade off the background —
                        // a neutral bg-muted/text-foreground pair reads as "barely there" at
                        // this size (both design reviews flagged this exact tab strip: "you
                        // have to infer the active state from a subtle brightness
                        // difference"). The accent is spent here deliberately: this is the
                        // one row-of-4 choice that reframes the whole workspace underneath it.
                        viewMode === id
                          ? 'bg-primary/6 dark:bg-primary/10 text-primary'
                          : 'text-muted-foreground hover:text-foreground/80 hover:bg-muted/50',
                      )}
                      onClick={() => setViewMode(id)}
                    >
                      <Icon size={10} />
                      {label}
                    </button>
                  ))}
                  </div>

                  {/* Imported-endpoint badges (ADR 028 §6) — every view mode, since Contract is
                      where a person edits the parts the next import may rewrite — then where
                      the endpoint exists across pushing environments (ADR 031 §7). */}
                  {activeEndpoint?.source && (
                    <div className="pl-1.5 @min-[720px]:pl-3 shrink-0 flex items-center gap-0.5 @min-[720px]:gap-1">
                      <EndpointSourceBadges endpoint={activeEndpoint} managed={activeProjectSynced} />
                    </div>
                  )}

                  {/* Save status/action — folded in from what used to be RequestPanel's own
                      separate row (2026-09-14 layout pass). Run mode only: Contract/Examples/
                      History have no request draft to save. The endpoint's description lives
                      in the summary card below (UX-sync-endpoint-descriptions). */}
                  {viewMode === 'run' && activeEndpoint && (
                    <div className="ml-auto flex items-center gap-2 min-w-0 pl-3">
                      {activeTab && <SaveStatusIndicator tabId={activeTab.id} canEdit={canEditActiveProject} />}
                      {activeTabSaveStatus === 'unsaved' && canEditActiveProject && (
                        <button
                          className="h-6 px-2 rounded text-[11px] font-medium text-primary bg-primary/6 dark:bg-primary/10 hover:ring-1 hover:ring-inset hover:ring-primary/40 dark:hover:bg-primary/15 transition-colors shrink-0"
                          onClick={() => saveActiveEndpointDraft()}
                          title="Save changes (Ctrl+S)"
                        >
                          Save
                        </button>
                      )}
                    </div>
                  )}
                  {viewMode === 'contract' && activeEndpoint && (
                    <ContractWorkflowUsage endpoint={activeEndpoint} />
                  )}
                </div>

                {/* Contract summary card — visible in Run mode only */}
                {viewMode === 'run' && activeEndpoint && !fullScreen && (
                  <EndpointSummaryCard
                    endpoint={activeEndpoint}
                    tabId={activeTab.id}
                    onNavigateToContract={(target) => {
                      setViewMode('contract')
                      if (target?.type === 'resource') openResourceFieldManager(target.resourceId)
                    }}
                    onNavigateToAuth={() => {
                      setViewMode('run')
                      setActiveSubTab(activeTab.id, 'auth')
                    }}
                    projectDefaultAuthType={activeInheritedAuth.authType}
                    inheritedLabel={activeInheritedAuth.label}
                    canEdit={canEditActiveProject}
                    onUseResponse={canUseResponse ? () => requestExtract(activeTab.id) : undefined}
                    showAuthUnsaved={activeTab.type === 'endpoint' && canEditActiveProject}
                  />
                )}

                <div className="flex-1 overflow-hidden flex flex-col">
                  {viewMode === 'run' && (
                    <>
                      {requestPanel}
                    </>
                  )}
                  {viewMode === 'contract' && activeEndpoint && (
                    <ContractView endpoint={activeEndpoint} tabId={activeTab.id} canEdit={canEditActiveProject} onOpenExamples={() => setViewMode('examples')} />
                  )}
                  {viewMode === 'examples' && (
                    <ExampleManager tab={activeTab} />
                  )}
                  {viewMode === 'history' && (
                    <RequestJournal
                      standalone
                      endpointId={activeTab?.endpointId}
                      credentialKeys={activeEndpointCredentialKeys}
                      onOpenInTab={activeTab ? openHistoryRowInTab : undefined}
                      onLoadIntoRun={activeTab ? loadEntryIntoRun : undefined}
                    />
                  )}
                </div>
              </>
              )}
              </TabErrorBoundary>
            ) : (
              <EmptyState
                hasProject={!!selectedProject}
                hasAnyProjects={!!projects && projects.length > 0}
                onNewProject={() => setIsProjectModalOpen(true)}
                canEdit={canEditSelectedProject}
                onNewEndpoint={() => setIsEndpointModalOpen(true)}
                onImport={triggerImportEntrypoint}
                onNewWorkflow={handleNewWorkflow}
                onOpenScratchpad={openScratchpad}
                recentEndpoints={recentEndpoints}
                favoriteEndpoints={favoriteEndpoints}
                projects={projects}
                onOpenRecent={handleOpenRecent}
              />
            )}
          </div>

          {/* Global Variables right panel — always a flex sibling. Its width is
              reserved from the center column whenever it's open regardless of
              rendering strategy (see workspaceShellLayout.ts), so — unlike the
              sidebar — an overlay form would buy nothing here; the sidebar
              overlaying below MIN_CENTER_WIDTH is what keeps the center column
              usable instead. */}
          {globalVariablesPanelOpen && (
            <div hidden={fullScreen} className="flex shrink-0" style={{ width: variablesPanelWidth }}>
              {variablesBody}
            </div>
          )}
        </main>
      </div>

      <ProjectCreateModal
        open={isProjectModalOpen}
        onOpenChange={setIsProjectModalOpen}
        onCreated={(project) => setSelectedProject(project.id)}
      />
      {selectedProjectId && (
        <EndpointFormModal
          projectId={selectedProjectId}
          open={isEndpointModalOpen}
          onOpenChange={setIsEndpointModalOpen}
          onSaved={handleEndpointCreated}
        />
      )}
    </div>
    </WorkspaceErrorBoundary>
  )
}
