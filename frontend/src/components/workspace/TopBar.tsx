import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { BookOpen, Braces, ChevronDown, Download, Keyboard, Lock, LogOut, Moon, PanelTop, Plus, RefreshCw, ShieldCheck, Sparkles, Sun, Terminal, Upload, User, Volume2 } from 'lucide-react'
import { BoltDartIcon } from '@/components/auth/BoltDartIcon'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuGroupLabel,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { useServerHealth } from '@/hooks/useServerHealth'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
} from '@/components/ui/select'
import { useAuthStore } from '@/lib/authStore'
import { useGuardedLogout } from '@/hooks/useGuardedLogout'
import { useUIStore, hasChosenNoEnvironment, setChosenNoEnvironment } from '@/lib/store'
import { useUnresolvedVariablesForActiveRequest } from '@/hooks/useUnresolvedVariablesForActiveRequest'
import { useEnvironmentList, useActivateEnvironment, useDeactivateEnvironment } from '@/features/variables/queries/useEnvironments'
import { useProjectList } from '@/features/projects/queries/useProjectList'
import { downloadPostmanExport } from '@/lib/downloadPostmanExport'
import { ImportEntrypointDialog } from '@/features/request/components/ImportEntrypointDialog'
import { CurlImportDialog } from '@/features/request/components/CurlImportDialog'
import { ColdStartPanel } from '@/components/ColdStartPanel'
import { ShortcutsDialog } from '@/components/ShortcutsDialog'
import { PostmanWordsDialog } from '@/components/PostmanWordsDialog'
import { CommandPalette } from '@/components/workspace/CommandPalette'
import { LoginSwitcher } from '@/components/workspace/LoginSwitcher'
import { ApiError } from '@/lib/api'
import { firstStartingEnvironment, isProductionLikeEnvironment } from '@/lib/environmentName'
import { playEffect, stopEffects } from '@/lib/sakuga'
import { ACCOUNT_MENU_POPUP, SELECT_POPUP, playMenuToggle } from '@/lib/sakuga/playChrome'
import { ANIME_LEVELS, ANIME_LEVEL_LABELS, type AnimeLevel } from '@/lib/sakuga/setting'
import { usePowerUpEffect } from '@/lib/sakuga/usePowerUpEffect'
import { useThemeEffect } from '@/lib/sakuga/useThemeEffect'
import { useOpenedOnce } from '@/hooks/useOpenedOnce'
import { useRetryableLazy } from '@/hooks/useRetryableLazy'
import { LazyLoadBoundary } from '@/components/LazyLoadBoundary'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ProductionTag } from '@/components/ProductionTag'

// The Postman/OpenAPI import flow loads on first open (UX-perf-no-route-splitting).
const loadImportPreviewDialog = () =>
  import('@/components/workspace/ImportPreviewDialog').then((m) => ({ default: m.ImportPreviewDialog }))

const NO_ENV_VALUE = '__none__'
const NEW_ENV_VALUE = '__new_env__'
// The environment switch effect's colours: the picker's dots (`bg-green-400`, `bg-destructive`) as hex for the canvas.
const ENV_COLOUR = '#4ade80'
const ENV_PRODUCTION_COLOUR = '#ef4444'
/** A switch back to the previous environment this soon after a switch counts as the server undoing the pick. */
const ENV_ROLLBACK_MS = 3000

export function TopBar() {
  const user = useAuthStore((s) => s.user)
  // The account menu's button: the anchor of the theme, power-up and sign-out effects and of the menu's own.
  const accountTriggerRef = useRef<HTMLButtonElement>(null)
  const { logout, isPending, dialog: logoutDialog } = useGuardedLogout(accountTriggerRef)

  const theme = useUIStore((s) => s.theme)
  const toggleTheme = useUIStore((s) => s.toggleTheme)
  const animeLevel = useUIStore((s) => s.animeLevel)
  const setAnimeLevel = useUIStore((s) => s.setAnimeLevel)
  const animeSound = useUIStore((s) => s.animeSound)
  const setAnimeSound = useUIStore((s) => s.setAnimeSound)
  const previewTabs = useUIStore((s) => s.previewTabs)
  const setPreviewTabs = useUIStore((s) => s.setPreviewTabs)

  // The panel is hidden in a full-screen response, so it does not count as open there.
  const globalVariablesPanelOpen = useUIStore((s) => s.globalVariablesPanelOpen && !(s.activeTabId && s.responseFullScreen[s.activeTabId]))
  const toggleGlobalVariablesPanel = useUIStore((s) => s.toggleGlobalVariablesPanel)
  const showGlobalVariablesPanel = useUIStore((s) => s.showGlobalVariablesPanel)
  const unresolvedVariables = useUnresolvedVariablesForActiveRequest()

  const selectedProjectId = useUIStore((s) => s.selectedProjectId)
  const activeEnvironmentId = useUIStore((s) => s.activeEnvironmentId)
  const setActiveEnvironment = useUIStore((s) => s.setActiveEnvironment)

  const prefersReducedMotion = usePrefersReducedMotion()
  const [pulseEnvPicker, setPulseEnvPicker] = useState(false)
  // The environment picker's button and the bar around it: where the environment switch effect plays.
  const envTriggerRef = useRef<HTMLButtonElement>(null)
  const barRef = useRef<HTMLElement>(null)
  // Choosing an environment closes the picker; that close stays quiet, the environment switch effect plays instead.
  const envJustPicked = useRef(false)
  // The environment switch effect's bookkeeping (see the watcher below).
  const lastEnvironmentId = useRef(activeEnvironmentId)
  const adoptingEnvironment = useRef(false)
  const pendingEnvSwitch = useRef<string | null>(null)
  // The pending switch looks like a server rollback (see the watcher); Production-like targets play anyway.
  const pendingLooksUndone = useRef(false)
  const lastEnvSwitch = useRef<{ from: string | null; to: string | null; at: number } | null>(null)

  // The theme effect anchors on the account-menu trigger (the avatar button), which stays on
  // screen after the menu closes; one mount here covers the menu item, the palette and the shortcut.
  useThemeEffect(accountTriggerRef)
  usePowerUpEffect(accountTriggerRef)

  const { data: environments = [], isSuccess: environmentsLoaded, refetch: refetchEnvironments } = useEnvironmentList(selectedProjectId)
  const activateEnvironment = useActivateEnvironment(selectedProjectId ?? '')
  const deactivateEnvironment = useDeactivateEnvironment(selectedProjectId ?? '')

  const { data: projects = [] } = useProjectList()
  const selectedProject = projects.find((p) => p.id === selectedProjectId) ?? null

  const exportProject = useMutation({
    mutationFn: () => {
      if (!selectedProject) throw new Error('No project selected')
      return downloadPostmanExport(selectedProject)
    },
    onSuccess: (r) => toast.success(`Exported ${r.fileName}`),
    onError: () => toast.error('Export failed'),
  })

  const { status: healthStatus, refetch: retryHealth, backendOnline, dbOnline } = useServerHealth()

  const healthTitle =
    backendOnline && dbOnline
      ? 'Backend online'
      : backendOnline
        ? 'Database warming up — click for details'
        : healthStatus === 'pending'
          ? 'Checking backend…'
          : 'Backend offline — click to retry'

  const [coldStartOpen, setColdStartOpen] = useState(false)
  const hasAutoOpened = useRef(false)

  useEffect(() => {
    if (!hasAutoOpened.current && (!backendOnline || !dbOnline)) {
      setColdStartOpen(true)
      hasAutoOpened.current = true
    }
  }, [backendOnline, dbOnline])

  useEffect(() => {
    if (backendOnline && dbOnline) {
      const t = setTimeout(() => setColdStartOpen(false), 500)
      return () => clearTimeout(t)
    }
  }, [backendOnline, dbOnline])

  const curlImportOpen = useUIStore((s) => s.curlImportDialogOpen)
  const setCurlImportOpen = useUIStore((s) => s.setCurlImportDialogOpen)
  const setGlobalVariablesPanelTab = useUIStore((s) => s.setGlobalVariablesPanelTab)

  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [postmanWordsOpen, setPostmanWordsOpen] = useState(false)
  // Global search "Actions" — opens the shortcuts reference from outside TopBar, since its
  // open state is local here, not in the store.
  const shortcutsDialogTrigger = useUIStore((s) => s.shortcutsDialogTrigger)
  // Remember the counter value seen at mount so a route-change remount (which re-runs
  // this effect) does not reopen the dialog for a bump that already happened.
  const seenShortcutsTrigger = useRef(shortcutsDialogTrigger)
  useEffect(() => {
    if (shortcutsDialogTrigger === seenShortcutsTrigger.current) return
    seenShortcutsTrigger.current = shortcutsDialogTrigger
    // eslint-disable-next-line react-hooks/set-state-in-effect -- synchronizing to an external cross-panel navigation trigger, not a render-driven derivation
    setShortcutsOpen(true)
  }, [shortcutsDialogTrigger])

  // Ctrl+Shift+K (WorkspacePage) opens the Command Palette — same local-open-state-driven-
  // by-a-store-trigger pattern as the shortcuts dialog above.
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false)
  const commandPaletteTrigger = useUIStore((s) => s.commandPaletteTrigger)
  // Remember the counter value seen at mount so a route-change remount (which re-runs
  // this effect) does not reopen the dialog for a bump that already happened.
  const seenCommandPaletteTrigger = useRef(commandPaletteTrigger)
  useEffect(() => {
    if (commandPaletteTrigger === seenCommandPaletteTrigger.current) return
    seenCommandPaletteTrigger.current = commandPaletteTrigger
    // eslint-disable-next-line react-hooks/set-state-in-effect -- synchronizing to an external cross-panel navigation trigger, not a render-driven derivation
    setCommandPaletteOpen(true)
  }, [commandPaletteTrigger])
  const [entrypointOpen, setEntrypointOpen] = useState(false)
  const importEntrypointTrigger = useUIStore((s) => s.importEntrypointTrigger)
  // Remember the counter value seen at mount so a route-change remount (which re-runs
  // this effect) does not reopen the dialog for a bump that already happened.
  const seenImportTrigger = useRef(importEntrypointTrigger)
  useEffect(() => {
    if (importEntrypointTrigger === seenImportTrigger.current) return
    seenImportTrigger.current = importEntrypointTrigger
    // eslint-disable-next-line react-hooks/set-state-in-effect -- synchronizing to an external cross-panel navigation trigger, not a render-driven derivation
    setEntrypointOpen(true)
  }, [importEntrypointTrigger])
  const [importOpen, setImportOpen] = useState(false)
  const [importFiles, setImportFiles] = useState<File[] | null>(null)
  const importMounted = useOpenedOnce(importOpen)
  const [ImportPreviewDialog, retryImportPreviewDialog] = useRetryableLazy(loadImportPreviewDialog)

  const queryClient = useQueryClient()
  const [isRefreshing, setIsRefreshing] = useState(false)

  // Re-fetches every currently-mounted query from the backend, for recovery from a
  // partial-failure request leaving the UI on stale local state — otherwise the only
  // way to force a clean re-fetch of everything is to restart the app.
  async function handleRefreshAll() {
    setIsRefreshing(true)
    try {
      await queryClient.invalidateQueries()
      // invalidateQueries resolves even when the re-fetches fail (a backend that is down, an
      // expired session), so look at the queries still on screen before saying it worked.
      const failed = queryClient.getQueryCache().findAll({ type: 'active' }).some((q) => q.state.status === 'error')
      if (failed) toast.error('Some data could not be refreshed — check your connection and try again')
      else toast.success('Workspace data refreshed')
    } catch {
      toast.error('Refresh failed — check your connection and try again')
    } finally {
      setIsRefreshing(false)
    }
  }

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === '?' && !e.metaKey && !e.ctrlKey) {
        const target = e.target as Element
        if (
          target instanceof HTMLInputElement ||
          target instanceof HTMLTextAreaElement ||
          target.hasAttribute('contenteditable')
        ) return
        e.preventDefault()
        setShortcutsOpen((o) => !o)
      }

      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key === 'U') {
        e.preventDefault()
        setCurlImportOpen(!curlImportOpen)
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [setCurlImportOpen, curlImportOpen])

  // If persisted env ID no longer exists in this project's environments, clear it.
  // Gated on `environmentsLoaded` (isSuccess), not `environments.length > 0` — the
  // latter also skips reconciliation forever for a project with zero environments,
  // leaving a foreign project's environment (and its baseUrl/variables) silently
  // active — e.g. switching to a brand-new project kept dispatching requests against
  // the previous project's baseUrl instead of showing "No Environment" as truthfully
  // inactive (found live: a fresh project with no endpoints/environment configured
  // still resolved `{{baseUrl}}`-less absolute-looking requests through another
  // project's `http://localhost:8010/api`).
  useEffect(() => {
    if (activeEnvironmentId != null && environmentsLoaded) {
      const found = environments.some((e) => e.id === activeEnvironmentId)
      if (!found) setActiveEnvironment(null)
    }
  }, [activeEnvironmentId, environments, environmentsLoaded, setActiveEnvironment])

  // The selected environment belongs to each account (ADR 037 §1): a browser with no pick of
  // its own starts on the one this user last selected in the project (`is_active` is the
  // viewer's own selection, never a teammate's), unless this user chose "No Environment" here.
  // Holding a pick that belongs to this project also ends an earlier "No Environment" choice.
  useEffect(() => {
    if (!selectedProjectId || !environmentsLoaded) return
    if (activeEnvironmentId != null) {
      if (environments.some((e) => e.id === activeEnvironmentId)) setChosenNoEnvironment(selectedProjectId, false)
      return
    }
    if (hasChosenNoEnvironment(selectedProjectId)) return
    const selected = environments.find((e) => e.is_active)
    if (selected) {
      adoptingEnvironment.current = true
      setActiveEnvironment(selected.id)
      return
    }
    // First run in this project: start on the first shared, non-production
    // environment so the first Send resolves {{apiHost}} instead of failing.
    // The pick is saved on the server (like handleEnvChange) so the picker
    // pulses once and follows the member to other browsers; a failed write is
    // ignored and the local pick stands (it is kept in browser storage, so the
    // save is not retried on later visits in this browser).
    const starting = firstStartingEnvironment(environments)
    if (starting) {
      adoptingEnvironment.current = true
      setActiveEnvironment(starting.id)
      activateEnvironment.mutate(starting.id)
      // eslint-disable-next-line react-hooks/set-state-in-effect -- pulse is a one-shot cue fired by the same first-run adoption that sets the environment; not a render-driven derivation
      if (!prefersReducedMotion) setPulseEnvPicker(true)
    }
  }, [selectedProjectId, activeEnvironmentId, environments, environmentsLoaded, setActiveEnvironment, activateEnvironment.mutate, prefersReducedMotion])

  // The environment switch effect plays whenever the active environment changes to another one,
  // whoever changed it: this picker, Search everywhere, the Variables panel, the shortcut. Quiet
  // for the first load and a remount (the baseline starts at what is already active), for the
  // adoption above (a first-run or saved pick, not a switch), for No Environment, and for a
  // switch back to where it just came from within 3 s (a server rejection undoing the pick), except
  // back onto a Production-like environment, which always plays.
  // The name decides production, so it waits for the environment list that holds the new one.
  useEffect(() => {
    if (activeEnvironmentId !== lastEnvironmentId.current) {
      const from = lastEnvironmentId.current
      lastEnvironmentId.current = activeEnvironmentId
      const adopted = adoptingEnvironment.current
      adoptingEnvironment.current = false
      const last = lastEnvSwitch.current
      const undone = last != null && last.from === activeEnvironmentId && last.to === from && Date.now() - last.at < ENV_ROLLBACK_MS
      lastEnvSwitch.current = { from, to: activeEnvironmentId, at: Date.now() }
      pendingEnvSwitch.current = activeEnvironmentId != null && !adopted ? activeEnvironmentId : null
      pendingLooksUndone.current = undone
    }
    const pending = pendingEnvSwitch.current
    if (pending == null || !environmentsLoaded) return
    const environment = environments.find((e) => e.id === pending)
    if (!environment) {
      // Not in this project's list: gone, or the list is the previous project's. Only the active one keeps waiting.
      if (pending !== activeEnvironmentId) pendingEnvSwitch.current = null
      return
    }
    pendingEnvSwitch.current = null
    const prod = isProductionLikeEnvironment(environment.name)
    // A server rollback is quiet, but arriving at Production is the safety moment: it always plays.
    if (pendingLooksUndone.current && !prod) return
    const bar = barRef.current
    void playEffect(envTriggerRef.current, 'env-switch', {
      colour: prod ? ENV_PRODUCTION_COLOUR : ENV_COLOUR,
      name: environment.name,
      prod,
      bar,
      // Production only: the bar itself gives a small shake (not the screen).
      shake: prod ? bar : undefined,
    })
  }, [activeEnvironmentId, environments, environmentsLoaded])

  const activeEnvName =
    activeEnvironmentId != null
      ? (environments.find((e) => e.id === activeEnvironmentId)?.name ?? 'No Environment')
      : 'No Environment'
  // Production-like names (prod / production / live) get a destructive dot plus a visible
  // "PROD" tag — never colour alone (A11Y-07) — in the trigger and the list, so Staging and
  // Production no longer look identical at Send (2026-10-05 UX audit).
  const activeEnvIsProduction = activeEnvironmentId != null && isProductionLikeEnvironment(activeEnvName)
  // The item's title only reaches mouse users; the same text is repeated in an sr-only span
  // pointed at by the item's aria-describedby so keyboard and screen-reader users get it too.
  const animeEffectsDescription = prefersReducedMotion
    ? 'Unavailable: your device is set to reduce motion.'
    : 'Sakuga-style hit effects on Send, Save and Workflow runs. Off by default.'

  function handleEnvChange(value: string | null, details?: { reason: string }) {
    // Base UI resets the value itself (reason "none") when the project switches and the held
    // environment leaves the item list. That is not the user's pick: taken as one, it marked the
    // next project "No Environment" and cleared this account's pick there on the server.
    if (details?.reason === 'none') return
    if (value === NEW_ENV_VALUE) {
      showGlobalVariablesPanel()
      setGlobalVariablesPanelTab('project')
      return
    }
    if (value == null || value === NO_ENV_VALUE) {
      // Saved on the server like a pick, so "No Environment" follows this account to its other
      // browsers and survives logout; only a server rejection undoes the local choice.
      const previous = activeEnvironmentId
      if (selectedProjectId) setChosenNoEnvironment(selectedProjectId, true)
      setActiveEnvironment(null)
      deactivateEnvironment.mutate(undefined, {
        onError: (error) => {
          if (!(error instanceof ApiError)) return
          if (selectedProjectId) setChosenNoEnvironment(selectedProjectId, false)
          setActiveEnvironment(previous)
        },
      })
      return
    }
    // Mirrors GlobalVariablesPanel.handleActivate — write this account's selection on the
    // server too, not just this client's localStorage copy, so this user's other browsers (or
    // this one after clearing site data) start on the same environment (the adoption effect
    // above reads it back). Teammates' selections are untouched (ADR 037 §1).
    const previous = activeEnvironmentId
    setActiveEnvironment(value)
    envJustPicked.current = true
    // Only a server rejection undoes the local pick — a request cut off by a reload or
    // navigation (or never sent) leaves this browser's selection standing.
    activateEnvironment.mutate(value, {
      onError: (error) => { if (error instanceof ApiError) setActiveEnvironment(previous) },
    })
  }

  function handleEnvMenuOpenChange(open: boolean) {
    if (open && selectedProjectId) void refetchEnvironments()
    if (open) envJustPicked.current = false
    else if (envJustPicked.current) {
      envJustPicked.current = false
      return
    }
    playMenuToggle(envTriggerRef.current, open, SELECT_POPUP)
  }

  function handleEntrypointFileSelected(files: File[]) {
    setImportFiles(files)
    setImportOpen(true)
  }

  function handleImportOpenChange(open: boolean) {
    setImportOpen(open)
    if (!open) setImportFiles(null)
  }

  return (
    <>
      <header ref={barRef} className="h-9 shrink-0 border-b border-border bg-sidebar flex items-center px-3 gap-3">
        <div className="flex items-center gap-1.5">
          <BoltDartIcon className="h-3.5 w-3.5 text-primary" />
          <span className="font-mono text-xs font-bold tracking-widest text-foreground">
            POSTBOY
          </span>
        </div>
        <div className="flex-1" />

        {/* Zone 1: Environment selector */}
        <Select
          value={activeEnvironmentId ?? NO_ENV_VALUE}
          onValueChange={handleEnvChange}
          onOpenChange={handleEnvMenuOpenChange}
        >
          <SelectTrigger
            ref={envTriggerRef}
            className={cn('h-6 px-2 text-xs font-mono gap-1.5 border-border', activeEnvIsProduction ? 'w-48' : 'w-40', pulseEnvPicker && 'animate-[env-picker-pulse_0.9s_ease-out_2]')}
            aria-label="Active environment"
            data-attention={pulseEnvPicker ? 'true' : undefined}
            onAnimationEnd={() => setPulseEnvPicker(false)}
          >
            <span className={cn(
              'w-1.5 h-1.5 rounded-full shrink-0 flex-none',
              activeEnvIsProduction ? 'bg-destructive' : activeEnvironmentId ? 'bg-green-400' : 'bg-muted-foreground/40',
            )} />
            <span className="truncate flex-1 text-left">{activeEnvName}</span>
            {activeEnvIsProduction && <ProductionTag />}
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_ENV_VALUE} className="text-xs font-mono">No Environment</SelectItem>
            {environments.map((env) => (
              <SelectItem key={env.id} value={env.id} className="text-xs font-mono">
                {isProductionLikeEnvironment(env.name) ? (
                  <>
                    <span className="w-1.5 h-1.5 rounded-full shrink-0 bg-destructive self-center" />
                    {env.name}{' '}
                    <ProductionTag />
                  </>
                ) : env.is_local ? (
                  // The viewer's own private local environment (ADR 037 §3): nobody else sees it.
                  <span className="inline-flex items-center gap-1" title="Your private local environment: only you see it">
                    {env.name}
                    <Lock className="size-3 text-muted-foreground" aria-hidden="true" />
                    <span className="sr-only"> (private)</span>
                  </span>
                ) : env.name}
              </SelectItem>
            ))}
            {selectedProjectId && (
              <>
                <SelectSeparator />
                <SelectItem value={NEW_ENV_VALUE} className="text-xs font-mono text-muted-foreground">
                  <Plus className="size-3" />
                  New environment…
                </SelectItem>
              </>
            )}
          </SelectContent>
        </Select>

        {/* The active login, beside the environment it logs in for (ADR 039 §6); only with several logins. */}
        <LoginSwitcher />

        <div className="w-px h-4 bg-border/60 mx-1 shrink-0" />

        {/* Zone 2: Tool actions */}
        <div className="flex items-center gap-0.5">
          {/* Two adjacent icon-only buttons (Upload/Terminal) previously read as visually
              ambiguous at a first glance (both already had proper aria-label/title, so this
              was a scan-time issue, not an a11y one) — folded into one labeled dropdown,
              matching the DropdownMenu pattern already used elsewhere in the sidebar
              (2026-08-24 launch-readiness audit); now also carries Export to Postman. */}
          <DropdownMenu>
            <DropdownMenuTrigger
              className="h-6 px-1.5 flex items-center gap-0.5 rounded-sm text-muted-foreground hover:text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label="Import / Export"
              title="Import / Export">
              <Upload size={14} />
              <span className="text-xs">Import</span>
              <ChevronDown size={10} />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="min-w-[180px]">
              <DropdownMenuItem onClick={() => setEntrypointOpen(true)} className="text-xs gap-2">
                <Upload size={12} className="shrink-0" />
                Import Postman / OpenAPI
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setCurlImportOpen(true)} className="text-xs gap-2">
                <Terminal size={12} className="shrink-0" />
                Import cURL
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => exportProject.mutate()}
                disabled={!selectedProject || exportProject.isPending}
                title={selectedProject ? `Export to Postman · ${selectedProject.name}` : undefined}
                className="text-xs gap-2">
                <Download size={12} className="shrink-0" />
                {/* Names the selected project (it may not be the open tab's): truncated here, the
                    full name is in the tooltip. */}
                <span className="shrink-0">Export to Postman</span>
                {selectedProject && <span className="min-w-0 max-w-[10rem] truncate text-muted-foreground">· {selectedProject.name}</span>}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <Button variant="ghost" size="sm"
            className="relative h-6 px-1.5 gap-1 flex items-center justify-center text-muted-foreground hover:text-foreground"
            onClick={toggleGlobalVariablesPanel}
            aria-label={
              unresolvedVariables.length > 0
                ? `Toggle variables panel — ${unresolvedVariables.length} unresolved variable${unresolvedVariables.length === 1 ? '' : 's'}`
                : 'Toggle variables panel'
            }
            aria-pressed={globalVariablesPanelOpen}
            title={
              unresolvedVariables.length > 0
                ? `Unresolved: ${unresolvedVariables.join(', ')}`
                : 'Variables — global, project and environment values'
            }>
            <Braces size={14} />
            <span className="text-xs">Variables</span>
            {unresolvedVariables.length > 0 && (
              <span
                className="absolute -top-1 -right-1 flex items-center justify-center min-w-3.5 h-3.5 px-0.5 rounded-full bg-amber-700 text-white text-[10px] font-medium leading-none"
                aria-hidden
              >
                {unresolvedVariables.length}
              </span>
            )}
          </Button>

          <div className="relative">
            {/* The dot only shows when the server cannot be reached: a green dot beside every
                action said nothing a working app needs to say (UX-top-bar-labels). */}
            {!(backendOnline && dbOnline) && (
              <Button variant="ghost" size="sm"
                className="h-6 w-6 p-0 flex items-center justify-center"
                onClick={() => backendOnline ? setColdStartOpen((o) => !o) : retryHealth()}
                title={healthTitle}
                aria-label={healthTitle}>
                <span className={cn(
                  'w-1.5 h-1.5 rounded-full',
                  backendOnline ? 'bg-amber-400' : 'bg-red-500',
                )} />
              </Button>
            )}
            {coldStartOpen && (
              <ColdStartPanel
                backendOnline={backendOnline}
                dbOnline={dbOnline}
                onClose={() => setColdStartOpen(false)}
              />
            )}
          </div>
        </div>

        <div className="w-px h-4 bg-border/60 mx-1 shrink-0" />

        {/* Zone 3: User / account */}
        <div className="flex items-center gap-1.5">
          {user?.is_admin && (
            <Link
              to="/admin/users"
              className="text-muted-foreground hover:text-yellow-700 dark:hover:text-yellow-400 transition-colors"
              aria-label="Site Admin"
              title="Site Admin — manages all user accounts, separate from project roles"
            >
              <ShieldCheck size={14} />
            </Link>
          )}
          {user && (
            <DropdownMenu onOpenChange={(open) => playMenuToggle(accountTriggerRef.current, open, ACCOUNT_MENU_POPUP)}>
              <DropdownMenuTrigger
                ref={accountTriggerRef}
                disabled={isPending}
                className="h-6 px-1 flex items-center gap-0.5 rounded-sm text-muted-foreground hover:text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                aria-label={isPending ? 'Logging out…' : 'Account menu'}
                title={user.email}>
                <span className="flex size-5 items-center justify-center rounded-full bg-primary/15 text-[11px] font-semibold uppercase text-foreground" aria-hidden="true">
                  {(user.name || user.email).trim().charAt(0)}
                </span>
                <ChevronDown size={10} />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-[200px]">
                <div className="px-2 py-1.5 text-xs text-muted-foreground truncate max-w-60">{user.email}</div>
                <DropdownMenuItem render={<Link to="/profile" />} className="text-xs gap-2">
                  <User size={12} className="shrink-0" />
                  Profile
                </DropdownMenuItem>
                <DropdownMenuItem
                  closeOnClick={false}
                  onClick={() => void handleRefreshAll()}
                  disabled={isRefreshing}
                  className="text-xs gap-2"
                  title="Re-fetch all workspace data from the backend">
                  <RefreshCw size={12} className={cn('shrink-0', isRefreshing && 'animate-spin')} />
                  Refresh all data
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={toggleTheme}
                  className="text-xs gap-2"
                  title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}>
                  {theme === 'dark' ? <Sun size={12} className="shrink-0" /> : <Moon size={12} className="shrink-0" />}
                  Toggle theme
                </DropdownMenuItem>
                {/* The dropdown sets `pointer-events-none` on a disabled item, so the hover
                    text lives on this wrapper: under reduced motion the item can't be hovered
                    and the wrapper's title says why; the sr-only span gives it to assistive tech. */}
                <div title={animeEffectsDescription}>
                  <span id="anime-effects-description" className="sr-only">{animeEffectsDescription}</span>
                  <DropdownMenuGroup>
                    <DropdownMenuGroupLabel className="flex items-center gap-1.5">
                      <Sparkles size={12} className="shrink-0" />
                      Anime effects
                      <span className="rounded-sm border border-border px-1 text-[9px] font-medium uppercase leading-3 text-muted-foreground">Beta</span>
                    </DropdownMenuGroupLabel>
                    <DropdownMenuRadioGroup
                      value={animeLevel}
                      onValueChange={(next) => {
                        setAnimeLevel(next as AnimeLevel)
                        if (next === 'off') stopEffects()
                      }}>
                      {ANIME_LEVELS.map((level) => (
                        <DropdownMenuRadioItem
                          key={level}
                          value={level}
                          disabled={prefersReducedMotion}
                          aria-describedby="anime-effects-description">
                          {ANIME_LEVEL_LABELS[level]}
                        </DropdownMenuRadioItem>
                      ))}
                    </DropdownMenuRadioGroup>
                  </DropdownMenuGroup>
                </div>
                <span id="anime-sound-description" className="sr-only">
                  Soft sounds on the effects. Off by default; plays even when your device is set to reduce motion.
                </span>
                <DropdownMenuCheckboxItem
                  checked={animeSound}
                  label="Anime sound"
                  className="text-xs gap-2"
                  title="Soft sounds on the effects. Off by default; plays even when your device is set to reduce motion."
                  aria-describedby="anime-sound-description"
                  onCheckedChange={setAnimeSound}>
                  <Volume2 size={12} className="shrink-0" />
                  Anime sound
                </DropdownMenuCheckboxItem>
                <DropdownMenuCheckboxItem
                  checked={previewTabs}
                  label="Preview tabs"
                  className="text-xs gap-2"
                  title="A single sidebar click opens a preview tab the next click replaces. Off: every click keeps its tab."
                  onCheckedChange={(on) => {
                    setPreviewTabs(on)
                    if (!on) {
                      const { openTabs, pinTab } = useUIStore.getState()
                      openTabs.filter((t) => t.preview).forEach((t) => pinTab(t.id))
                    }
                  }}>
                  <PanelTop size={12} className="shrink-0" />
                  Preview tabs
                </DropdownMenuCheckboxItem>
                <DropdownMenuItem onClick={() => setShortcutsOpen((o) => !o)} className="text-xs gap-2" title="Keyboard shortcuts (?)">
                  <Keyboard size={12} className="shrink-0" />
                  Keyboard shortcuts
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setPostmanWordsOpen(true)} className="text-xs gap-2">
                  <BookOpen size={12} className="shrink-0" />
                  Coming from Postman
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => logout()} disabled={isPending} className="text-xs gap-2">
                  <LogOut size={12} className="shrink-0" />
                  Log out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </header>

      {logoutDialog}

      <ImportEntrypointDialog
        open={entrypointOpen}
        onOpenChange={setEntrypointOpen}
        onFileSelected={handleEntrypointFileSelected}
      />
      {importMounted && (
        <LazyLoadBoundary
          label="the importer"
          onRetry={retryImportPreviewDialog}
          fallback={null}
          renderError={({ message, retry }) => (
            <Dialog open={importOpen} onOpenChange={handleImportOpenChange}>
              <DialogContent className="sm:max-w-md">
                <DialogHeader>
                  <DialogTitle className="text-sm">Import unavailable</DialogTitle>
                  <DialogDescription className="text-xs">{message}</DialogDescription>
                </DialogHeader>
                <DialogFooter className="gap-2">
                  <Button variant="ghost" size="sm" className="h-7 px-3 text-xs" onClick={() => handleImportOpenChange(false)}>
                    Cancel
                  </Button>
                  <Button size="sm" className="h-7 px-3 text-xs" onClick={retry}>
                    Try again
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          )}
        >
          <ImportPreviewDialog
            open={importOpen}
            onOpenChange={handleImportOpenChange}
            initialFiles={importFiles}
            onChooseAnother={() => {
              handleImportOpenChange(false)
              setEntrypointOpen(true)
            }}
          />
        </LazyLoadBoundary>
      )}
      <ShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
      <PostmanWordsDialog open={postmanWordsOpen} onOpenChange={setPostmanWordsOpen} />
      <CommandPalette open={commandPaletteOpen} onOpenChange={setCommandPaletteOpen} onLogout={logout} />
      <CurlImportDialog open={curlImportOpen} onOpenChange={setCurlImportOpen} />
    </>
  )
}
