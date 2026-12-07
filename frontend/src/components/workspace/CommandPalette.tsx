import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ArrowLeft, Braces, History, KeyRound } from 'lucide-react'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { MethodBadge } from '@/components/MethodBadge'
import { canEditProject } from '@/lib/permissions'
import { useUIStore, type RecentEndpoint, type RecentSend } from '@/lib/store'
import { focusOtherPane, splitActiveTab } from '@/lib/paneCommands'
import { activateEnvironment } from '@/features/variables/api'
import { downloadPostmanExport } from '@/lib/downloadPostmanExport'
import { copyEndpointLink } from '@/lib/endpointLink'
import { environmentListQueryKey, useEnvironmentList } from '@/features/variables/queries/useEnvironments'
import { useProjectList } from '@/features/projects/queries/useProjectList'
import { useScenarioSuiteList } from '@/features/scenarios/queries/useScenarioSuiteList'
import { useLoginSwitch } from '@/hooks/useLoginSwitch'
import { useLoadRecentSend } from '@/hooks/useLoadRecentSend'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { formatRelativeTime } from '@/lib/formatTime'
import { sendStatusClass, sendTooltip } from '@/lib/recentSends'
import { activeLoginOf, areaMenuLabel } from '@/lib/authAreas'
import { ActionIcon, GlobalSearchResults, SearchResultRow } from '@/features/endpoints/components/GlobalSearchResults'
import {
  ANIME_EFFECTS_ACTION,
  ANIME_SOUND_ACTION,
  BASE_ACTIONS,
  PRESELECT_FIRST_ROW,
  handleResultListKeyDown,
  type GlobalSearchAction,
  type GlobalSearchActionId,
  type VariableSearchHit,
} from '@/lib/searchEverywhere'
import { fuzzyScore } from '@/lib/fuzzyMatch'
import { playEffect, stopEffects } from '@/lib/sakuga'
import { caretPoint } from '@/lib/sakuga/caret'
import { levelRank } from '@/lib/sakuga/registry'
import { ANIME_LEVEL_LABELS, nextAnimeLevel } from '@/lib/sakuga/setting'
import type { Endpoint } from '@/types/endpoint'
import type { Resource } from '@/types/resource'
import { ApiError } from '@/lib/api'
import type { ScenarioSuite } from '@/types/scenario'
import type { Environment } from '@/types/variable'
import type { Project } from '@/types/project'
import type { AuthLogin } from '@/types/authArea'

interface CommandPaletteProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The top bar's guarded logout (asks first when tabs have unsaved changes). The Log out command shows only when given. */
  onLogout?: () => void
}

/** How many recently opened endpoints the empty palette lists. */
const RECENTS_SHOWN = 5
const SENDS_SHOWN = 5

const SECTION_LABEL = 'px-1 text-[10px] font-medium text-muted-foreground uppercase tracking-wide'

/** Search everywhere: the workspace's cross-project, cross-entity search and command palette.
 * Opened by pressing Shift twice (SEARCH-01) or `Ctrl/Cmd+Shift+K`; `Ctrl/Cmd+K` still filters the
 * selected project's sidebar tree (`FolderTreePanel`), as decided for UX-shortcut-search-scope.
 * One ranked list (`GlobalSearchResults`) covers endpoints, Resources, Workflows, variables,
 * environments, projects, kept recent sends and commands, and Enter does what fits each type.
 * With nothing typed it lists recently opened endpoints, recent searches and the commands — among them Send
 * request, Run workflow and Switch environment, which only appear when they'd act on
 * something. Send and Run go through the same once-per-login production confirmation as their
 * buttons: the palette bumps the trigger those surfaces already answer, so it never sends
 * anything itself. */
export function CommandPalette({ open, onOpenChange, onLogout }: CommandPaletteProps) {
  const [query, setQuery] = useState('')
  const [mode, setMode] = useState<'search' | 'environment' | 'login'>('search')
  const [firstResultName, setFirstResultName] = useState<string | null>(null)

  const inputRef = useRef<HTMLInputElement>(null)
  const resultsRef = useRef<HTMLDivElement>(null)
  // Set when the pick moves focus somewhere on purpose (a variable's row), so closing doesn't
  // hand focus back to whatever opened the palette.
  const skipFocusReturnRef = useRef(false)
  // The row a click (or Enter, which clicks the first row) landed on, read by the pick's effect.
  const chosenRowRef = useRef<Element | null>(null)
  const queryClient = useQueryClient()

  const theme = useUIStore((s) => s.theme)
  const toggleTheme = useUIStore((s) => s.toggleTheme)
  const animeLevel = useUIStore((s) => s.animeLevel)
  const setAnimeLevel = useUIStore((s) => s.setAnimeLevel)
  const animeSound = useUIStore((s) => s.animeSound)
  const setAnimeSound = useUIStore((s) => s.setAnimeSound)
  const prefersReducedMotion = usePrefersReducedMotion()
  const selectedProjectId = useUIStore((s) => s.selectedProjectId)
  const setSelectedProject = useUIStore((s) => s.setSelectedProject)
  const openTab = useUIStore((s) => s.openTab)
  const reopenClosedTab = useUIStore((s) => s.reopenClosedTab)
  const hasClosedTab = useUIStore((s) => s.recentlyClosed.length > 0)
  const splitOpen = useUIStore((s) => s.split !== null)
  const openTabCount = useUIStore((s) => s.openTabs.length)
  const recentEndpoints = useUIStore((s) => s.recentEndpoints)
  const recordRecentEndpoint = useUIStore((s) => s.recordRecentEndpoint)
  const recentSends = useUIStore((s) => s.recentSends)
  const loadRecentSend = useLoadRecentSend()
  const openResourceFieldManager = useUIStore((s) => s.openResourceFieldManager)
  const activeScenarioSuiteId = useUIStore((s) => s.activeScenarioSuiteId)
  const setActiveScenarioSuiteId = useUIStore((s) => s.setActiveScenarioSuiteId)
  const triggerOpenScenarioSuite = useUIStore((s) => s.triggerOpenScenarioSuite)
  const triggerRunActiveScenarioSuite = useUIStore((s) => s.triggerRunActiveScenarioSuite)
  const triggerSendActiveRequest = useUIStore((s) => s.triggerSendActiveRequest)
  const activeEnvironmentId = useUIStore((s) => s.activeEnvironmentId)
  const setActiveEnvironment = useUIStore((s) => s.setActiveEnvironment)
  const focusVariablesPanelOnKey = useUIStore((s) => s.focusVariablesPanelOnKey)
  const focusGlobalVariable = useUIStore((s) => s.focusGlobalVariable)
  const triggerShortcutsDialog = useUIStore((s) => s.triggerShortcutsDialog)
  const triggerPostmanWordsDialog = useUIStore((s) => s.triggerPostmanWordsDialog)
  const setIsCreatingProject = useUIStore((s) => s.setIsCreatingProject)
  const openScratchpad = useUIStore((s) => s.openScratchpad)
  const triggerNewEndpoint = useUIStore((s) => s.triggerNewEndpoint)
  const requestNewFolder = useUIStore((s) => s.requestNewFolder)
  const showGlobalVariablesPanel = useUIStore((s) => s.showGlobalVariablesPanel)
  const triggerImportEntrypoint = useUIStore((s) => s.triggerImportEntrypoint)
  const setCurlImportDialogOpen = useUIStore((s) => s.setCurlImportDialogOpen)
  const recentSearchQueries = useUIStore((s) => s.recentSearchQueries)
  const recordRecentSearchQuery = useUIStore((s) => s.recordRecentSearchQuery)
  const setPendingUrlBarFocusTabId = useUIStore((s) => s.setPendingUrlBarFocusTabId)
  const activeTab = useUIStore((s) => s.openTabs.find((t) => t.id === s.activeTabId))
  const activeDraft = useUIStore((s) => (s.activeTabId ? s.requestDrafts[s.activeTabId] : undefined))

  const { data: projects } = useProjectList()
  const selectedProject = projects?.find((p) => p.id === selectedProjectId)
  const { data: environments = [] } = useEnvironmentList(open ? selectedProjectId : null)

  // Opening plays the panel's effect and, once, the first list's marks (never again per keystroke).
  // One frame later, so the dialog's popup is in the page and has its size.
  useEffect(() => {
    if (!open) return
    const frame = requestAnimationFrame(() => {
      const panel = inputRef.current?.closest('[role="dialog"]')
      if (!panel) return
      void playEffect(panel, 'search-open')
      const list = resultsRef.current
      const rows = list ? Array.from(list.querySelectorAll('button')) : []
      if (list && rows.length > 0) void playEffect(list, 'search-results', { rows })
    })
    return () => cancelAnimationFrame(frame)
  }, [open])

  // Run workflow: the open Workflow tab, else the last Workflow opened (what Ctrl/Cmd+Shift+R runs).
  const runSuiteId = activeTab?.type === 'scenario' ? activeTab.id : activeScenarioSuiteId
  const runProjectId = activeTab?.type === 'scenario' ? activeTab.projectId : selectedProjectId
  const { data: runSuites } = useScenarioSuiteList(open && runSuiteId ? (runProjectId ?? '') : '')
  const runSuite = runSuites?.find((s) => s.id === runSuiteId)

  const canSend =
    activeTab?.type === 'endpoint' || activeTab?.type === 'example' || activeTab?.type === 'scratchpad' || activeTab?.type === 'history'
  const activeEnvironment = environments.find((e) => e.id === activeEnvironmentId)

  // Switch login (ADR 039 §6): what the top-bar switcher does, once the project has several logins.
  const { areas: loginAreas, shownArea: shownLoginArea, switchTo: switchLogin, statusOf: loginStatusOf } = useLoginSwitch(selectedProjectId)
  const loginCount = loginAreas.reduce((n, area) => n + area.logins.length, 0)
  const shownLogin = shownLoginArea ? activeLoginOf(shownLoginArea) : null

  const actions: GlobalSearchAction[] = [
    ...(canSend
      ? [{ id: 'send-request' as const, label: 'Send request', detail: activeDraft ? `${activeDraft.method} ${activeDraft.url}`.trim() : undefined }]
      : []),
    ...(runSuite && runSuite.steps.length > 0 ? [{ id: 'run-workflow' as const, label: 'Run workflow', detail: runSuite.name }] : []),
    ...(selectedProject && environments.length > 0
      ? [{
          id: 'switch-environment' as const,
          label: 'Switch environment',
          detail: activeEnvironment ? `${activeEnvironment.name} · ${selectedProject.name}` : selectedProject.name,
        }]
      : []),
    ...(selectedProject && loginCount > 1
      ? [{
          id: 'switch-login' as const,
          label: 'Switch login',
          detail: shownLogin && shownLoginArea ? `${shownLogin.name} · ${areaMenuLabel(shownLoginArea)}` : selectedProject.name,
        }]
      : []),
    // Copy link: the open endpoint's address (`?p=&e=`, the format WorkspacePage reads).
    ...(activeTab?.type === 'endpoint' ? [{ id: 'copy-link' as const, label: 'Copy link', detail: activeDraft ? `${activeDraft.method} ${activeDraft.url}`.trim() : undefined }] : []),
    ...(hasClosedTab ? [{ id: 'reopen-closed-tab' as const, label: 'Reopen closed tab' }] : []),
    // Split the workspace into two panes (UX-split-view): the open tab moves into a second pane. With a split
    // already open there is one command, which moves the tab to the other pane; one open tab has nothing to leave behind.
    ...(activeTab && splitOpen
      ? [
          { id: 'split-right' as const, label: 'Move to other pane' },
          { id: 'focus-other-pane' as const, label: 'Focus other pane' },
        ]
      : []),
    ...(activeTab && !splitOpen && openTabCount >= 2
      ? [
          { id: 'split-right' as const, label: 'Split right' },
          { id: 'split-down' as const, label: 'Split down' },
        ]
      : []),
    // New endpoint / New folder only for a member who may edit the project — otherwise the
    // command would close the palette and do nothing.
    ...(selectedProject && canEditProject(selectedProject)
      ? [
          { id: 'new-endpoint' as const, label: 'New endpoint', detail: selectedProject.name },
          { id: 'new-folder' as const, label: 'New folder', detail: selectedProject.name },
        ]
      : []),
    ...(selectedProject
      ? [
          { id: 'project-settings' as const, label: 'Project settings', detail: selectedProject.name },
          { id: 'export-postman' as const, label: 'Export to Postman', detail: selectedProject.name },
        ]
      : []),
    // Listed right after Toggle theme. The level command is left out under reduced motion
    // (nothing would play); the sound command stays, because sound plays under reduced motion.
    ...BASE_ACTIONS.flatMap((a) =>
      a.id === 'toggle-theme'
        ? [
            a,
            ...(prefersReducedMotion
              ? []
              : [{ ...ANIME_EFFECTS_ACTION, detail: ANIME_LEVEL_LABELS[animeLevel] }]),
            { ...ANIME_SOUND_ACTION, detail: animeSound ? 'On' : 'Off' },
          ]
        : [a],
    ),
    ...(onLogout ? [{ id: 'log-out' as const, label: 'Log out', keywords: ['sign out', 'logout'] }] : []),
  ]

  function resetAndClose() {
    onOpenChange(false)
    setQuery('')
    setMode('search')
    setFirstResultName(null)
  }

  function close(recordQuery: boolean) {
    if (recordQuery && query.trim()) recordRecentSearchQuery(query)
    resetAndClose()
  }

  // Closing because something was picked (not Escape): the effect plays on the row while it is still on screen.
  function choose(recordQuery: boolean) {
    const row = chosenRowRef.current
    chosenRowRef.current = null
    const target = row?.isConnected ? row : inputRef.current?.closest('[role="dialog"]')
    if (target) void playEffect(target, 'search-choose')
    close(recordQuery)
  }

  // The highlight moved to another row: a slash follows it from the old one.
  function moveEffect(from: Element, to: Element) {
    void playEffect(to, 'search-move', { from })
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
    skipFocusReturnRef.current = true
    setPendingUrlBarFocusTabId(endpoint.id)
    choose(true)
  }

  function handleRecentSelect(recent: RecentEndpoint) {
    setSelectedProject(recent.projectId)
    openTab({ type: 'endpoint', id: recent.endpointId, endpointId: recent.endpointId, projectId: recent.projectId })
    recordRecentEndpoint(recent)
    skipFocusReturnRef.current = true
    setPendingUrlBarFocusTabId(recent.endpointId)
    choose(false)
  }

  function handleRecentSendSelect(send: RecentSend) {
    loadRecentSend(send)
    skipFocusReturnRef.current = true
    choose(true)
  }

  function handleResourceSelect(resource: Resource, project: Project) {
    setSelectedProject(project.id)
    openResourceFieldManager(resource.id)
    choose(true)
  }

  function handleWorkflowSelect(suite: ScenarioSuite, project: Project) {
    setSelectedProject(project.id)
    setActiveScenarioSuiteId(suite.id)
    triggerOpenScenarioSuite()
    choose(true)
  }

  // Variables open where they're edited: the Variables panel, on that environment (Project
  // tab) or on the Global tab, scrolled to the row with its field focused.
  function handleVariableSelect(hit: VariableSearchHit) {
    if (hit.scope === 'environment') focusVariablesPanelOnKey(hit.variable.key, hit.project.id, hit.environment.id)
    else focusGlobalVariable(hit.variable.key)
    skipFocusReturnRef.current = true
    choose(true)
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
    choose(true)
  }

  function handleActionSelect(actionId: GlobalSearchActionId) {
    if (actionId === 'switch-environment' || actionId === 'switch-login') {
      setMode(actionId === 'switch-environment' ? 'environment' : 'login')
      setQuery('')
      inputRef.current?.focus()
      return
    }
    if (actionId === 'toggle-theme') toggleTheme()
    else if (actionId === 'toggle-anime-effects') {
      const next = nextAnimeLevel(animeLevel)
      setAnimeLevel(next)
      if (next === 'off') stopEffects()
    }
    else if (actionId === 'toggle-anime-sound') setAnimeSound(!animeSound)
    else if (actionId === 'reopen-closed-tab') reopenClosedTab()
    else if (actionId === 'split-right' || actionId === 'split-down' || actionId === 'focus-other-pane') {
      // The pane takes the focus; closing the palette must not give it back to the opener.
      skipFocusReturnRef.current = true
      if (actionId === 'focus-other-pane') focusOtherPane()
      else splitActiveTab(actionId === 'split-right' ? 'right' : 'down')
    }
    else if (actionId === 'open-shortcuts') triggerShortcutsDialog()
    else if (actionId === 'open-postman-words') triggerPostmanWordsDialog()
    else if (actionId === 'copy-link') {
      if (activeTab?.type === 'endpoint') void copyEndpointLink(activeTab.projectId, activeTab.endpointId)
    }
    else if (actionId === 'import-postman') triggerImportEntrypoint()
    else if (actionId === 'import-curl') setCurlImportDialogOpen(true)
    else if (actionId === 'export-postman') {
      if (!selectedProject) return
      void downloadPostmanExport(selectedProject)
        .then((r) => toast.success(`Exported ${r.fileName}`))
        .catch(() => toast.error('Export failed'))
    }
    else if (actionId === 'new-request') {
      // The request tab's cursor lands in the URL bar; closing the palette must not steal it back.
      skipFocusReturnRef.current = true
      openScratchpad()
      setPendingUrlBarFocusTabId('scratchpad')
    }
    else if (actionId === 'new-endpoint') triggerNewEndpoint()
    else if (actionId === 'new-folder') {
      // The inline new-folder input autofocuses; an empty name cancels, so focus must not return to the opener.
      if (!selectedProject) return
      skipFocusReturnRef.current = true
      requestNewFolder(selectedProject.id)
    }
    else if (actionId === 'open-variables') showGlobalVariablesPanel()
    else if (actionId === 'project-settings') {
      if (!selectedProject) return
      handleProjectSelect(selectedProject)
      return
    }
    else if (actionId === 'log-out') {
      // Through the guarded logout the top bar passes in, so unsaved tabs still ask first.
      if (!onLogout) return
      onLogout()
    }
    else if (actionId === 'send-request') {
      if (activeTab) triggerSendActiveRequest(activeTab.id)
    }
    else if (actionId === 'run-workflow') {
      if (!runSuite) return
      setSelectedProject(runSuite.project_id)
      setActiveScenarioSuiteId(runSuite.id)
      triggerRunActiveScenarioSuite()
    } else setIsCreatingProject(true)
    choose(true)
  }

  function handleProjectSelect(project: Project) {
    setSelectedProject(project.id)
    openTab({ type: 'project', id: project.id, endpointId: '', projectId: project.id, label: project.name })
    choose(true)
  }

  const listKeyDown = (e: KeyboardEvent<HTMLElement>) =>
    handleResultListKeyDown(e, { onExitToInput: () => inputRef.current?.focus(), onClose: () => close(false), onMove: moveEffect })

  const projectNames = new Map((projects ?? []).map((p) => [p.id, p.name]))
  const sends = recentSends.filter((r) => projects === undefined || projectNames.has(r.projectId)).slice(0, SENDS_SHOWN)
  const recents = recentEndpoints.filter((r) => projects === undefined || projectNames.has(r.projectId)).slice(0, RECENTS_SHOWN)

  const environmentMatches = environments
    .map((environment) => ({ environment, score: fuzzyScore(environment.name, query) }))
    .filter((m): m is { environment: Environment; score: number } => m.score !== null)
    .sort((a, b) => b.score - a.score)

  const environmentModeList = (
    <div className="px-1 flex flex-col gap-0.5">
      <div className="px-1 py-1 flex items-center gap-1">
        <button
          type="button"
          className="h-6 w-6 shrink-0 flex items-center justify-center rounded-sm text-muted-foreground hover:text-foreground hover:bg-accent/60 focus:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          onClick={() => {
            setMode('search')
            setQuery('')
            inputRef.current?.focus()
          }}
          aria-label="Back to search"
        >
          <ArrowLeft size={12} />
        </button>
        <span className={SECTION_LABEL}>Switch environment · {selectedProject?.name}</span>
      </div>
      {environmentMatches.length === 0 && (
        <p className="px-2 py-1 text-xs text-muted-foreground">No matching environment.</p>
      )}
      <div ref={resultsRef} className={`flex flex-col gap-0.5 ${PRESELECT_FIRST_ROW}`} onKeyDown={listKeyDown}>
        {selectedProject &&
          environmentMatches.map(({ environment }) => (
            <SearchResultRow
              key={environment.id}
              icon={<Braces size={12} className="shrink-0 text-muted-foreground" />}
              label={environment.name}
              typeLabel={environment.id === activeEnvironmentId ? 'Active' : undefined}
              onClick={() => handleEnvironmentSelect(environment, selectedProject)}
            />
          ))}
      </div>
    </div>
  )

  // The switch itself (logging in first, staying put on failure) carries on after the palette closes.
  function handleLoginSelect(login: AuthLogin) {
    void switchLogin(login)
    choose(true)
  }

  const loginMatches = loginAreas
    .flatMap((area) => area.logins.map((login) => ({ area, login, score: fuzzyScore(`${login.name} ${areaMenuLabel(area)}`, query) })))
    .filter((m) => m.score !== null)
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))

  const loginModeList = (
    <div className="px-1 flex flex-col gap-0.5">
      <div className="px-1 py-1 flex items-center gap-1">
        <button
          type="button"
          className="h-6 w-6 shrink-0 flex items-center justify-center rounded-sm text-muted-foreground hover:text-foreground hover:bg-accent/60 focus:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          onClick={() => {
            setMode('search')
            setQuery('')
            inputRef.current?.focus()
          }}
          aria-label="Back to search"
        >
          <ArrowLeft size={12} />
        </button>
        <span className={SECTION_LABEL}>Switch login · {selectedProject?.name}</span>
      </div>
      {loginMatches.length === 0 && <p className="px-2 py-1 text-xs text-muted-foreground">No matching login.</p>}
      <div ref={resultsRef} className={`flex flex-col gap-0.5 ${PRESELECT_FIRST_ROW}`} onKeyDown={listKeyDown}>
        {loginMatches.map(({ area, login }) => {
          const status = loginStatusOf(login)
          return (
            <SearchResultRow
              key={login.id}
              icon={<KeyRound size={12} className="shrink-0 text-muted-foreground" />}
              label={login.name}
              preview={status === 'logged-in' ? 'Logged in' : status === 'failed' ? 'Last login failed' : status === 'not-logged-in' ? 'Not logged in' : undefined}
              context={areaMenuLabel(area)}
              typeLabel={activeLoginOf(area)?.id === login.id ? 'Active' : undefined}
              onClick={() => handleLoginSelect(login)}
            />
          )
        })}
      </div>
    </div>
  )

  const emptySearchList = (
    <div ref={resultsRef} className="flex flex-col gap-1" onKeyDown={listKeyDown}>
      {recents.length > 0 && (
        <div className="px-1 py-1.5 flex flex-col gap-1">
          <span className={SECTION_LABEL}>Recently opened</span>
          <div className="flex flex-col gap-0.5">
            {recents.map((recent) => (
              <SearchResultRow
                key={recent.endpointId}
                icon={<MethodBadge method={recent.method} />}
                label={recent.name}
                preview={recent.name !== recent.path ? recent.path : undefined}
                context={projectNames.get(recent.projectId)}
                onClick={() => handleRecentSelect(recent)}
              />
            ))}
          </div>
        </div>
      )}

      {sends.length > 0 && (
        <div className="px-1 py-1.5 flex flex-col gap-1">
          <span className={SECTION_LABEL}>My recent sends</span>
          <div className="flex flex-col gap-0.5">
            {sends.map((send) => (
              <SearchResultRow
                key={send.id}
                icon={<MethodBadge method={send.method} />}
                label={send.name}
                context={projectNames.get(send.projectId)}
                title={sendTooltip(send)}
                ariaLabel={`Load into Run: ${send.method} ${send.name}`}
                trailing={(
                  <>
                    <span className={`shrink-0 text-[10px] font-mono ${sendStatusClass(send.status)}`}>{send.status || '—'}</span>
                    <span className="shrink-0 text-[10px] text-muted-foreground">{formatRelativeTime(send.sentAt)}</span>
                  </>
                )}
                onClick={() => handleRecentSendSelect(send)}
              />
            ))}
          </div>
        </div>
      )}

      {recentSearchQueries.length > 0 && (
        <div className="px-1 py-1.5 flex flex-col gap-1">
          <span className={SECTION_LABEL}>Recent searches</span>
          <div className="flex flex-col gap-0.5">
            {recentSearchQueries.map((q) => (
              <button
                key={q}
                type="button"
                className="w-full min-h-7 px-1.5 py-1 flex items-center gap-1.5 rounded-sm text-left hover:bg-accent hover:text-accent-foreground focus:outline-none focus-visible:bg-accent focus-visible:text-accent-foreground focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset"
                onClick={() => {
                  setQuery(q)
                  inputRef.current?.focus()
                }}
              >
                <History size={12} className="shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate text-xs">{q}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="px-1 py-1.5 flex flex-col gap-1">
        <span className={SECTION_LABEL}>Commands</span>
        <div className="flex flex-col gap-0.5">
          {actions.map((action) => (
            <SearchResultRow
              key={action.id}
              icon={<ActionIcon id={action.id} theme={theme} />}
              label={action.label}
              context={action.detail}
              onClick={() => handleActionSelect(action.id)}
            />
          ))}
        </div>
      </div>

      <p className="px-2 pb-2 text-[10px] text-muted-foreground">↑↓ move · Enter open</p>
    </div>
  )

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setQuery('')
          setMode('search')
        }
        onOpenChange(next)
      }}
    >
      <DialogContent
        // Search everywhere plays its own effects (search-open, search-choose), not the dialog ones.
        effects={false}
        className="top-24 -translate-y-0 sm:max-w-lg gap-0 p-0"
        initialFocus={inputRef}
        finalFocus={() => {
          const skip = skipFocusReturnRef.current
          skipFocusReturnRef.current = false
          // A pick that opened another dialog (Send/Run's production confirmation, New
          // project…) leaves focus with that dialog instead of pulling it back to the opener.
          const otherDialogOpen = Array.from(document.querySelectorAll('[role="dialog"], [role="alertdialog"]')).some(
            (el) => !el.contains(inputRef.current) && el.getAttribute('aria-label') !== 'Search everywhere',
          )
          return !skip && !otherDialogOpen
        }}
        showCloseButton={false}
        aria-label="Search everywhere"
      >
        <DialogTitle className="sr-only">Search everywhere</DialogTitle>
        <div className="p-2 border-b border-border">
          <input
            ref={inputRef}
            className="w-full h-8 text-sm bg-background border border-border rounded-sm px-2 placeholder:text-muted-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring"
            placeholder={
              mode === 'environment'
                ? 'Switch to environment…'
                : mode === 'login'
                  ? 'Switch to login…'
                  : 'Search endpoints, resources, workflows, variables, environments, projects…'
            }
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              // The caret is only measured when the effect or its click could play (Bold and up).
              if (levelRank(animeLevel) >= levelRank('bold')) void playEffect(caretPoint(e.target), 'search-key')
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault()
                close(false)
                return
              }
              if (e.key === 'Backspace' && mode !== 'search' && !query) {
                e.preventDefault()
                setMode('search')
                return
              }
              if (e.key === 'ArrowDown') {
                e.preventDefault()
                const first = resultsRef.current?.querySelector<HTMLButtonElement>('button')
                first?.focus()
                if (first) moveEffect(e.currentTarget, first)
              }
              if (e.key === 'Enter' && (mode !== 'search' || query.trim())) {
                e.preventDefault()
                resultsRef.current?.querySelector<HTMLButtonElement>('button')?.click()
              }
            }}
            aria-label={mode === 'environment' ? 'Switch environment' : mode === 'login' ? 'Switch login' : 'Search everywhere'}
            aria-describedby={firstResultName ? 'first-result-announcement' : undefined}
          />
        </div>

        {mode === 'search' && query.trim() && firstResultName && (
          <div id="first-result-announcement" className="sr-only" aria-live="polite">
            First result: {firstResultName}. Press Enter to open.
          </div>
        )}

        <div className="max-h-96 overflow-y-auto p-1" onClickCapture={(e) => { chosenRowRef.current = (e.target as Element).closest('button') }}>
          {mode === 'environment' && environmentModeList}
          {mode === 'login' && loginModeList}
          {mode === 'search' && !query.trim() && emptySearchList}
          {mode === 'search' && query.trim() && (
            <GlobalSearchResults
              ref={resultsRef}
              query={query}
              theme={theme}
              actions={actions}
              onSelectEndpoint={handleEndpointSelect}
              onSelectResource={handleResourceSelect}
              onSelectWorkflow={handleWorkflowSelect}
              onSelectEnvironment={handleEnvironmentSelect}
              onSelectVariable={handleVariableSelect}
              onSelectProject={handleProjectSelect}
              onSelectSend={handleRecentSendSelect}
              onSelectAction={handleActionSelect}
              onExitToInput={() => inputRef.current?.focus()}
              onMove={moveEffect}
              onClose={() => close(false)}
              onFirstResultChange={setFirstResultName}
            />
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
