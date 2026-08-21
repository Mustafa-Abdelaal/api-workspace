import { useState, useRef, useEffect } from 'react'
import { Zap, Plus, Pencil, Copy, Trash2, ChevronRight, FileText } from 'lucide-react'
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
import { useDeleteScenarioSuite, useDuplicateScenarioSuite } from '@/features/scenarios/queries/useScenarioSuiteMutations'
import { ScenarioSuiteFormModal } from './ScenarioSuiteFormModal'
import { ScenarioRunResultsPanel } from './ScenarioRunResultsPanel'
import { useUIStore } from '@/lib/store'
import { SCENARIO_SUITE_TEMPLATES, type ScenarioSuiteTemplateKey } from '@/lib/stepDraft'
import type { ScenarioSuite } from '@/types/scenario'

interface ScenarioSuitePanelProps {
  projectId: string
  canEdit: boolean
}

export function ScenarioSuitePanel({ projectId, canEdit }: ScenarioSuitePanelProps) {
  const { data: suites, isLoading, isError } = useScenarioSuiteList(projectId)

  const deleteSuite = useDeleteScenarioSuite(projectId)

  const [isFormOpen, setIsFormOpen] = useState(false)
  const [editingSuite, setEditingSuite] = useState<ScenarioSuite | null>(null)
  const [createTemplate, setCreateTemplate] = useState<ScenarioSuiteTemplateKey | undefined>(undefined)
  const [runningSuite, setRunningSuite] = useState<ScenarioSuite | null>(null)
  const [autoRunSignal, setAutoRunSignal] = useState<number | undefined>(undefined)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const rootRef = useRef<HTMLDivElement>(null)
  const setActiveScenarioSuiteId = useUIStore((s) => s.setActiveScenarioSuiteId)
  const activeScenarioSuiteId = useUIStore((s) => s.activeScenarioSuiteId)
  const scenarioPanelTrigger = useUIStore((s) => s.scenarioPanelTrigger)
  const runActiveScenarioSuiteTrigger = useUIStore((s) => s.runActiveScenarioSuiteTrigger)
  const openScenarioSuiteTrigger = useUIStore((s) => s.openScenarioSuiteTrigger)

  // Ctrl/Cmd+Shift+S — bring this section into view in the (potentially long) sidebar.
  useEffect(() => {
    if (scenarioPanelTrigger === 0) return
    rootRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [scenarioPanelTrigger])

  // Ctrl/Cmd+Shift+R — open + auto-run the active suite, if it belongs to this project.
  useEffect(() => {
    if (runActiveScenarioSuiteTrigger === 0) return
    const suite = suites?.find((s) => s.id === activeScenarioSuiteId)
    if (!suite) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- synchronizing to an external keyboard-shortcut trigger, not a render-driven derivation
    setRunningSuite(suite)
    setAutoRunSignal(runActiveScenarioSuiteTrigger)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- suites intentionally excluded: re-fires only on trigger bump, not on background refetches
  }, [runActiveScenarioSuiteTrigger, activeScenarioSuiteId])

  // Global search "jump to Workflow" — open (but don't auto-run) `activeScenarioSuiteId`'s
  // run/view dialog, if it belongs to this project.
  useEffect(() => {
    if (openScenarioSuiteTrigger === 0) return
    const suite = suites?.find((s) => s.id === activeScenarioSuiteId)
    if (!suite) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- synchronizing to an external cross-panel navigation trigger, not a render-driven derivation
    setRunningSuite(suite)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- suites intentionally excluded: re-fires only on trigger bump, not on background refetches
  }, [openScenarioSuiteTrigger, activeScenarioSuiteId])

  function handleOpenRun(suite: ScenarioSuite) {
    setActiveScenarioSuiteId(suite.id)
    setAutoRunSignal(undefined)
    setRunningSuite(suite)
  }

  function handleOpenCreate(template?: ScenarioSuiteTemplateKey) {
    setEditingSuite(null)
    setCreateTemplate(template)
    setIsFormOpen(true)
  }

  function handleOpenEdit(suite: ScenarioSuite) {
    setEditingSuite(suite)
    setIsFormOpen(true)
  }

  function handleDeleteConfirm(id: string) {
    deleteSuite.mutate(id, {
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
        {canEdit && (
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
        )}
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
          <p className="px-2 py-1 text-xs text-muted-foreground">Failed to load workflows.</p>
        )}

        {!isLoading && !isError && suites?.length === 0 && (
          <p className="px-2 py-1 text-xs text-muted-foreground">No workflows yet.</p>
        )}

        {!isLoading &&
          !isError &&
          suites?.map((suite) => {
            if (deletingId === suite.id) {
              return (
                <ScenarioSuiteDeleteConfirm
                  key={suite.id}
                  suiteName={suite.name}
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
                canEdit={canEdit}
                onOpen={() => handleOpenRun(suite)}
                onEdit={() => handleOpenEdit(suite)}
                onDelete={() => setDeletingId(suite.id)}
              />
            )
          })}
      </div>

      {/* Create/edit modal — list auto-updates via TanStack Query cache invalidation. */}
      <ScenarioSuiteFormModal
        projectId={projectId}
        suite={editingSuite ?? undefined}
        open={isFormOpen}
        onOpenChange={setIsFormOpen}
        initialTemplate={editingSuite ? undefined : createTemplate}
      />

      {/* Run results dialog */}
      {runningSuite && (
        <ScenarioRunResultsPanel
          suite={suites?.find((s) => s.id === runningSuite.id) ?? runningSuite}
          open={!!runningSuite}
          onOpenChange={(open) => { if (!open) { setRunningSuite(null); setAutoRunSignal(undefined) } }}
          autoRunSignal={autoRunSignal}
        />
      )}
    </div>
  )
}

// ── ScenarioSuiteRow ────────────────────────────────────────────────────────

interface ScenarioSuiteRowProps {
  suite: ScenarioSuite
  canEdit: boolean
  onOpen: () => void
  onEdit: () => void
  onDelete: () => void
}

function ScenarioSuiteRow({ suite, canEdit, onOpen, onEdit, onDelete }: ScenarioSuiteRowProps) {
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
        <span className="flex-1 truncate font-mono text-foreground/90">{suite.name}</span>
      </button>
      <span className="text-[10px] text-muted-foreground shrink-0">
        {suite.thread_count}× · {suite.steps.length} step{suite.steps.length === 1 ? '' : 's'}
      </span>
      {canEdit && (
        <span className="opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity flex items-center gap-0.5 shrink-0">
          <button
            className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground rounded-sm"
            onClick={onEdit}
            aria-label={`Edit workflow ${suite.name}`}
          >
            <Pencil size={11} />
          </button>
          <button
            className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground rounded-sm"
            onClick={() => duplicateSuite.mutate(suite.id)}
            aria-label={`Duplicate workflow ${suite.name}`}
            title="Duplicate"
            disabled={duplicateSuite.isPending}
          >
            <Copy size={11} />
          </button>
          <button
            className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-red-700 dark:hover:text-red-400 rounded-sm"
            onClick={onDelete}
            aria-label={`Delete workflow ${suite.name}`}
          >
            <Trash2 size={11} />
          </button>
        </span>
      )}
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
  isPending: boolean
  onConfirm: () => void
  onCancel: () => void
}

function ScenarioSuiteDeleteConfirm({
  suiteName,
  isPending,
  onConfirm,
  onCancel,
}: ScenarioSuiteDeleteConfirmProps) {
  return (
    <div className="px-2 py-1 flex items-center gap-2 text-xs rounded-sm bg-destructive/10">
      <span className="flex-1 text-muted-foreground truncate">
        Delete <span className="text-foreground font-mono">{suiteName}</span>?
      </span>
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
      >
        Cancel
      </Button>
    </div>
  )
}
