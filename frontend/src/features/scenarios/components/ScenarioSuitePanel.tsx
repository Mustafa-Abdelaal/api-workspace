import { useState, useRef, useEffect } from 'react'
import { Zap, Plus, Pencil, Copy, Trash2, ChevronRight, FileText } from 'lucide-react'
import { toast } from 'sonner'
import { useQueryClient } from '@tanstack/react-query'
import { Skeleton } from '@/components/ui/skeleton'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useScenarioSuiteList } from '@/features/scenarios/queries/useScenarioSuiteList'
import {
  useCreateScenarioSuite,
  useDeleteScenarioSuite,
  useDuplicateScenarioSuite,
} from '@/features/scenarios/queries/useScenarioSuiteMutations'
import { useScenarioRunList, scenarioRunsQueryKey } from '@/features/scenarios/queries/useScenarioRunList'
import { useUIStore } from '@/lib/store'
import { SCENARIO_SUITE_TEMPLATES, isUntouchedNewSuite, type ScenarioSuiteTemplateKey } from '@/lib/stepDraft'
import type { ScenarioRun, ScenarioSuite, ScenarioStepPayload } from '@/types/scenario'

interface ScenarioSuitePanelProps {
  projectId: string
}

/** Workflows are member-level (ADR 025): every member, edit rights or not, may create,
 *  edit, duplicate and delete them, so nothing here is gated on `canEditProject`. */
export function ScenarioSuitePanel({ projectId }: ScenarioSuitePanelProps) {
  const { data: suites, isLoading, isError, refetch } = useScenarioSuiteList(projectId)

  const deleteSuite = useDeleteScenarioSuite(projectId)
  const createSuite = useCreateScenarioSuite(projectId)
  const queryClient = useQueryClient()

  const [deletingId, setDeletingId] = useState<string | null>(null)

  const rootRef = useRef<HTMLDivElement>(null)
  const setActiveScenarioSuiteId = useUIStore((s) => s.setActiveScenarioSuiteId)
  const activeScenarioSuiteId = useUIStore((s) => s.activeScenarioSuiteId)
  const scenarioPanelTrigger = useUIStore((s) => s.scenarioPanelTrigger)
  const runActiveScenarioSuiteTrigger = useUIStore((s) => s.runActiveScenarioSuiteTrigger)
  const runScenarioSuiteTargetId = useUIStore((s) => s.runScenarioSuiteTargetId)
  const openScenarioSuiteTrigger = useUIStore((s) => s.openScenarioSuiteTrigger)
  const openTab = useUIStore((s) => s.openTab)
  const setScenarioTabViewMode = useUIStore((s) => s.setScenarioTabViewMode)
  const setPendingScenarioSeed = useUIStore((s) => s.setPendingScenarioSeed)

  // Ctrl/Cmd+Shift+S — bring this section into view in the (potentially long) sidebar.
  useEffect(() => {
    if (scenarioPanelTrigger === 0) return
    rootRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [scenarioPanelTrigger])

  // Ctrl/Cmd+Shift+R — open the target suite's tab in Run view; ScenarioRunView itself
  // watches this same trigger counter (scoped to `runScenarioSuiteTargetId`: the active Workflow
  // tab, else the last pick) to auto-run once its tab is actually mounted and active.
  useEffect(() => {
    if (runActiveScenarioSuiteTrigger === 0) return
    const suite = suites?.find((s) => s.id === runScenarioSuiteTargetId)
    if (!suite) {
      // Nothing to run: retire this press, or it would stay pending and auto-run the next
      // workflow the user happens to open.
      useUIStore.getState().markRunActiveScenarioSuiteTriggerHandled(runActiveScenarioSuiteTrigger)
      return
    }
    openTab({ type: 'scenario', id: suite.id, endpointId: '', projectId })
    setScenarioTabViewMode(suite.id, 'run')
    // eslint-disable-next-line react-hooks/exhaustive-deps -- suites intentionally excluded: re-fires only on trigger bump, not on background refetches
  }, [runActiveScenarioSuiteTrigger, runScenarioSuiteTargetId])

  // Global search "jump to Workflow" — open (but don't auto-run) `activeScenarioSuiteId`'s
  // tab in Run view, if it belongs to this project.
  useEffect(() => {
    if (openScenarioSuiteTrigger === 0) return
    const suite = suites?.find((s) => s.id === activeScenarioSuiteId)
    if (!suite) return
    openTab({ type: 'scenario', id: suite.id, endpointId: '', projectId })
    setScenarioTabViewMode(suite.id, 'run')
    // eslint-disable-next-line react-hooks/exhaustive-deps -- suites intentionally excluded: re-fires only on trigger bump, not on background refetches
  }, [openScenarioSuiteTrigger, activeScenarioSuiteId])

  function handleOpenRun(suite: ScenarioSuite) {
    setActiveScenarioSuiteId(suite.id)
    openTab({ type: 'scenario', id: suite.id, endpointId: '', projectId })
    setScenarioTabViewMode(suite.id, 'run')
  }

  function handleOpenCreate(template?: ScenarioSuiteTemplateKey) {
    // A starter the user has not touched yet is reused, so picking the same one twice does not
    // pile up identical tabs. A tab never mounted has no draft; its waiting seed decides.
    const { openTabs, scenarioDrafts, pendingScenarioSeed } = useUIStore.getState()
    const reusable = openTabs.find((tab) => {
      if (tab.type !== 'scenario' || tab.projectId !== projectId || !suites || suites.some((s) => s.id === tab.id)) return false
      const draft = scenarioDrafts[tab.id]
      if (draft) return isUntouchedNewSuite(draft.form, template)
      const seed = pendingScenarioSeed[tab.id]
      return (seed?.initialTemplate ?? undefined) === template && !seed?.initialName && !seed?.initialEndpoints?.length && !seed?.appendEndpoints?.length
    })
    if (reusable) {
      openTab(reusable)
      setScenarioTabViewMode(reusable.id, 'edit')
      return
    }
    const tabId = crypto.randomUUID()
    if (template) setPendingScenarioSeed(tabId, { initialTemplate: template })
    openTab({ type: 'scenario', id: tabId, endpointId: '', projectId })
    setScenarioTabViewMode(tabId, 'edit')
  }

  function handleOpenEdit(suite: ScenarioSuite) {
    openTab({ type: 'scenario', id: suite.id, endpointId: '', projectId })
    setScenarioTabViewMode(suite.id, 'edit')
  }

  function handleDeleteConfirm(id: string) {
    // Captured before delete so Undo can re-create the same workflow — reversible by a
    // single re-create, so it gets an Undo toast like FolderRow's move-undo
    // (2026-08-20 UX audit P1-5 remainder).
    const suite = suites?.find((s) => s.id === id)
    // The run list, already in the query cache from the confirmation row — no new request.
    const runs: ScenarioRun[] = queryClient.getQueryData<ScenarioRun[]>(scenarioRunsQueryKey(id)) ?? []
    deleteSuite.mutate(id, {
      onSuccess: () => {
        if (!suite) return
        const steps: ScenarioStepPayload[] = suite.steps.map((step) => ({
          endpoint_id: step.endpoint_id,
          label: step.label,
          method: step.method,
          url: step.url,
          headers: step.headers,
          path_params: step.path_params,
          body: step.body,
          assertions: step.assertions,
          extract: step.extract,
          thread_count: step.thread_count,
          delay_ms: step.delay_ms,
          auth_type: step.auth_type,
          auth_config: step.auth_config,
          blocking: step.blocking,
          enabled: step.enabled,
          auth_login_id: step.auth_login_id,
          sort_order: step.sort_order,
        }))
        toast.success(`Deleted "${suite.name}"`, {
          action: {
            label: 'Undo',
            onClick: () =>
              createSuite.mutate({
                name: suite.name,
                description: suite.description,
                thread_count: suite.thread_count,
                delay_ms: suite.delay_ms,
                steps,
              }),
          },
          // Runs are re-created with a fresh id on Undo — the history itself never comes back.
          ...(runs.length > 0 ? { description: 'Run history is not restored' } : {}),
        })
      },
      onSettled: () => setDeletingId(null),
    })
  }

  return (
    <div ref={rootRef} className="flex flex-col">
      {/* Section header */}
      <div className="h-7 px-2 flex items-center justify-between shrink-0 border-t border-border/50 mt-1">
        <span className="flex items-center gap-1 text-xs font-medium text-muted-foreground uppercase tracking-wide">
          <Zap size={11} />
          Workflows
        </span>
        <DropdownMenu>
          <DropdownMenuTrigger
            className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground rounded-sm"
            aria-label="New workflow"
            title="New workflow"
          >
            <Plus size={13} />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-[220px]">
            <DropdownMenuItem onClick={() => handleOpenCreate()} className="text-xs gap-2">
              <FileText size={11} />
              Blank workflow
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            {SCENARIO_SUITE_TEMPLATES.map((template) => (
              <DropdownMenuItem
                key={template.key}
                onClick={() => handleOpenCreate(template.key)}
                className="flex-col items-start gap-0.5 text-xs"
              >
                <span>{template.label}</span>
                <span className="text-[10px] text-muted-foreground">{template.description}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* List */}
      <div className="px-1 space-y-0.5">
        {isLoading && (
          <>
            <Skeleton className="h-6 w-full" />
            <Skeleton className="h-6 w-4/5" />
          </>
        )}

        {isError && (
          <div className="flex items-center gap-1.5 px-2 py-1">
            <p className="text-xs text-muted-foreground">Failed to load workflows.</p>
            <Button variant="outline" size="xs" onClick={() => void refetch()}>
              Retry
            </Button>
          </div>
        )}

        {!isLoading && !isError && suites?.length === 0 && (
          // A first-timer had no reason to know the "+" dropdown above already offers
          // named starter templates (2026-08-24 launch-readiness audit) — surfacing
          // them directly in the empty state. Short words only: each button's tooltip holds
          // what the template builds (UX-empty-states-pattern).
          <div className="px-2 py-1.5 space-y-1.5">
            <p className="text-xs text-muted-foreground">No workflows</p>
            <div className="space-y-0.5">
              {SCENARIO_SUITE_TEMPLATES.map((template) => (
                <button
                  key={template.key}
                  type="button"
                  title={template.description}
                  onClick={() => handleOpenCreate(template.key)}
                  className="w-full rounded-sm px-1.5 py-1 text-left text-xs hover:bg-muted"
                >
                  {template.shortLabel}
                </button>
              ))}
              <button
                type="button"
                title="Start with an empty workflow."
                onClick={() => handleOpenCreate()}
                className="w-full rounded-sm px-1.5 py-1 text-left text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                Blank
              </button>
            </div>
          </div>
        )}

        {!isLoading &&
          !isError &&
          suites?.map((suite) => {
            if (deletingId === suite.id) {
              return (
                <ScenarioSuiteDeleteConfirm
                  key={suite.id}
                  suiteName={suite.name}
                  suiteId={suite.id}
                  isPending={deleteSuite.isPending}
                  onConfirm={() => handleDeleteConfirm(suite.id)}
                  onCancel={() => setDeletingId(null)}
                />
              )
            }
            return (
              <ScenarioSuiteRow
                key={suite.id}
                suite={suite}
                onOpen={() => handleOpenRun(suite)}
                onEdit={() => handleOpenEdit(suite)}
                onDelete={() => setDeletingId(suite.id)}
              />
            )
          })}
      </div>
    </div>
  )
}

// ── ScenarioSuiteRow ────────────────────────────────────────────────────────

interface ScenarioSuiteRowProps {
  suite: ScenarioSuite
  onOpen: () => void
  onEdit: () => void
  onDelete: () => void
}

function ScenarioSuiteRow({ suite, onOpen, onEdit, onDelete }: ScenarioSuiteRowProps) {
  const duplicateSuite = useDuplicateScenarioSuite(suite.project_id)

  return (
    <div
      data-testid="scenario-suite-row"
      className="h-7 px-2 flex items-center gap-1 rounded-sm text-xs group hover:bg-accent hover:text-accent-foreground"
    >
      <button
        type="button"
        className="flex-1 min-w-0 flex items-center text-left rounded-sm cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onClick={onOpen}
        aria-label={`Open workflow ${suite.name}`}
        title="Run or view this workflow"
      >
        <span className="flex-1 truncate font-mono text-foreground" title={suite.name}>{suite.name}</span>
      </button>
      <span className="text-[10px] text-muted-foreground shrink-0">
        {suite.thread_count} thread{suite.thread_count === 1 ? '' : 's'} · {suite.steps.length} step{suite.steps.length === 1 ? '' : 's'}
      </span>
      {/* Same tray as EndpointRow: zero width at rest instead of opacity-0, so the hidden
          actions neither squeeze the name nor take clicks while invisible (UI-01). */}
      <span className="flex shrink-0 overflow-hidden items-center gap-0.5 pl-1 w-0 transition-[width] duration-150 group-hover:w-20 group-focus-within:w-20">
        <button
          className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          onClick={onEdit}
          aria-label={`Edit workflow ${suite.name}`}
          title="Edit"
        >
          <Pencil size={11} />
        </button>
        <button
          className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          onClick={() => duplicateSuite.mutate(suite.id)}
          aria-label={`Duplicate workflow ${suite.name}`}
          title="Duplicate"
          disabled={duplicateSuite.isPending}
        >
          <Copy size={11} />
        </button>
        <button
          className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-red-700 dark:hover:text-red-400 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          onClick={onDelete}
          aria-label={`Delete workflow ${suite.name}`}
          title="Delete"
        >
          <Trash2 size={11} />
        </button>
      </span>
      <ChevronRight
        size={12}
        className="text-muted-foreground group-hover:text-muted-foreground shrink-0 transition-colors"
      />
    </div>
  )
}

// ── ScenarioSuiteDeleteConfirm ──────────────────────────────────────────────

interface ScenarioSuiteDeleteConfirmProps {
  suiteName: string
  suiteId: string
  isPending: boolean
  onConfirm: () => void
  onCancel: () => void
}

function ScenarioSuiteDeleteConfirm({
  suiteName,
  suiteId,
  isPending,
  onConfirm,
  onCancel,
}: ScenarioSuiteDeleteConfirmProps) {
  const { data: runs } = useScenarioRunList(suiteId)
  const runCount = runs?.length ?? 0
  const runLabel = runCount >= 50 ? '50+ runs' : runCount === 1 ? '1 run' : `${runCount} runs`

  return (
    <div
      className="px-2 py-1 flex items-center gap-2 text-xs rounded-sm bg-destructive/10"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !isPending) {
          e.stopPropagation()
          onCancel()
        }
      }}
    >
      <span className="flex-1 text-muted-foreground truncate">
        Delete <span className="text-foreground font-mono">{suiteName}</span>?
      </span>
      {runCount > 0 && (
        <span className="text-[10px] text-muted-foreground shrink-0" title="Its run history is deleted with it" aria-label={`${runLabel} — its run history is deleted with it`}>
          {runLabel}
        </span>
      )}
      <Button
        variant="destructive"
        size="sm"
        className="h-6 px-2 text-[10px]"
        onClick={onConfirm}
        disabled={isPending}
      >
        {isPending ? '…' : 'Delete'}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        className="h-6 px-2 text-[10px]"
        onClick={onCancel}
        disabled={isPending}
        // The confirmation replaces the row's trash button; focus the safe choice so Escape works.
        autoFocus
      >
        Cancel
      </Button>
    </div>
  )
}
