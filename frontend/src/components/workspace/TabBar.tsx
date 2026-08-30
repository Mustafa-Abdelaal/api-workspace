import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, Settings, Terminal, X, Zap } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useUIStore } from '@/lib/store'
import { useExecutionStore } from '@/stores/executionStore'
import { MethodBadge } from '@/components/MethodBadge'
import { useEndpointList, endpointListQueryKey } from '@/features/endpoints/queries/useEndpointList'
import { useProjectList } from '@/features/projects/queries/useProjectList'
import { useScenarioSuiteList, scenarioSuitesQueryKey } from '@/features/scenarios/queries/useScenarioSuiteList'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogAction,
  AlertDialogCancel,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { useSaveEndpointDraft } from '@/hooks/useSaveEndpointDraft'
import { useQueryClient } from '@tanstack/react-query'
import type { WorkspaceTab } from '@/lib/store'
import type { HttpMethod } from '@/types/endpoint'
import type { Endpoint } from '@/types/endpoint'
import type { ScenarioSuite } from '@/types/scenario'

const METHOD_BOTTOM_BORDER: Record<HttpMethod, string> = {
  GET: 'border-b-blue-700 dark:border-b-blue-400',
  POST: 'border-b-green-700 dark:border-b-green-400',
  PUT: 'border-b-yellow-700 dark:border-b-yellow-400',
  PATCH: 'border-b-orange-700 dark:border-b-orange-400',
  DELETE: 'border-b-red-700 dark:border-b-red-400',
}

// ── TabItem ───────────────────────────────────────────────────────────────────
// Each tab subscribes to its own project's endpoint list so it re-renders
// automatically when the endpoint is renamed or updated — no stale snapshot.

interface TabItemProps {
  tab: WorkspaceTab
  isActive: boolean
  onActivate: (id: string) => void
  onClose: (id: string) => void
}

// Auto-save was removed (2026-08-30) in favor of an explicit Save action — this is the
// tab strip's own visibility-of-system-status signal (the standard "dirty tab" dot
// convention every IDE/editor uses), independent of the in-panel SaveStatusIndicator
// (only mounted for the *active* tab) and of StatusDot below (last-response status,
// an orthogonal concern). aria-label is distinct from SaveStatusIndicator's "Unsaved
// changes" so both can be in the DOM at once (this tab's dot + its own active panel)
// without an ambiguous accessible-name collision.
function UnsavedDot({ tabId }: { tabId: string }) {
  const isUnsaved = useUIStore((s) => s.saveStatus[tabId] === 'unsaved')
  if (!isUnsaved) return null
  return (
    <span
      className="w-1.5 h-1.5 rounded-full bg-amber-700 dark:bg-amber-400 shrink-0"
      title="Unsaved changes"
      aria-label="Tab has unsaved changes"
    />
  )
}

function StatusDot({ tabId }: { tabId: string }) {
  const exec = useExecutionStore((s) => s.tabs[tabId])
  if (!exec) return null

  if (exec.status === 'loading') {
    return (
      <span
        className="w-1.5 h-1.5 rounded-full bg-muted-foreground animate-pulse shrink-0"
        title="Request in flight"
        aria-label="Request in flight"
      />
    )
  }
  if (exec.status === 'error') {
    return (
      <span
        className="w-1.5 h-1.5 rounded-full bg-red-500 shrink-0"
        title="Request failed"
        aria-label="Request failed"
      />
    )
  }
  if (exec.response) {
    const s = exec.response.status
    const color = s < 300 ? 'bg-green-500' : s < 400 ? 'bg-blue-400' : s < 500 ? 'bg-yellow-400' : 'bg-red-500'
    return (
      <span
        className={cn('w-1.5 h-1.5 rounded-full shrink-0', color)}
        title={`Last response: ${s}`}
        aria-label={`Last response status ${s}`}
      />
    )
  }
  return null
}

function EndpointTabItem({ tab, isActive, onActivate, onClose }: TabItemProps) {
  const { data: endpoints } = useEndpointList(tab.projectId)
  const endpoint = endpoints?.find((e) => e.id === tab.endpointId)

  return (
    <div
      role="tab"
      aria-selected={isActive}
      tabIndex={0}
      className={cn(
        'flex items-center gap-2.5 px-3 h-8 cursor-pointer shrink-0',
        'rounded-t-md text-xs select-none group transition-colors',
        'outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
        isActive
          ? cn(
              'bg-background text-foreground border border-b-2 -mb-px z-10',
              endpoint ? METHOD_BOTTOM_BORDER[endpoint.method] : 'border-b-border',
              'border-l-border border-r-border border-t-border',
            )
          : 'text-muted-foreground hover:bg-muted/40 hover:text-muted-foreground',
      )}
      onClick={() => onActivate(tab.id)}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onActivate(tab.id)}
    >
      {endpoint ? (
        <>
          <MethodBadge method={endpoint.method} className="w-auto" />
          {endpoint.name ? (
            <span className="max-w-32 truncate">{endpoint.name}</span>
          ) : (
            <span className="font-mono max-w-32 truncate">{endpoint.path}</span>
          )}
          <UnsavedDot tabId={tab.id} />
          <StatusDot tabId={tab.id} />
        </>
      ) : (
        <span className="text-muted-foreground italic">Loading…</span>
      )}
      <button
        className={cn(
          'ml-1 shrink-0 rounded-sm w-6 h-6 flex items-center justify-center',
          'text-muted-foreground hover:text-foreground hover:bg-muted',
          'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100',
          'outline-none focus-visible:ring-2 focus-visible:ring-ring',
          isActive && 'opacity-100',
        )}
        onClick={(e) => {
          e.stopPropagation()
          onClose(tab.id)
        }}
        aria-label={`Close ${endpoint?.name ?? endpoint?.path ?? 'tab'}`}
      >
        <X size={10} />
      </button>
    </div>
  )
}

function ProjectTabItem({ tab, isActive, onActivate, onClose }: TabItemProps) {
  return (
    <div
      role="tab"
      aria-selected={isActive}
      tabIndex={0}
      className={cn(
        'flex items-center gap-2.5 px-3 h-8 cursor-pointer shrink-0',
        'rounded-t-md text-xs select-none group transition-colors',
        'outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
        isActive
          ? 'bg-background text-foreground border border-b-0 border-border -mb-px z-10'
          : 'text-muted-foreground hover:bg-muted/40 hover:text-muted-foreground',
      )}
      onClick={() => onActivate(tab.id)}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onActivate(tab.id)}
    >
      <Settings size={11} className="shrink-0 text-muted-foreground" />
      <span className="max-w-32 truncate">{tab.label ?? 'Project Settings'}</span>
      <button
        className={cn(
          'ml-1 shrink-0 rounded-sm w-6 h-6 flex items-center justify-center',
          'text-muted-foreground hover:text-foreground hover:bg-muted',
          'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100',
          'outline-none focus-visible:ring-2 focus-visible:ring-ring',
          isActive && 'opacity-100',
        )}
        onClick={(e) => {
          e.stopPropagation()
          onClose(tab.id)
        }}
        aria-label={`Close ${tab.label ?? 'Project Settings'}`}
      >
        <X size={10} />
      </button>
    </div>
  )
}

function ScenarioTabItem({ tab, isActive, onActivate, onClose }: TabItemProps) {
  const { data: suites } = useScenarioSuiteList(tab.projectId)
  const suite = suites?.find((s) => s.id === tab.id)
  // No match yet: this is either a still-loading real suite, or a brand-new unsaved
  // Workflow (a client-only temp uuid — see store.ts's `scenarioDrafts`) — the latter
  // has no name to show until the user types one, so "Untitled Workflow" is the label,
  // not a loading state.
  const label = suite?.name || 'Untitled Workflow'

  return (
    <div
      role="tab"
      aria-selected={isActive}
      tabIndex={0}
      className={cn(
        'flex items-center gap-2.5 px-3 h-8 cursor-pointer shrink-0',
        'rounded-t-md text-xs select-none group transition-colors',
        'outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
        isActive
          ? 'bg-background text-foreground border border-b-0 border-border -mb-px z-10'
          : 'text-muted-foreground hover:bg-muted/40 hover:text-muted-foreground',
      )}
      onClick={() => onActivate(tab.id)}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onActivate(tab.id)}
    >
      <Zap size={11} className="shrink-0 text-muted-foreground" />
      <span className={cn('max-w-32 truncate', !suite && 'italic')}>{label}</span>
      <button
        className={cn(
          'ml-1 shrink-0 rounded-sm w-6 h-6 flex items-center justify-center',
          'text-muted-foreground hover:text-foreground hover:bg-muted',
          'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100',
          'outline-none focus-visible:ring-2 focus-visible:ring-ring',
          isActive && 'opacity-100',
        )}
        onClick={(e) => {
          e.stopPropagation()
          onClose(tab.id)
        }}
        aria-label={`Close ${label}`}
      >
        <X size={10} />
      </button>
    </div>
  )
}

function ScratchpadTabItem({ tab, isActive, onActivate, onClose }: TabItemProps) {
  return (
    <div
      role="tab"
      aria-selected={isActive}
      tabIndex={0}
      className={cn(
        'flex items-center gap-2.5 px-3 h-8 cursor-pointer shrink-0',
        'rounded-t-md text-xs select-none group transition-colors',
        'outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
        isActive
          ? 'bg-background text-foreground border border-b-0 border-border -mb-px z-10'
          : 'text-muted-foreground hover:bg-muted/40 hover:text-muted-foreground',
      )}
      onClick={() => onActivate(tab.id)}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onActivate(tab.id)}
    >
      <Terminal size={11} className="shrink-0 text-muted-foreground" />
      <span className="italic max-w-32 truncate">Scratchpad</span>
      <button
        className={cn(
          'ml-1 shrink-0 rounded-sm w-6 h-6 flex items-center justify-center',
          'text-muted-foreground hover:text-foreground hover:bg-muted',
          'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100',
          'outline-none focus-visible:ring-2 focus-visible:ring-ring',
          isActive && 'opacity-100',
        )}
        onClick={(e) => { e.stopPropagation(); onClose(tab.id) }}
        aria-label="Close Scratchpad"
      >
        <X size={10} />
      </button>
    </div>
  )
}

function TabItem({ tab, isActive, onActivate, onClose }: TabItemProps) {
  if (tab.type === 'project') {
    return <ProjectTabItem tab={tab} isActive={isActive} onActivate={onActivate} onClose={onClose} />
  }
  if (tab.type === 'scratchpad') {
    return <ScratchpadTabItem tab={tab} isActive={isActive} onActivate={onActivate} onClose={onClose} />
  }
  if (tab.type === 'scenario') {
    return <ScenarioTabItem tab={tab} isActive={isActive} onActivate={onActivate} onClose={onClose} />
  }
  return <EndpointTabItem tab={tab} isActive={isActive} onActivate={onActivate} onClose={onClose} />
}

// ── Tab overflow menu ─────────────────────────────────────────────────────────
// Surfaced only when tabs are actually overflowing (2026-08-20 UX audit P1-3) —
// horizontal scroll-fade was the only affordance for reaching an off-screen tab,
// with no dropdown, search, or "close others"/"close all" anywhere.

interface OverflowRowProps {
  tab: WorkspaceTab
  isActive: boolean
  projectName: string | undefined
  onActivate: (id: string) => void
  onClose: (id: string) => void
}

function OverflowTabRow({ tab, isActive, projectName, onActivate, onClose }: OverflowRowProps) {
  const { data: endpoints } = useEndpointList(tab.type === 'endpoint' ? tab.projectId : '')
  const endpoint = tab.type === 'endpoint' ? endpoints?.find((e) => e.id === tab.endpointId) : undefined
  const { data: suites } = useScenarioSuiteList(tab.type === 'scenario' ? tab.projectId : '')
  const suite = tab.type === 'scenario' ? suites?.find((s) => s.id === tab.id) : undefined

  let icon: ReactNode = null
  let label = 'Loading…'
  if (tab.type === 'project') {
    icon = <Settings size={11} className="shrink-0 text-muted-foreground" />
    label = tab.label ?? 'Project Settings'
  } else if (tab.type === 'scratchpad') {
    icon = <Terminal size={11} className="shrink-0 text-muted-foreground" />
    label = 'Scratchpad'
  } else if (tab.type === 'scenario') {
    icon = <Zap size={11} className="shrink-0 text-muted-foreground" />
    label = suite?.name || 'Untitled Workflow'
  } else if (endpoint) {
    icon = <MethodBadge method={endpoint.method} className="w-auto" />
    label = endpoint.name || endpoint.path
  }

  return (
    <div
      role="option"
      aria-selected={isActive}
      tabIndex={0}
      className={cn(
        'flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-xs cursor-pointer',
        'hover:bg-accent hover:text-accent-foreground outline-none focus-visible:ring-1 focus-visible:ring-ring',
        isActive && 'bg-accent/50',
      )}
      onClick={() => onActivate(tab.id)}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onActivate(tab.id)}
    >
      <span className="flex items-center gap-2 min-w-0">
        {icon}
        <span className="truncate max-w-48">{label}</span>
        {tab.type === 'endpoint' && <UnsavedDot tabId={tab.id} />}
        {projectName && tab.type === 'endpoint' && (
          <span className="text-muted-foreground truncate max-w-24">{projectName}</span>
        )}
      </span>
      <button
        className="shrink-0 rounded-sm w-5 h-5 flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted"
        onClick={(e) => {
          e.stopPropagation()
          onClose(tab.id)
        }}
        aria-label={`Close ${label}`}
      >
        <X size={10} />
      </button>
    </div>
  )
}

interface TabOverflowMenuProps {
  openTabs: WorkspaceTab[]
  activeTabId: string | null
  onActivate: (id: string) => void
  onClose: (id: string) => void
  onCloseOthers: (keepId: string) => void
  onCloseAll: () => void
}

function TabOverflowMenu({
  openTabs,
  activeTabId,
  onActivate,
  onClose,
  onCloseOthers,
  onCloseAll,
}: TabOverflowMenuProps) {
  const [open, setOpen] = useState(false)
  const [filter, setFilter] = useState('')
  const { data: projects } = useProjectList()
  const queryClient = useQueryClient()
  const filterInputRef = useRef<HTMLInputElement>(null)

  const projectNameById = useMemo(() => {
    const map = new Map<string, string>()
    for (const p of projects ?? []) map.set(p.id, p.name)
    return map
  }, [projects])

  const filteredTabs = useMemo(() => {
    const q = filter.trim().toLowerCase()
    if (!q) return openTabs
    return openTabs.filter((tab) => {
      if (tab.type === 'scratchpad') return 'scratchpad'.includes(q)
      if (tab.type === 'project') return (tab.label ?? 'project settings').toLowerCase().includes(q)
      if (tab.type === 'scenario') {
        const cachedSuites = queryClient.getQueryData<ScenarioSuite[]>(scenarioSuitesQueryKey(tab.projectId))
        const suite = cachedSuites?.find((s) => s.id === tab.id)
        const projectName = projectNameById.get(tab.projectId) ?? ''
        const haystack = `${suite?.name ?? 'untitled workflow'} ${projectName}`.toLowerCase()
        return haystack.includes(q)
      }
      const cached = queryClient.getQueryData<Endpoint[]>(endpointListQueryKey(tab.projectId))
      const endpoint = cached?.find((e) => e.id === tab.endpointId)
      const projectName = projectNameById.get(tab.projectId) ?? ''
      const haystack = `${endpoint?.name ?? ''} ${endpoint?.path ?? ''} ${projectName}`.toLowerCase()
      return haystack.includes(q)
    })
  }, [filter, openTabs, queryClient, projectNameById])

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setFilter('')
      }}
    >
      <PopoverTrigger
        className={cn(
          'shrink-0 h-7 px-1.5 flex items-center gap-0.5 rounded-md self-center mr-1',
          'text-muted-foreground hover:text-foreground hover:bg-muted',
          'outline-none focus-visible:ring-2 focus-visible:ring-ring',
        )}
        aria-label={`${openTabs.length} open tabs — show all`}
        title="Show all open tabs"
      >
        <ChevronDown size={12} />
        <span className="text-[10px] tabular-nums">{openTabs.length}</span>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 p-0" initialFocus={filterInputRef}>
        <div className="p-1">
          <input
            ref={filterInputRef}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter open tabs…"
            className="w-full h-7 px-2 rounded-md border border-border bg-transparent text-xs outline-none focus-visible:ring-1 focus-visible:ring-ring"
          />
        </div>
        <div className="flex items-center gap-2 px-2 py-1">
          <button
            className="text-[11px] text-muted-foreground hover:text-foreground disabled:opacity-40"
            disabled={!activeTabId || openTabs.length <= 1}
            onClick={() => {
              if (activeTabId) onCloseOthers(activeTabId)
              setOpen(false)
            }}
          >
            Close others
          </button>
          <button
            className="text-[11px] text-muted-foreground hover:text-foreground"
            onClick={() => {
              onCloseAll()
              setOpen(false)
            }}
          >
            Close all
          </button>
        </div>
        <div className="-mx-1 my-1 h-px bg-border" />
        <div className="max-h-72 overflow-y-auto p-1" role="listbox" aria-label="Open tabs">
          {filteredTabs.length === 0 && (
            <div className="px-2 py-3 text-xs text-muted-foreground text-center">No matching tabs</div>
          )}
          {filteredTabs.map((tab) => (
            <OverflowTabRow
              key={tab.id}
              tab={tab}
              isActive={tab.id === activeTabId}
              projectName={projectNameById.get(tab.projectId)}
              onActivate={(id) => {
                onActivate(id)
                setOpen(false)
              }}
              onClose={onClose}
            />
          ))}
        </div>
      </PopoverContent>
    </Popover>
  )
}

// ── Unsaved-changes close confirmation ───────────────────────────────────────
// Auto-save was removed (2026-08-30) in favor of an explicit Save action — closing
// an endpoint tab that still has unsaved edits (`saveStatus: 'unsaved'`) now asks
// before the edits are lost, instead of silently discarding them.

interface UnsavedChangesDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  endpointLabel: string
  isSaving: boolean
  onSave: () => void
  onDiscard: () => void
}

function UnsavedChangesDialog({
  open,
  onOpenChange,
  endpointLabel,
  isSaving,
  onSave,
  onDiscard,
}: UnsavedChangesDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Unsaved changes</AlertDialogTitle>
          <AlertDialogDescription>
            &ldquo;{endpointLabel}&rdquo; has unsaved changes. Save them before closing, or discard them?
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => onOpenChange(false)}>Cancel</AlertDialogCancel>
          <Button
            variant="outline"
            className="h-8 text-xs border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
            onClick={onDiscard}
          >
            Discard changes
          </Button>
          <AlertDialogAction onClick={onSave} disabled={isSaving}>
            {isSaving ? 'Saving…' : 'Save and close'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

// ── TabBar ────────────────────────────────────────────────────────────────────

export function TabBar() {
  const openTabs = useUIStore((s) => s.openTabs)
  const activeTabId = useUIStore((s) => s.activeTabId)
  const closeTab = useUIStore((s) => s.closeTab)
  const clearDraft = useUIStore((s) => s.clearDraft)
  const setActiveTab = useUIStore((s) => s.setActiveTab)
  const sidebarWidth = useUIStore((s) => s.sidebarWidth)
  const saveStatusByTab = useUIStore((s) => s.saveStatus)

  const scrollRef = useRef<HTMLDivElement>(null)
  const [showLeftFade, setShowLeftFade] = useState(false)
  const [showRightFade, setShowRightFade] = useState(false)

  // Single shared confirmation for closing an endpoint tab with unsaved changes —
  // set by requestClose below, from either the inline tab strip or the overflow
  // menu's per-row close button (2026-08-30, "disable auto-save" follow-up).
  const [pendingClose, setPendingClose] = useState<WorkspaceTab | null>(null)
  const { data: pendingCloseEndpoints } = useEndpointList(
    pendingClose?.type === 'endpoint' ? pendingClose.projectId : '',
  )
  const pendingCloseEndpoint = pendingClose?.type === 'endpoint'
    ? pendingCloseEndpoints?.find((e) => e.id === pendingClose.endpointId)
    : undefined
  const { save: savePendingClose, isSaving: isSavingPendingClose } = useSaveEndpointDraft(
    pendingClose?.id ?? '',
    pendingClose?.projectId ?? '',
    pendingCloseEndpoint,
  )

  const updateFades = useCallback(() => {
    const el = scrollRef.current
    if (!el) return
    setShowLeftFade(el.scrollLeft > 0)
    setShowRightFade(el.scrollLeft + el.clientWidth < el.scrollWidth - 1)
  }, [])

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    updateFades()
    el.addEventListener('scroll', updateFades)
    window.addEventListener('resize', updateFades)
    return () => {
      el.removeEventListener('scroll', updateFades)
      window.removeEventListener('resize', updateFades)
    }
  }, [updateFades, openTabs.length, sidebarWidth])

  if (openTabs.length === 0) return null

  const isOverflowing = showLeftFade || showRightFade

  // Endpoint tabs only — method/path/params/headers/auth are the only fields a manual
  // Save persists, so this is the only tab type that can have `saveStatus: 'unsaved'`.
  function requestClose(id: string) {
    const tab = openTabs.find((t) => t.id === id)
    if (tab?.type === 'endpoint' && saveStatusByTab[id] === 'unsaved') {
      setPendingClose(tab)
      return
    }
    closeTab(id)
  }

  const closeOtherTabs = (keepId: string) => {
    for (const tab of openTabs) if (tab.id !== keepId) closeTab(tab.id)
  }
  const closeAllTabs = () => {
    for (const tab of openTabs) closeTab(tab.id)
  }

  return (
    <div className="h-9 shrink-0 border-b border-border bg-muted/20 flex items-stretch">
      <div className="relative h-full min-w-0 flex-1">
        <div
          ref={scrollRef}
          className="h-full flex items-end gap-0.5 px-1.5 overflow-x-auto overflow-y-hidden"
          role="tablist"
          aria-label="Open endpoints"
        >
          {openTabs.map((tab) => (
            <TabItem
              key={tab.id}
              tab={tab}
              isActive={activeTabId === tab.id}
              onActivate={setActiveTab}
              onClose={requestClose}
            />
          ))}
        </div>
        {showLeftFade && (
          <div
            aria-hidden
            data-testid="tab-bar-fade-left"
            className="pointer-events-none absolute inset-y-0 left-0 w-6 bg-gradient-to-r from-muted/80 to-transparent dark:from-background/90"
          />
        )}
        {showRightFade && (
          <div
            aria-hidden
            data-testid="tab-bar-fade-right"
            className="pointer-events-none absolute inset-y-0 right-0 w-6 bg-gradient-to-l from-muted/80 to-transparent dark:from-background/90"
          />
        )}
      </div>
      {isOverflowing && (
        <TabOverflowMenu
          openTabs={openTabs}
          activeTabId={activeTabId}
          onActivate={setActiveTab}
          onClose={requestClose}
          onCloseOthers={closeOtherTabs}
          onCloseAll={closeAllTabs}
        />
      )}
      <UnsavedChangesDialog
        open={pendingClose !== null}
        onOpenChange={(open) => { if (!open) setPendingClose(null) }}
        endpointLabel={pendingCloseEndpoint?.name || pendingCloseEndpoint?.path || 'This endpoint'}
        isSaving={isSavingPendingClose}
        onSave={() => {
          if (!pendingClose) return
          savePendingClose((ok) => {
            if (ok) {
              closeTab(pendingClose.id)
              setPendingClose(null)
            }
          })
        }}
        onDiscard={() => {
          if (!pendingClose) return
          clearDraft(pendingClose.id)
          closeTab(pendingClose.id)
          setPendingClose(null)
        }}
      />
    </div>
  )
}
