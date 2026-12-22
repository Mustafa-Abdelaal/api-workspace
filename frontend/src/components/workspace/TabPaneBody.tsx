import { useState, useEffect, useCallback, useMemo } from 'react'
import { VIEW_TABS, useHistoryTabEntry, useTabFullScreen } from '@/components/workspace/tabPaneState'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { useGoverningEnvironment } from '@/hooks/useGoverningEnvironment'
import { useCanUseResponse } from '@/hooks/useCanUseResponse'
import { usePersonalVariableScopes } from '@/hooks/usePersonalVariableScopes'
import { useRetryableLazy } from '@/hooks/useRetryableLazy'
import { TabErrorBoundary } from '@/components/TabErrorBoundary'
import { LazyLoadBoundary } from '@/components/LazyLoadBoundary'
import { EndpointSummaryCard } from '@/components/workspace/EndpointSummaryCard'
import { RequestPanel } from '@/features/request/components/RequestPanel'
import { ScratchpadPanel } from '@/features/request/components/ScratchpadPanel'
import { ContractView } from '@/features/dtos/components/ContractView'
import { ContractWorkflowUsage } from '@/features/dtos/components/ContractWorkflowUsage'
import { ExampleManager } from '@/features/examples/components/ExampleManager'
import { ExampleTabHeader } from '@/features/examples/components/ExampleTabHeader'
import { useExampleList } from '@/features/examples/queries/useExampleList'
import { RequestJournal } from '@/components/journal/RequestJournal'
import { FolderCheckTab } from '@/features/folders/components/FolderCheckTab'
import { HistoryTabHeader } from '@/components/journal/HistoryTabHeader'
import { useRequestHistoryList } from '@/features/history/queries/useRequestHistory'
import { historyTabId, buildHistoryDraftSeed } from '@/lib/historyTab'
import { SaveStatusIndicator } from '@/features/request/components/SaveStatusIndicator'
import { EndpointSourceBadges } from '@/features/endpoints/components/EndpointSourceBadges'
import { useSaveEndpointDraft } from '@/hooks/useSaveEndpointDraft'
import { useUIStore, type TabViewMode, type WorkspaceTab } from '@/lib/store'
import { useEndpointList } from '@/features/endpoints/queries/useEndpointList'
import { useProjectList } from '@/features/projects/queries/useProjectList'
import { useProjectHasIntegration } from '@/features/projects/queries/useProjectIntegrations'
import { useRestoreFromHistory } from '@/hooks/useRestoreFromHistory'
import { useInheritedAuth } from '@/hooks/useInheritedAuth'
import type { RequestChangeLine, RequestSnapshot } from '@/lib/requestChanges'
import { useExecutionStore, type TabExecution } from '@/stores/executionStore'
import { useEnvironmentVariableList } from '@/features/variables/queries/useEnvironments'
import { useProjectVariableList } from '@/features/variables/queries/useProjectVariables'
import { resolveEffectiveBaseUrl, resolveBaseUrlSource, buildEnvironmentScope, buildVariableMap } from '@/lib/interpolation'
import { authInjectionKeys } from '@/lib/authInjector'
import { canEditProject } from '@/lib/permissions'
import type { JournalEntry } from '@/types/execution'
import { handleTablistKeyDown } from '@/lib/tablistKeys'
import { VariableOverrideProjectContext } from '@/features/request/components/variableOverrideProject'

// Loaded on first use (UX-perf-no-route-splitting): Project Settings and Workflow tabs open on demand.
// Each sits in a LazyLoadBoundary whose Try again re-imports it.
const loadProjectSettingsView = () =>
  import('@/features/projects/components/ProjectSettingsView').then((m) => ({ default: m.ProjectSettingsView }))
const loadScenarioTabView = () =>
  import('@/features/scenarios/components/ScenarioTabView').then((m) => ({ default: m.ScenarioTabView }))

/** One pane's tab body: the request/response panel, Contract, Examples or History of one tab, with its own data
 *  and view. The workspace renders one of these per pane; `focused` marks the pane that owns the shortcuts. */
export function TabPaneBody({ tab, focused }: { tab: WorkspaceTab; focused: boolean }) {
  const [ProjectSettingsView, retryProjectSettingsView] = useRetryableLazy(loadProjectSettingsView)
  const [ScenarioTabView, retryScenarioTabView] = useRetryableLazy(loadScenarioTabView)
  const activeTab = tab
  const closeTab = useUIStore((s) => s.closeTab)
  const openTab = useUIStore((s) => s.openTab)
  const requestBaseUrlFocus = useUIStore((s) => s.requestBaseUrlFocus)
  const showGlobalVariablesPanel = useUIStore((s) => s.showGlobalVariablesPanel)
  const setGlobalVariablesPanelTab = useUIStore((s) => s.setGlobalVariablesPanelTab)
  const setActiveSubTab = useUIStore((s) => s.setActiveSubTab)
  const openResourceFieldManager = useUIStore((s) => s.openResourceFieldManager)
  const setResponseFullScreen = useUIStore((s) => s.setResponseFullScreen)
  const requestExtract = useUIStore((s) => s.requestExtract)
  const viewMode = useUIStore((s) => s.tabViewModes[tab.id] ?? 'run')
  const setTabViewMode = useUIStore((s) => s.setTabViewMode)
  const setViewMode = useCallback((mode: TabViewMode) => setTabViewMode(tab.id, mode), [setTabViewMode, tab.id])
  // A tab opens on Run: leaving the tab (switching in its pane, closing it) forgets the view it was on.
  useEffect(() => () => setTabViewMode(tab.id, 'run'), [setTabViewMode, tab.id])
  const { fullScreen } = useTabFullScreen(tab)
  const { history: activeHistory, entry: activeHistoryEntry } = useHistoryTabEntry(tab)

  // Fetch the full endpoint object for the tab (data is cached from TabBar/sidebar)
  // Example and History tabs run against their endpoint too (same base URL, auth and variables).
  // A History tab is an editable scratch copy: Send replays it as recorded, and its edits are never saved.
  const isRequestTab = activeTab.type === 'endpoint' || activeTab.type === 'example' || activeTab.type === 'history'
  const { data: endpoints } = useEndpointList(isRequestTab ? (activeTab.projectId ?? '') : '')
  const activeEndpoint = isRequestTab
    ? endpoints?.find((e) => e.id === activeTab.endpointId)
    : undefined
  const activeProjectSynced = useProjectHasIntegration(activeEndpoint?.source ? activeEndpoint.project_id : '')
  const { data: activeEndpointExamples } = useExampleList(activeTab.type === 'example' ? activeTab.endpointId : null)

  // Save status + the manual Save action live at this level (not just inside RequestPanel)
  // so the Run/Contract/Examples/History tab row below can show them directly — folding
  // what used to be RequestPanel's own separate "endpoint context row" into the view-mode
  // tab row, removing one full stacked band from the Run view (2026-09-14 layout pass).
  // `saveStatus` is global Zustand state (not RequestPanel-local), and `useSaveEndpointDraft`
  // is cheap/idempotent to call a second time here — the same "duplicate hook, shared cache"
  // pattern EndpointSummaryCard already uses for its own DTO/resource queries.
  const activeTabSaveStatus = useUIStore((s) => s.saveStatus[activeTab.id])
  const { save: saveActiveEndpointDraft } = useSaveEndpointDraft(
    activeTab.id,
    activeTab.type === 'endpoint' ? (activeTab.projectId ?? '') : '',
    // Never an Example tab's endpoint — its draft is a scratch copy, not the endpoint's.
    activeTab.type === 'endpoint' ? activeEndpoint : undefined,
  )

  // Resolve base URL for the tab's project.
  //
  // `resolvedBaseUrl` stays the RAW `project.base_url` template — RequestPanel forwards
  // it into useExecuteRequest's `projectBaseUrl` option, which does its own resolution
  // at send time with live scopes; passing an already-resolved string there would
  // double-resolve it (an env `baseUrl` override would look like it's winning a second
  // time against a value that no longer contains the `{{baseUrl}}` placeholder to check).
  // `displayBaseUrl`/`displayBaseUrlSource` are the resolved value + which field is
  // driving it, for the URL bar chip to *display* — same resolution useExecuteRequest.ts
  // applies when it actually sends the request, so the chip never diverges from Send.
  const { data: projects } = useProjectList()
  const activeProject = projects?.find((p) => p.id === activeTab.projectId)
  const resolvedBaseUrl = activeProject?.base_url ?? ''
  // `|| null`, not `?? null` — a scratchpad tab's `projectId` is `''` (not `null`/
  // `undefined`), which `??` doesn't catch, and `''` would fire `/api/projects//variables`.
  const { data: displayBaseUrlProjectVars = [] } = useProjectVariableList(activeTab.projectId || null)
  // Resolved against the tab's own project, not the raw global `activeEnvironmentId` — otherwise the chip
  // could resolve a foreign project's environment variable while Send resolves the tab's own (F-V3).
  const { environmentId: displayGoverningEnvironmentId } = useGoverningEnvironment(activeTab.projectId || null)
  const { data: displayBaseUrlEnvVars = [] } = useEnvironmentVariableList(displayGoverningEnvironmentId)
  const { globalScope: displayGlobalScope, overrideScope: displayOverrideScope } =
    usePersonalVariableScopes(activeTab.projectId || null)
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
  const canUseResponse = useCanUseResponse(activeTab, activeEndpoint, canEditActiveProject)

  const handleOpenBaseUrlSettings = useCallback(() => {
    requestBaseUrlFocus(activeTab.projectId)
    openTab({ type: 'project', id: activeTab.projectId, endpointId: '', projectId: activeTab.projectId, label: activeProject?.name })
  }, [activeTab.projectId, activeProject?.name, openTab, requestBaseUrlFocus])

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

  // What `inherit` sends for the tab's endpoint: the viewer's active login in its area (ADR 039),
  // resolved the way `useExecuteRequest` resolves it.
  const activeInheritedAuth = useInheritedAuth(activeTab.projectId, activeEndpoint?.id)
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
    tab: activeTab.type === 'endpoint' ? activeTab : undefined,
    endpoint: activeEndpoint,
    projectDefaultAuthType: activeInheritedAuth.authType,
    projectDefaultAuthConfig: activeInheritedAuth.authConfig,
  })

  /** At most one load mark; shown only while it belongs to this tab and the tab's execution state is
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
  const activeTabExecution = useExecutionStore((s) => s.tabs[activeTab.id])

  /** History's "Load into Run" (the History view's row action and a "My recent sends" row share it). */
  function loadEntryIntoRun(entry: JournalEntry) {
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

  // A "My recent sends" row opened its endpoint's tab and left the send to load here: once that tab is the
  // focused one and its endpoint is loaded, find the entry in the endpoint's server history (it keeps 50 per
  // endpoint, so it may be gone) and load it. Every outcome clears the request, so a click never does nothing.
  // (The page clears a request whose tab is not the focused one.)
  const pendingSendLoad = useUIStore((s) => s.pendingSendLoad)
  const setPendingSendLoad = useUIStore((s) => s.setPendingSendLoad)
  const pendingLoadTabActive = focused && activeTab.type === 'endpoint' && activeTab.endpointId === pendingSendLoad?.endpointId
  const pendingLoadHistory = useRequestHistoryList(pendingLoadTabActive ? pendingSendLoad?.endpointId : null)
  const loadAgain = (pending: NonNullable<typeof pendingSendLoad>) => setPendingSendLoad(pending)
  useEffect(() => {
    if (!pendingSendLoad || !pendingLoadTabActive) return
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
  }, [pendingSendLoad, pendingLoadTabActive, activeEndpoint, pendingLoadHistory.isSuccess, pendingLoadHistory.isFetching, pendingLoadHistory.isError, pendingLoadHistory.data])

  // Prune a stale persisted tab whose endpoint no longer exists — and an Example tab whose
  // example has since been deleted.
  useEffect(() => {
    if (isRequestTab && endpoints !== undefined && activeEndpoint === undefined) {
      closeTab(activeTab.id, { remember: false })
    } else if (
      activeTab.type === 'example' &&
      activeEndpointExamples !== undefined &&
      !activeEndpointExamples.some((e) => e.id === activeTab.exampleId)
    ) {
      closeTab(activeTab.id, { remember: false })
    }
  }, [activeTab, isRequestTab, endpoints, activeEndpoint, activeEndpointExamples, closeTab])

  // Shared by endpoint tabs (Run view) and Example tabs — both are a request against
  // `activeTab.endpointId`; only the chrome around it differs. An Example tab has no
  // Contract view of its own, so its contract links open the endpoint's tab instead.
  const openActiveEndpointTab = () => {
    if (activeEndpoint) openTab({ type: 'endpoint', id: activeEndpoint.id, endpointId: activeEndpoint.id, projectId: activeEndpoint.project_id })
  }
  // A `{{var}}` chip's override field saves to the tab's own project (VAR-01).
  const requestPanel = (
    <VariableOverrideProjectContext.Provider value={activeTab.projectId || null}>
      <RequestPanel
        tab={activeTab}
        isFocusedPane={focused}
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
    <TabErrorBoundary key={activeTab.id}>
      {activeTab.type === 'scratchpad' ? (
        <div className="flex-1 overflow-hidden">
          <ScratchpadPanel tabId={activeTab.id} isFocusedPane={focused} />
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
      ) : activeTab.type === 'folder-check' ? (
        <FolderCheckTab tab={activeTab} />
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
              <SaveStatusIndicator tabId={activeTab.id} canEdit={canEditActiveProject} />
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
              endpointId={activeTab.endpointId}
              credentialKeys={activeEndpointCredentialKeys}
              onOpenInTab={openHistoryRowInTab}
              onLoadIntoRun={loadEntryIntoRun}
            />
          )}
        </div>
      </>
      )}
    </TabErrorBoundary>
  )
}
