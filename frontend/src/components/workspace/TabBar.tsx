import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import { DndContext, PointerSensor, type Announcements, closestCenter, useSensor, useSensors, type DragEndEvent, type DragStartEvent } from '@dnd-kit/core'
import { SortableContext, horizontalListSortingStrategy, useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ArrowRightLeft, BookOpen, ChevronDown, Columns2, History, Link, ListChecks, Plus, Rows2, Settings, Terminal, X, Zap } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useUIStore } from '@/lib/store'
import { formatBaseUrlHost, getParamsBasePath } from '@/lib/urlUtils'
import { playEffect } from '@/lib/sakuga'
import { copyEndpointLink } from '@/lib/endpointLink'
import { useExecutionStore } from '@/stores/executionStore'
import { MethodBadge } from '@/components/MethodBadge'
import { useEndpointList, endpointListQueryKey } from '@/features/endpoints/queries/useEndpointList'
import { useProjectList } from '@/features/projects/queries/useProjectList'
import { useFolderList } from '@/features/folders/queries/useFolderList'
import { folderListQueryKey } from '@/features/folders/queries/useFolderMutations'
import { ProjectLetter } from '@/features/projects/components/ProjectLetter'
import { canEditProject } from '@/lib/permissions'
import { useScenarioSuiteList, scenarioSuitesQueryKey } from '@/features/scenarios/queries/useScenarioSuiteList'
import { isSavedWorkflowId } from '@/lib/workflowId'
import { useRequestHistoryList } from '@/features/history/queries/useRequestHistory'
import { formatTimestamp } from '@/components/journal/journalUtils'
import { useExampleList } from '@/features/examples/queries/useExampleList'
import { exampleListQueryKey } from '@/features/examples/queries/useExampleMutations'
import { HTTP_METHODS } from '@/lib/constants'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import {
  ContextMenu,
  ContextMenuTrigger,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
} from '@/components/ui/context-menu'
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
import { useUnsavedTabCloseGuard } from '@/hooks/useUnsavedTabCloseGuard'
import { useQueryClient } from '@tanstack/react-query'
import type { WorkspaceTab } from '@/lib/store'
import { paneName, tabsOfPane, type PaneId, type SplitDirection } from '@/lib/splitPanes'
import type { HttpMethod } from '@/types/endpoint'
import type { Endpoint } from '@/types/endpoint'
import type { Folder } from '@/types/folder'
import type { ScenarioSuite } from '@/types/scenario'
import type { EndpointExample } from '@/types/example'
import type { DraftFieldChange } from '@/lib/endpointDraftDiff'
import { hasUnsavedEdits } from '@/hooks/useUnsavedTabCloseGuard'
import { handleTablistKeyDown } from '@/lib/tablistKeys'
import { useScrollActiveTabIntoView } from './useScrollActiveTabIntoView'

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

const EMPTY_DRAFT_CHANGES: DraftFieldChange[] = []

// Auto-save was removed (2026-08-30) in favor of an explicit Save action — this is the
// tab strip's own visibility-of-system-status signal (the standard "dirty tab" dot
// convention every IDE/editor uses), independent of the in-panel SaveStatusIndicator
// (only mounted for the *active* tab) and of StatusDot below (last-response status,
// an orthogonal concern).
//
// The dirty dot lives in the close button's slot (VS Code / Postman convention,
// 2026-10-05 UX audit UX-tabs-unsaved-vs-4xx-dot): a filled dot replaces the × until
// the tab is hovered or keyboard-focused, so "unsaved" never sits next to the
// execution dot as a second same-size dot told apart by hue alone (A11Y-07). The
// state also has a text alternative in the tab's accessible name ("(unsaved
// changes)", `UnsavedTabLabel`), and the close button stays a real button — clicking
// it still goes through the unsaved-close confirmation.
//
// The close button is a sibling of the `role="tab"` element, not inside it (2026-10-11
// UX audit UX-a11y-tab-close-nested, A11Y-06): a tab's children are presentational, and
// Enter on a nested × also reached the tab's own Enter handler and activated the tab it
// was closing. `TabShell` overlays it on the tab's right padding so it still reads as
// part of the tab.
//
// Hovering or focusing the close button surfaces exactly what a Save would submit
// (`draftChanges`, from the same diff engine that drives `isUnsaved` — see
// `lib/endpointDraftDiff.ts`) so a user isn't stuck guessing whether an edit was
// significant before deciding to Save or discard it.
interface TabCloseButtonProps {
  tabId: string
  label: string
  onClose: (id: string) => void
  className: string
  /** Endpoint and Workflow tabs track unsaved edits; other tab types never show the dot. */
  tracksUnsaved?: boolean
}

/** The unsaved state's text alternative; render it inside the tab (or option) it names. */
function UnsavedTabLabel({ tabId }: { tabId: string }) {
  const isUnsaved = useUIStore((s) => s.saveStatus[tabId] === 'unsaved')
  return isUnsaved ? <span className="sr-only">(unsaved changes)</span> : null
}

function TabCloseButton({ tabId, label, onClose, className, tracksUnsaved = false }: TabCloseButtonProps) {
  const isUnsaved = useUIStore((s) => tracksUnsaved && s.saveStatus[tabId] === 'unsaved')
  const changes = useUIStore((s) => s.draftChanges[tabId] ?? EMPTY_DRAFT_CHANGES)
  // A member who can't edit the project is never told these changes will be saved.
  const tabProjectId = useUIStore((s) => s.openTabs.find((t) => t.id === tabId)?.projectId)
  const { data: projects } = useProjectList()
  const tabProject = projects?.find((p) => p.id === tabProjectId)
  // Until the project list loads the tooltip keeps its normal wording rather than flashing view-only.
  const canEdit = !tabProject || canEditProject(tabProject)

  // One button element in both states (the tooltip is only disabled while saved), so a
  // tab turning dirty never swaps the element out from under a click in progress.
  return (
    <Tooltip disabled={!isUnsaved}>
      <TooltipTrigger
        className={cn(className, isUnsaved && 'opacity-100')}
        onClick={(e: MouseEvent) => {
          e.stopPropagation()
          onClose(tabId)
        }}
        // Enter/Space close this tab only — never also activate the tab or option it belongs to.
        // A modified Enter (Ctrl/Cmd+Enter = Send) still bubbles to its document-level shortcut.
        onKeyDown={(e: KeyboardEvent) => {
          if ((e.key === 'Enter' || e.key === ' ') && !e.ctrlKey && !e.metaKey && !e.altKey) e.stopPropagation()
        }}
        aria-label={`Close ${label}`}
        data-tab-close=""
      >
        {isUnsaved ? (
          <>
            <span
              aria-hidden="true"
              data-slot="unsaved-dot"
              className="w-2 h-2 rounded-full bg-amber-700 dark:bg-amber-400 group-hover:hidden group-focus-visible:hidden group-has-focus-visible:hidden"
            />
            <X
              size={10}
              aria-hidden="true"
              className="hidden group-hover:block group-focus-visible:block group-has-focus-visible:block"
            />
          </>
        ) : (
          <X size={10} />
        )}
      </TooltipTrigger>
      <TooltipContent side="bottom" align="start" className="max-w-sm">
        {changes.length === 0 ? (
          <p>{canEdit ? 'Unsaved changes' : 'Unsaved changes (not saved — view only)'}</p>
        ) : (
          <div className="flex flex-col gap-1">
            <p className="font-medium text-foreground">
              {canEdit ? 'Changes to save:' : 'Changes (not saved — view only):'}
            </p>
            <ul className="flex flex-col gap-0.5">
              {changes.map((c) => (
                <li key={c.field} className="text-muted-foreground">
                  <span className="text-foreground font-medium">{c.label}:</span>{' '}
                  <span className="line-through opacity-70">{c.before}</span> → {c.after}
                </li>
              ))}
            </ul>
          </div>
        )}
      </TooltipContent>
    </Tooltip>
  )
}

// Overlaid on the tab's `pr-12` (12px padding + this 24px button + a 12px gap), where the
// nested button used to sit; z-20 keeps it above the active tab's z-10.
const TAB_CLOSE_BUTTON_CLASS = cn(
  'absolute right-3 top-1 z-20 rounded-sm w-6 h-6 flex items-center justify-center',
  'text-muted-foreground hover:text-foreground hover:bg-muted',
  'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100',
  'outline-none focus-visible:ring-2 focus-visible:ring-ring',
)

// What `TabItem` hands the `TabShell` below it: the tab's id (for middle-click close, a double-click
// pin and the sortable node) and the close path the × button uses, so a middle-click shows the same
// unsaved-changes confirm.
const TabShellContext = createContext<{ tabId: string; onClose: (id: string) => void } | null>(null)

/** What a tab shows as its label, read from the strip so announcements say the same words. */
function tabLabel(tabId: string): string {
  const shell = Array.from(document.querySelectorAll<HTMLElement>('[data-tab-id]')).find((el) => el.dataset.tabId === tabId)
  const text = shell?.querySelector('[role="tab"]')?.textContent?.replace(/^\s*,\s*/, '').trim()
  return text ? `tab ${text}` : 'tab'
}

/** The tab's element in the strip, or null while it is not drawn. */
function tabElement(strip: HTMLElement | null, tabId: string | null): HTMLElement | null {
  if (!strip || tabId === null) return null
  return Array.from(strip.querySelectorAll<HTMLElement>('[data-tab-id]')).find((el) => el.dataset.tabId === tabId) ?? null
}

/** A tab scrolled out of the strip plays nothing: its effect would land on the neighbours of the strip. */
function showsInStrip(strip: HTMLElement, tab: HTMLElement): boolean {
  const box = strip.getBoundingClientRect()
  const at = tab.getBoundingClientRect()
  return at.left >= box.left - 1 && at.right <= box.right + 1
}

/** The tab plus its close button as a sibling; `group` lives here so hovering or focusing either shows the ×.
 *  Also the drag-to-reorder node (pointer listeners only — the `role="tab"` inside keeps its own role,
 *  and the arrow keys stay `lib/tablistKeys.ts`'s), the middle-click-to-close target and the
 *  double-click-to-pin target. */
function TabShell({ children, closeButton }: { children: ReactNode; closeButton: ReactNode }) {
  const ctx = useContext(TabShellContext)
  const pinTab = useUIStore((s) => s.pinTab)
  const { listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: ctx?.tabId ?? '', disabled: !ctx })
  const style: CSSProperties = { transform: CSS.Translate.toString(transform), transition }
  return (
    <div
      ref={setNodeRef}
      data-tab-id={ctx?.tabId}
      style={style}
      className={cn('relative flex shrink-0 group', isDragging && 'z-30 opacity-80')}
      {...listeners}
      // Button 1 would start the browser's autoscroll on mousedown.
      onMouseDown={(e) => { if (e.button === 1) e.preventDefault() }}
      onAuxClick={(e) => {
        if (e.button !== 1 || !ctx) return
        e.preventDefault()
        ctx.onClose(ctx.tabId)
      }}
      onDoubleClick={() => { if (ctx) pinTab(ctx.tabId) }}
    >
      {children}
      {closeButton}
    </div>
  )
}

/** A tab from a project other than the sidebar's carries that project's letter; clicking the tab switches the sidebar to it. */
function TabProjectBadge({ projectId }: { projectId: string }) {
  const selectedProjectId = useUIStore((s) => s.selectedProjectId)
  const { data: projects } = useProjectList()
  if (!projectId || !selectedProjectId || projectId === selectedProjectId) return null
  const project = projects?.find((p) => p.id === projectId)
  if (!project) return null
  return (
    <span className="shrink-0 flex" title={project.name} data-testid="tab-project-badge">
      <ProjectLetter project={project} />
      <span className="sr-only">{project.name}:</span>
    </span>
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
    <TabShell
      closeButton={
        <TabCloseButton
          tabId={tab.id}
          label={endpoint?.name ?? endpoint?.path ?? 'tab'}
          onClose={onClose}
          className={cn(TAB_CLOSE_BUTTON_CLASS, isActive && 'opacity-100')} tracksUnsaved
        />
      }
    >
      <div
        role="tab"
        aria-selected={isActive}
        tabIndex={0}
        className={cn(
          'flex items-center gap-2.5 pl-3 pr-12 h-8 cursor-pointer shrink-0 scroll-mx-6',
          'rounded-t-md text-xs select-none transition-colors',
          'outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
          isActive
            ? cn(
                'bg-background text-foreground border border-b-2 -mb-px z-10',
                endpoint ? METHOD_BOTTOM_BORDER[endpoint.method] : 'border-b-border',
                'border-l-border border-r-border border-t-border',
              )
            : 'text-muted-foreground border-r border-border/70 group-hover:bg-muted/40 group-hover:text-muted-foreground',
        )}
        onClick={() => onActivate(tab.id)}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onActivate(tab.id)}
      >
        <TabProjectBadge projectId={tab.projectId} />
        {endpoint ? (
          <>
            <MethodBadge method={endpoint.method} className="w-auto" />
            {endpoint.name ? (
              <span className={cn('max-w-32 truncate', tab.preview && 'italic pr-1')} title={endpoint.name}>{endpoint.name}</span>
            ) : (
              <span className={cn('font-mono max-w-32 truncate', tab.preview && 'italic pr-1')} title={endpoint.path}>{endpoint.path}</span>
            )}
            {tab.preview && <span className="sr-only">, preview</span>}
            <StatusDot tabId={tab.id} />
          </>
        ) : (
          <span className="text-muted-foreground italic">Loading…</span>
        )}
        <UnsavedTabLabel tabId={tab.id} />
      </div>
    </TabShell>
  )
}

// An Example's own tab (opened from the Examples view's Open action). No unsaved dot:
// its edits are a scratch copy that is never saved back to the endpoint.
function useExampleTabInfo(tab: WorkspaceTab) {
  const isExample = tab.type === 'example'
  const { data: endpoints } = useEndpointList(isExample ? tab.projectId : '')
  const { data: examples } = useExampleList(isExample ? tab.endpointId : null)
  const endpoint = isExample ? endpoints?.find((e) => e.id === tab.endpointId) : undefined
  const example = isExample ? examples?.find((e) => e.id === tab.exampleId) : undefined
  const exampleMethod = example?.request_method?.toUpperCase() as HttpMethod | undefined
  const method = exampleMethod && HTTP_METHODS.includes(exampleMethod) ? exampleMethod : endpoint?.method
  return { example, endpoint, method }
}

// A History tab (opened from a History row). No unsaved dot: its edits are a scratch copy
// that is never saved back to the endpoint. The row comes from the endpoint's History list (TanStack cache).
function useHistoryTabInfo(tab: WorkspaceTab) {
  const isHistory = tab.type === 'history'
  const { data: endpoints } = useEndpointList(isHistory ? tab.projectId : '')
  const { data: rows } = useRequestHistoryList(isHistory ? tab.endpointId : null)
  const endpoint = isHistory ? endpoints?.find((e) => e.id === tab.endpointId) : undefined
  // The recording the tab was opened with first: its row may be pruned from the History list by a Send from the tab.
  const recorded = useExecutionStore((st) => (isHistory ? st.recordedEntries[tab.id] : undefined))
  const entry = isHistory ? recorded ?? rows?.find((r) => r.id === tab.historyEntryId) : undefined
  const recordedMethod = entry?.method.toUpperCase() as HttpMethod | undefined
  const method = recordedMethod && HTTP_METHODS.includes(recordedMethod) ? recordedMethod : endpoint?.method
  const name = endpoint ? endpoint.name || endpoint.path : null
  const label = name ? (entry ? `${name} \u00B7 ${formatTimestamp(entry.timestamp)}` : `History of ${name}`) : null
  return { endpoint, entry, method, label }
}

function ExampleTabItem({ tab, isActive, onActivate, onClose }: TabItemProps) {
  const { example, endpoint, method } = useExampleTabInfo(tab)
  const title = example && endpoint ? `Example of ${endpoint.name || endpoint.path}` : undefined

  return (
    <TabShell
      closeButton={
        <TabCloseButton
          tabId={tab.id}
          label={example?.name ?? 'example tab'}
          onClose={onClose}
          className={cn(TAB_CLOSE_BUTTON_CLASS, isActive && 'opacity-100')}
        />
      }
    >
      <div
        role="tab"
        aria-selected={isActive}
        tabIndex={0}
        title={title}
        className={cn(
          'flex items-center gap-2.5 pl-3 pr-12 h-8 cursor-pointer shrink-0 scroll-mx-6',
          'rounded-t-md text-xs select-none transition-colors',
          'outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
          isActive
            ? cn(
                'bg-background text-foreground border border-b-2 -mb-px z-10',
                method ? METHOD_BOTTOM_BORDER[method] : 'border-b-border',
                'border-l-border border-r-border border-t-border',
              )
            : 'text-muted-foreground border-r border-border/70 group-hover:bg-muted/40 group-hover:text-muted-foreground',
        )}
        onClick={() => onActivate(tab.id)}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onActivate(tab.id)}
      >
        <TabProjectBadge projectId={tab.projectId} />
        {example ? (
          <>
            <BookOpen size={11} className="shrink-0 text-muted-foreground" />
            <span className="sr-only">Example: </span>
            {method && <MethodBadge method={method} className="w-auto" />}
            <span className="max-w-32 truncate" title={example.name}>{example.name}</span>
            <StatusDot tabId={tab.id} />
          </>
        ) : (
          <span className="text-muted-foreground italic">Loading…</span>
        )}
      </div>
    </TabShell>
  )
}

function HistoryTabItem({ tab, isActive, onActivate, onClose }: TabItemProps) {
  const { method, label } = useHistoryTabInfo(tab)
  const title = label ?? undefined

  return (
    <TabShell
      closeButton={
        <TabCloseButton
          tabId={tab.id}
          label={label ? `History: ${label}` : 'History tab'}
          onClose={onClose}
          className={cn(TAB_CLOSE_BUTTON_CLASS, isActive && 'opacity-100')}
        />
      }
    >
      <div
        role="tab"
        aria-selected={isActive}
        tabIndex={0}
        title={title}
        className={cn(
          'flex items-center gap-2.5 pl-3 pr-12 h-8 cursor-pointer shrink-0 scroll-mx-6',
          'rounded-t-md text-xs select-none transition-colors',
          'outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
          isActive
            ? cn(
                'bg-background text-foreground border border-b-2 -mb-px z-10',
                method ? METHOD_BOTTOM_BORDER[method] : 'border-b-border',
                'border-l-border border-r-border border-t-border',
              )
            : 'text-muted-foreground border-r border-border/70 group-hover:bg-muted/40 group-hover:text-muted-foreground',
        )}
        onClick={() => onActivate(tab.id)}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onActivate(tab.id)}
      >
        <TabProjectBadge projectId={tab.projectId} />
        {label ? (
          <>
            <History size={11} className="shrink-0 text-muted-foreground" />
            <span className="sr-only">History: </span>
            {method && <MethodBadge method={method} className="w-auto" />}
            <span className="max-w-40 truncate">{label}</span>
            <StatusDot tabId={tab.id} />
          </>
        ) : (
          <span className="text-muted-foreground italic">Loading…</span>
        )}
      </div>
    </TabShell>
  )
}

function ProjectTabItem({ tab, isActive, onActivate, onClose }: TabItemProps) {
  // Several openers pass no label, so the title is always the project's own name; the label (then
  // "Project Settings") only stands in while the project list loads.
  const { data: projects } = useProjectList()
  const title = projects?.find((p) => p.id === tab.projectId)?.name ?? tab.label ?? 'Project Settings'
  return (
    <TabShell
      closeButton={
        <TabCloseButton
          tabId={tab.id}
          label={title}
          onClose={onClose}
          className={cn(TAB_CLOSE_BUTTON_CLASS, isActive && 'opacity-100')}
        />
      }
    >
      <div
        role="tab"
        aria-selected={isActive}
        tabIndex={0}
        className={cn(
          'flex items-center gap-2.5 pl-3 pr-12 h-8 cursor-pointer shrink-0 scroll-mx-6',
          'rounded-t-md text-xs select-none transition-colors',
          'outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
          isActive
            ? 'bg-background text-foreground border border-b-0 border-border -mb-px z-10'
            : 'text-muted-foreground border-r border-border/70 group-hover:bg-muted/40 group-hover:text-muted-foreground',
        )}
        onClick={() => onActivate(tab.id)}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onActivate(tab.id)}
      >
        <TabProjectBadge projectId={tab.projectId} />
        <Settings size={11} className="shrink-0 text-muted-foreground" />
        <span className="max-w-32 truncate" title={title}>{title}</span>
      </div>
    </TabShell>
  )
}

function ScenarioTabItem({ tab, isActive, onActivate, onClose }: TabItemProps) {
  const { data: suites } = useScenarioSuiteList(tab.projectId)
  const suite = suites?.find((s) => s.id === tab.id)
  const closeTab = useUIStore((s) => s.closeTab)
  // A restored saved Workflow tab whose suite is gone (deleted, or in another project) must not
  // linger as a dead "Untitled Workflow" tab: close it once the list has loaded without it. This
  // is ScenarioTabView's guard applied to every open Workflow tab, not only the active one —
  // otherwise a deleted non-active tab survives until clicked. A loading or failed list
  // (suites undefined) deliberately keeps the tab.
  useEffect(() => {
    if (suites !== undefined && suite === undefined && isSavedWorkflowId(tab.id)) {
      closeTab(tab.id, { remember: false })
    }
  }, [suites, suite, tab.id, closeTab])
  // No match yet: this is either a still-loading real suite, or a brand-new unsaved
  // Workflow (a client-only temp uuid — see store.ts's `scenarioDrafts`) — the latter
  // has no name to show until the user types one, so "Untitled Workflow" is the label,
  // not a loading state.
  const label = suite?.name || 'Untitled Workflow'

  return (
    <TabShell
      closeButton={
        <TabCloseButton
          tabId={tab.id}
          label={label}
          onClose={onClose}
          className={cn(TAB_CLOSE_BUTTON_CLASS, isActive && 'opacity-100')} tracksUnsaved
        />
      }
    >
      <div
        role="tab"
        aria-selected={isActive}
        tabIndex={0}
        className={cn(
          'flex items-center gap-2.5 pl-3 pr-12 h-8 cursor-pointer shrink-0 scroll-mx-6',
          'rounded-t-md text-xs select-none transition-colors',
          'outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
          isActive
            ? 'bg-background text-foreground border border-b-0 border-border -mb-px z-10'
            : 'text-muted-foreground border-r border-border/70 group-hover:bg-muted/40 group-hover:text-muted-foreground',
        )}
        onClick={() => onActivate(tab.id)}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onActivate(tab.id)}
      >
        <TabProjectBadge projectId={tab.projectId} />
        <Zap size={11} className="shrink-0 text-muted-foreground" />
        <span className={cn('max-w-32 truncate', !suite && 'italic')} title={label}>{label}</span>
        <UnsavedTabLabel tabId={tab.id} />
      </div>
    </TabShell>
  )
}

// A quick request has no name, so several are told apart by method and address (host and path, no query
// string or credentials). It reads 'Scratchpad' while the address is empty.
function quickRequestInfo(method: HttpMethod | undefined, url: string | undefined) {
  const address = formatBaseUrlHost(getParamsBasePath(url?.trim() ?? '')).replace(/^[^/@]*@/, '')
  return address && method
    ? { address, method, label: `${method} ${address}` }
    : { address: '', method: undefined, label: 'Scratchpad' }
}

function useQuickRequestTabInfo(tabId: string) {
  const method = useUIStore((s) => s.requestDrafts[tabId]?.method)
  const url = useUIStore((s) => s.requestDrafts[tabId]?.url)
  return quickRequestInfo(method, url)
}

function ScratchpadTabItem({ tab, isActive, onActivate, onClose }: TabItemProps) {
  const { address, method, label } = useQuickRequestTabInfo(tab.id)
  return (
    <TabShell
      closeButton={
        <TabCloseButton
          tabId={tab.id}
          label={label}
          onClose={onClose}
          className={cn(TAB_CLOSE_BUTTON_CLASS, isActive && 'opacity-100')}
        />
      }
    >
      <div
        role="tab"
        aria-selected={isActive}
        tabIndex={0}
        className={cn(
          'flex items-center gap-2.5 pl-3 pr-12 h-8 cursor-pointer shrink-0 scroll-mx-6',
          'rounded-t-md text-xs select-none transition-colors',
          'outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
          isActive
            ? 'bg-background text-foreground border border-b-0 border-border -mb-px z-10'
            : 'text-muted-foreground border-r border-border/70 group-hover:bg-muted/40 group-hover:text-muted-foreground',
        )}
        onClick={() => onActivate(tab.id)}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onActivate(tab.id)}
      >
        <Terminal size={11} className="shrink-0 text-muted-foreground" />
        {method ? (
          <>
            <MethodBadge method={method} className="w-auto" />
            <span className="font-mono max-w-32 truncate" title={address}>{address}</span>
          </>
        ) : (
          // pr-1: the italic last letter overhangs its box, and `truncate` clips at the box.
          <span className="italic max-w-32 truncate pr-1">Scratchpad</span>
        )}
      </div>
    </TabShell>
  )
}

/** A folder check is named after its folder as it is now; a project check (no folderId) is named
 *  after the project as it is now, as the header inside the tab is. */
function useFolderCheckLabel(tab: WorkspaceTab): string {
  const { data: folders } = useFolderList(tab.type === 'folder-check' ? tab.projectId : '')
  const { data: projects } = useProjectList()
  if (tab.type === 'folder-check' && tab.folderId === undefined) {
    return projects?.find((p) => p.id === tab.projectId)?.name ?? tab.label ?? 'Project'
  }
  return folders?.find((f) => f.id === tab.folderId)?.name ?? tab.label ?? 'Folder'
}

function FolderCheckTabItem({ tab, isActive, onActivate, onClose }: TabItemProps) {
  const label = useFolderCheckLabel(tab)
  return (
    <TabShell
      closeButton={
        <TabCloseButton
          tabId={tab.id}
          label={label}
          onClose={onClose}
          className={cn(TAB_CLOSE_BUTTON_CLASS, isActive && 'opacity-100')}
        />
      }
    >
      <div
        role="tab"
        aria-selected={isActive}
        tabIndex={0}
        className={cn(
          'flex items-center gap-2.5 pl-3 pr-12 h-8 cursor-pointer shrink-0 scroll-mx-6',
          'rounded-t-md text-xs select-none transition-colors',
          'outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
          isActive
            ? 'bg-background text-foreground border border-b-0 border-border -mb-px z-10'
            : 'text-muted-foreground border-r border-border/70 group-hover:bg-muted/40 group-hover:text-muted-foreground',
        )}
        onClick={() => onActivate(tab.id)}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onActivate(tab.id)}
      >
        <ListChecks size={11} className="shrink-0 text-muted-foreground" />
        <span className="max-w-32 truncate">{label}</span>
      </div>
    </TabShell>
  )
}

// ── Tab right-click menu ─────────────────────────────────────────────────────
// Standard browser-tab-strip affordances: close this tab, close every other tab,
// and close everything to one side — scoped by this tab's position in `openTabs`
// so "Close to the Right/Left" disable themselves at the strip's edges.

interface TabRowProps extends TabItemProps {
  index: number
  totalTabs: number
  onCloseOthers: (id: string) => void
  onCloseToRight: (id: string) => void
  onCloseToLeft: (id: string) => void
  onCloseAll: () => void
  hasClosedTab: boolean
  onReopenClosed: () => void
  onMove: (id: string, delta: -1 | 1) => void
  onKeepOpen: (id: string) => void
  /** Whether the workspace is split into two panes; the menu then moves the tab to the other pane instead of splitting. */
  isSplit: boolean
  /** "Split right/down" needs a second tab to stay behind in the first pane. */
  canSplit: boolean
  onSplit: (id: string, direction: SplitDirection) => void
  onMoveToOtherPane: (id: string) => void
}

function TabItem({
  tab,
  isActive,
  onActivate,
  onClose,
  index,
  totalTabs,
  onCloseOthers,
  onCloseToRight,
  onCloseToLeft,
  onCloseAll,
  hasClosedTab,
  onReopenClosed,
  onMove,
  onKeepOpen,
  isSplit,
  canSplit,
  onSplit,
  onMoveToOtherPane,
}: TabRowProps) {
  let content: ReactNode
  if (tab.type === 'project') {
    content = <ProjectTabItem tab={tab} isActive={isActive} onActivate={onActivate} onClose={onClose} />
  } else if (tab.type === 'scratchpad') {
    content = <ScratchpadTabItem tab={tab} isActive={isActive} onActivate={onActivate} onClose={onClose} />
  } else if (tab.type === 'scenario') {
    content = <ScenarioTabItem tab={tab} isActive={isActive} onActivate={onActivate} onClose={onClose} />
  } else if (tab.type === 'example') {
    content = <ExampleTabItem tab={tab} isActive={isActive} onActivate={onActivate} onClose={onClose} />
  } else if (tab.type === 'folder-check') {
    content = <FolderCheckTabItem tab={tab} isActive={isActive} onActivate={onActivate} onClose={onClose} />
  } else if (tab.type === 'history') {
    content = <HistoryTabItem tab={tab} isActive={isActive} onActivate={onActivate} onClose={onClose} />
  } else {
    content = <EndpointTabItem tab={tab} isActive={isActive} onActivate={onActivate} onClose={onClose} />
  }

  return (
    <ContextMenu>
      {/* `contents` keeps this wrapper out of the flex layout — `TabShell` underneath
          stays the direct flex-item so its own shrink-0 (and horizontal scroll) is unaffected. */}
      <ContextMenuTrigger className="contents">
        <TabShellContext.Provider value={{ tabId: tab.id, onClose }}>{content}</TabShellContext.Provider>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem onClick={() => onClose(tab.id)}>
          <X size={12} className="shrink-0" />
          Close
        </ContextMenuItem>
        <ContextMenuItem disabled={totalTabs <= 1} onClick={() => onCloseOthers(tab.id)}>
          Close Others
        </ContextMenuItem>
        <ContextMenuItem disabled={totalTabs <= 1} onClick={onCloseAll}>
          Close All
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem disabled={index >= totalTabs - 1} onClick={() => onCloseToRight(tab.id)}>
          Close Tabs to the Right
        </ContextMenuItem>
        <ContextMenuItem disabled={index <= 0} onClick={() => onCloseToLeft(tab.id)}>
          Close Tabs to the Left
        </ContextMenuItem>
        {tab.type === 'endpoint' && (
          <ContextMenuItem onClick={() => void copyEndpointLink(tab.projectId, tab.endpointId)}>
            <Link size={12} className="shrink-0" />
            Copy link
          </ContextMenuItem>
        )}
        <ContextMenuSeparator />
        {tab.preview && (
          <ContextMenuItem onClick={() => onKeepOpen(tab.id)}>
            Keep Open
          </ContextMenuItem>
        )}
        <ContextMenuItem disabled={index <= 0} onClick={() => onMove(tab.id, -1)}>
          Move Left
        </ContextMenuItem>
        <ContextMenuItem disabled={index >= totalTabs - 1} onClick={() => onMove(tab.id, 1)}>
          Move Right
        </ContextMenuItem>
        <ContextMenuSeparator />
        {isSplit ? (
          <ContextMenuItem onClick={() => onMoveToOtherPane(tab.id)}>
            <ArrowRightLeft size={12} className="shrink-0" />
            Move to Other Pane
          </ContextMenuItem>
        ) : (
          <>
            <ContextMenuItem disabled={!canSplit} onClick={() => onSplit(tab.id, 'right')}>
              <Columns2 size={12} className="shrink-0" />
              Split Right
            </ContextMenuItem>
            <ContextMenuItem disabled={!canSplit} onClick={() => onSplit(tab.id, 'down')}>
              <Rows2 size={12} className="shrink-0" />
              Split Down
            </ContextMenuItem>
          </>
        )}
        <ContextMenuSeparator />
        <ContextMenuItem disabled={!hasClosedTab} onClick={onReopenClosed}>
          Reopen Closed Tab
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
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
  const exampleInfo = useExampleTabInfo(tab)
  const historyInfo = useHistoryTabInfo(tab)
  const folderCheckLabel = useFolderCheckLabel(tab)
  const quickRequest = useQuickRequestTabInfo(tab.id)

  let icon: ReactNode = null
  let label = 'Loading…'
  if (tab.type === 'project') {
    icon = <Settings size={11} className="shrink-0 text-muted-foreground" />
    label = projectName ?? tab.label ?? 'Project Settings'
  } else if (tab.type === 'scratchpad') {
    icon = quickRequest.method
      ? <MethodBadge method={quickRequest.method} className="w-auto" />
      : <Terminal size={11} className="shrink-0 text-muted-foreground" />
    label = quickRequest.label
  } else if (tab.type === 'scenario') {
    icon = <Zap size={11} className="shrink-0 text-muted-foreground" />
    label = suite?.name || 'Untitled Workflow'
  } else if (tab.type === 'example') {
    icon = <BookOpen size={11} className="shrink-0 text-muted-foreground" />
    if (exampleInfo.example) label = exampleInfo.example.name
  } else if (tab.type === 'folder-check') {
    icon = <ListChecks size={11} className="shrink-0 text-muted-foreground" />
    label = folderCheckLabel
  } else if (tab.type === 'history') {
    icon = <History size={11} className="shrink-0 text-muted-foreground" />
    label = historyInfo.label ?? 'History'
  } else if (endpoint) {
    icon = <MethodBadge method={endpoint.method} className="w-auto" />
    label = endpoint.name || endpoint.path
  }

  // A list item holding two sibling buttons, not a role="option" with a nested × (2026-10-13
  // review UX-a11y-overflow-row-close-nested, A11Y-06) — the same split as the tab strip's TabShell.
  return (
    <li
      className={cn(
        'group flex items-center gap-2 rounded-md pr-2 text-xs',
        'hover:bg-accent hover:text-accent-foreground',
        isActive && 'bg-accent/50',
      )}
    >
      <button
        type="button"
        aria-current={isActive ? 'true' : undefined}
        className="flex flex-1 min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-left cursor-pointer outline-none focus-visible:ring-1 focus-visible:ring-ring"
        onClick={() => onActivate(tab.id)}
      >
        {icon}
        {/* A quick request's method is already in the badge, so its row shows only the address. */}
        <span className="truncate max-w-48" title={label}>{(tab.type === 'scratchpad' && quickRequest.address) || label}</span>
        {projectName && tab.type === 'endpoint' && (
          <span className="text-muted-foreground truncate max-w-24">{projectName}</span>
        )}
        {(tab.type === 'endpoint' || tab.type === 'scenario') && <UnsavedTabLabel tabId={tab.id} />}
      </button>
      <TabCloseButton
        tabId={tab.id}
        label={label}
        onClose={onClose}
        className="shrink-0 rounded-sm w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted outline-none focus-visible:ring-1 focus-visible:ring-ring"
        tracksUnsaved={tab.type === 'endpoint' || tab.type === 'scenario'}
      />
    </li>
  )
}

interface TabOverflowMenuProps {
  openTabs: WorkspaceTab[]
  activeTabId: string | null
  onActivate: (id: string) => void
  /** `focusAfter` takes focus once the tab is gone; without one, the strip's active tab does. */
  onClose: (id: string, focusAfter: HTMLElement | null) => void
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
      if (tab.type === 'scratchpad') {
        const draft = useUIStore.getState().requestDrafts[tab.id]
        return quickRequestInfo(draft?.method, draft?.url).label.toLowerCase().includes(q)
      }
      if (tab.type === 'folder-check') {
        const folder = queryClient.getQueryData<Folder[]>(folderListQueryKey(tab.projectId))?.find((f) => f.id === tab.folderId)
        return `${folder?.name ?? tab.label ?? ''} ${projectNameById.get(tab.projectId) ?? ''}`.toLowerCase().includes(q)
      }
      if (tab.type === 'project') return (projectNameById.get(tab.projectId) ?? tab.label ?? 'project settings').toLowerCase().includes(q)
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
      // An Example tab matches on the example's own name (its row label) as well as its endpoint's.
      const exampleName = tab.type === 'example'
        ? (queryClient.getQueryData<EndpointExample[]>(exampleListQueryKey(tab.endpointId))?.find((e) => e.id === tab.exampleId)?.name ?? '')
        : ''
      const haystack = `${exampleName} ${endpoint?.name ?? ''} ${endpoint?.path ?? ''} ${projectName}`.toLowerCase()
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
            aria-label="Filter open tabs"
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
        <div className="max-h-72 overflow-y-auto p-1">
          {filteredTabs.length === 0 ? (
            <div className="px-2 py-3 text-xs text-muted-foreground text-center">No matching tabs</div>
          ) : (
            <ul aria-label="Open tabs">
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
                  // The closed row's × takes focus with it; the filter box keeps it in the menu.
                  onClose={(id) => onClose(id, filterInputRef.current)}
                />
              ))}
            </ul>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}

// ── Batch unsaved-changes close confirmation ─────────────────────────────────
// Covers "Close others"/"Close all" (2026-08-30 harden pass) — these used to call
// closeTab() directly in a loop, bypassing the single-tab guard below entirely and
// silently discarding every unsaved endpoint tab in the batch with no warning.

interface BatchUnsavedChangesDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  unsavedCount: number
  totalCount: number
  onDiscardAndClose: () => void
}

function BatchUnsavedChangesDialog({
  open,
  onOpenChange,
  unsavedCount,
  totalCount,
  onDiscardAndClose,
}: BatchUnsavedChangesDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Unsaved changes</AlertDialogTitle>
          <AlertDialogDescription>
            {unsavedCount === 1
              ? '1 of the tabs you’re closing has unsaved changes. Closing will discard it.'
              : `${unsavedCount} of the tabs you’re closing have unsaved changes. Closing will discard them.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => onOpenChange(false)}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            onClick={onDiscardAndClose}
          >
            Discard and close {totalCount === 1 ? 'tab' : `${totalCount} tabs`}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

// ── TabBar ────────────────────────────────────────────────────────────────────

/** The pane under a screen point other than `except` (a tab dragged out of its strip), or null. */
function otherPaneAt(x: number, y: number, except: PaneId): PaneId | null {
  if (typeof document.elementsFromPoint !== 'function') return null
  for (const el of document.elementsFromPoint(x, y)) {
    const found = el.closest('[data-pane]')?.getAttribute('data-pane')
    if ((found === 'first' || found === 'second') && found !== except) return found
  }
  return null
}

/** The tab strip. In a split workspace each pane renders its own strip (`pane`) holding that pane's tabs. */
export function TabBar({ pane }: { pane?: PaneId } = {}) {
  const allTabs = useUIStore((s) => s.openTabs)
  const split = useUIStore((s) => s.split)
  const focusedTabId = useUIStore((s) => s.activeTabId)
  const splitTab = useUIStore((s) => s.splitTab)
  const moveTabToPane = useUIStore((s) => s.moveTabToPane)
  const openTabs = useMemo(() => (pane ? tabsOfPane(allTabs, split, pane) : allTabs), [allTabs, split, pane])
  const activeTabId = pane && split ? split.active[pane] : focusedTabId
  const closeTab = useUIStore((s) => s.closeTab)
  const clearDraft = useUIStore((s) => s.clearDraft)
  const discardScenarioDraft = useUIStore((s) => s.discardScenarioDraft)
  const setActiveTab = useUIStore((s) => s.setActiveTab)
  const openScratchpad = useUIStore((s) => s.openScratchpad)
  const setPendingUrlBarFocusTabId = useUIStore((s) => s.setPendingUrlBarFocusTabId)
  const sidebarWidth = useUIStore((s) => s.sidebarWidth)
  const saveStatusByTab = useUIStore((s) => s.saveStatus)
  const reorderTabs = useUIStore((s) => s.reorderTabs)
  const pinTab = useUIStore((s) => s.pinTab)
  const reopenClosedTab = useUIStore((s) => s.reopenClosedTab)
  const hasClosedTab = useUIStore((s) => s.recentlyClosed.length > 0)
  // A small activation distance keeps a plain click (and a double-click) a click.
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))
  const tabIds = useMemo(() => openTabs.map((t) => t.id), [openTabs])
  const handleDragStart = (e: DragStartEvent) => pinTab(String(e.active.id))
  const handleDragEnd = (e: DragEndEvent) => {
    // Dropped on the other pane (its strip or its body): the tab moves there.
    const start = e.activatorEvent as Partial<PointerEvent>
    if (split && pane && typeof start.clientX === 'number' && typeof start.clientY === 'number') {
      const target = otherPaneAt(start.clientX + e.delta.x, start.clientY + e.delta.y, pane)
      if (target) {
        moveTabToPane(String(e.active.id), target)
        return
      }
    }
    if (e.over) reorderTabs(String(e.active.id), String(e.over.id))
  }
  const moveTab = (id: string, delta: -1 | 1) => {
    const neighbour = openTabs[openTabs.findIndex((t) => t.id === id) + delta]
    if (neighbour) reorderTabs(id, neighbour.id)
  }
  // dnd-kit would speak the tab's raw id; name it by what the strip shows instead.
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${tabLabel(String(active.id))}.`,
    onDragOver: ({ active, over }) =>
      over ? `${tabLabel(String(active.id))} is over ${tabLabel(String(over.id))}.` : `${tabLabel(String(active.id))} is no longer over a tab.`,
    onDragEnd: ({ active, over }) =>
      over ? `${tabLabel(String(active.id))} was dropped on ${tabLabel(String(over.id))}.` : `${tabLabel(String(active.id))} was dropped.`,
    onDragCancel: ({ active }) => `Dragging ${tabLabel(String(active.id))} was cancelled.`,
  }

  const scrollRef = useRef<HTMLDivElement>(null)
  useScrollActiveTabIntoView(scrollRef, activeTabId, openTabs.length)

  // The active tab changed between two tabs that were both already open: a click, an arrow key, a
  // shortcut (Alt+Shift+[ ], Ctrl/Cmd+1-9) or a sidebar click on an open endpoint all land here, after
  // the state change. Opening a tab is `tab-open`'s, and the neighbour that takes over after a close
  // is not a switch the user made. The first render has no earlier tab, so a remount replays nothing.
  const lastActiveRef = useRef<{ id: string | null; ids: Set<string> } | null>(null)
  useEffect(() => {
    const last = lastActiveRef.current
    const ids = new Set(tabIds)
    lastActiveRef.current = { id: activeTabId, ids }
    if (!last || last.id === null || activeTabId === null || activeTabId === last.id) return
    if (!last.ids.has(activeTabId) || !last.ids.has(last.id) || !ids.has(last.id)) return
    const strip = scrollRef.current
    const next = tabElement(strip, activeTabId)
    if (strip && next && showsInStrip(strip, next)) {
      void playEffect(next, 'tab-switch', { from: tabElement(strip, last.id) })
    }
  }, [activeTabId, tabIds])

  // A tab id that was not in the previous render is a tab that just opened. The first render has
  // nothing to compare with, so a reload or a remount replays nothing; several tabs opening at once
  // (Reopen, a restore) play one effect, on the tab the user lands on.
  const knownTabIdsRef = useRef<Set<string> | null>(null)
  useEffect(() => {
    const known = knownTabIdsRef.current
    knownTabIdsRef.current = new Set(tabIds)
    if (!known) return
    const fresh = tabIds.filter((id) => !known.has(id))
    if (fresh.length === 0) return
    const landed = useUIStore.getState().activeTabId
    const strip = scrollRef.current
    const opened = tabElement(strip, landed !== null && fresh.includes(landed) ? landed : fresh[0])
    if (strip && opened && showsInStrip(strip, opened)) void playEffect(opened, 'tab-open')
  }, [tabIds])
  const [showLeftFade, setShowLeftFade] = useState(false)
  const [showRightFade, setShowRightFade] = useState(false)

  // Single-tab close confirmation — shared with the Alt+W shortcut via the same hook
  // (2026-08-30 harden pass), so every path that closes one tab checks `saveStatus` the
  // same way.
  // The effect plays while the tab is still in the strip: here for a close that needs no question, and
  // from the guard once Discard or a good Save confirms one (Cancel plays nothing).
  const playTabClose = (id: string) => {
    const strip = scrollRef.current
    const element = tabElement(strip, id)
    if (strip && element && showsInStrip(strip, element)) void playEffect(element, 'tab-close')
  }
  const { requestClose, dialog: singleCloseDialog, pendingCloseId } = useUnsavedTabCloseGuard(playTabClose)

  // Closing a tab from a focused × removes the focused button with it, which used to drop focus
  // to <body> (2026-10-13 review UX-a11y-tab-close-focus-lost). Once the tab is really gone —
  // straight away, or after the unsaved-changes dialog's Discard/Save — focus moves to
  // `focusAfter` if it is still on the page and the strip still overflows (otherwise the overflow
  // menu holding it is about to unmount), else to the newly active tab. A close that didn't start
  // from a focused × (a click that doesn't focus buttons, the context menu) moves nothing, and a
  // close cancelled in the dialog forgets the request so a later close by another route doesn't move focus.
  const focusAfterCloseRef = useRef<{ closedId: string; focusAfter: HTMLElement | null } | null>(null)
  const closeAndKeepFocus = (id: string, focusAfter: HTMLElement | null = null) => {
    // A tab with unsaved edits first asks (the dialog), so its effect waits for the answer.
    const closing = openTabs.find((t) => t.id === id)
    if (closing && !hasUnsavedEdits(closing, saveStatusByTab)) playTabClose(id)
    const fromFocusedClose = document.activeElement?.closest('[data-tab-close]') != null
    focusAfterCloseRef.current = fromFocusedClose ? { closedId: id, focusAfter } : null
    requestClose(id)
  }
  useEffect(() => {
    const pending = focusAfterCloseRef.current
    if (!pending || openTabs.some((t) => t.id === pending.closedId)) return
    focusAfterCloseRef.current = null
    const strip = scrollRef.current
    // Measured here, not read from the fade state: updateFades runs after this effect.
    const stillOverflows = strip !== null && strip.scrollWidth > strip.clientWidth + 1
    const target = pending.focusAfter?.isConnected && stillOverflows
      ? pending.focusAfter
      : strip?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
    target?.focus()
  }, [openTabs])
  useEffect(() => {
    const pending = focusAfterCloseRef.current
    if (pendingCloseId === null && pending && openTabs.some((t) => t.id === pending.closedId)) {
      focusAfterCloseRef.current = null
    }
  }, [pendingCloseId, openTabs])

  // Batch close confirmation for "Close others"/"Close all" — these used to call
  // closeTab() directly in a loop with no guard at all (2026-08-30 harden pass).
  const [pendingCloseBatch, setPendingCloseBatch] = useState<WorkspaceTab[] | null>(null)
  const pendingBatchUnsavedCount = pendingCloseBatch
    ? pendingCloseBatch.filter((t) => hasUnsavedEdits(t, saveStatusByTab)).length
    : 0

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

  // Mouse-wheel horizontal scroll (like a browser tab strip) — a plain vertical wheel
  // gesture scrolls the strip horizontally. Registered as a native, non-passive listener
  // (not React's onWheel) so preventDefault actually suppresses page scroll; React attaches
  // onWheel passively by default, which would make preventDefault a silent no-op. A trackpad's
  // native horizontal swipe (deltaX already dominant) passes through untouched.
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const handleWheel = (e: WheelEvent) => {
      if (e.deltaY === 0 || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return
      el.scrollLeft += e.deltaY
      e.preventDefault()
    }
    el.addEventListener('wheel', handleWheel, { passive: false })
    return () => el.removeEventListener('wheel', handleWheel)
  }, [])

  if (openTabs.length === 0) return null

  const isOverflowing = showLeftFade || showRightFade

  const closeBatch = (targets: WorkspaceTab[]) => {
    const hasUnsaved = targets.some((t) => hasUnsavedEdits(t, saveStatusByTab))
    if (hasUnsaved) {
      setPendingCloseBatch(targets)
      return
    }
    for (const tab of targets) closeTab(tab.id)
  }
  const closeOtherTabs = (keepId: string) => closeBatch(openTabs.filter((t) => t.id !== keepId))
  const closeAllTabs = () => closeBatch(openTabs)
  const closeTabsToRight = (fromId: string) => {
    const idx = openTabs.findIndex((t) => t.id === fromId)
    if (idx === -1) return
    closeBatch(openTabs.slice(idx + 1))
  }
  const closeTabsToLeft = (fromId: string) => {
    const idx = openTabs.findIndex((t) => t.id === fromId)
    if (idx === -1) return
    closeBatch(openTabs.slice(0, idx))
  }

  return (
    <div className="h-9 shrink-0 border-b border-border bg-muted/50 flex items-stretch">
      <div className="relative h-full min-w-0 flex-initial">
        <div
          ref={scrollRef}
          className="h-full flex items-end gap-0.5 px-1.5 overflow-x-auto overflow-y-hidden"
          role="tablist" onKeyDown={handleTablistKeyDown}
          aria-label={pane && split ? `Open endpoints, ${paneName(split.direction, pane)} pane` : 'Open endpoints'}
        >
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            modifiers={[({ transform }) => ({ ...transform, y: 0 })]}
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
            accessibility={{ announcements }}
          >
          <SortableContext items={tabIds} strategy={horizontalListSortingStrategy}>
          {openTabs.map((tab, index) => (
            <TabItem
              key={tab.id}
              tab={tab}
              isActive={activeTabId === tab.id}
              onActivate={setActiveTab}
              onClose={closeAndKeepFocus}
              index={index}
              totalTabs={openTabs.length}
              onCloseOthers={closeOtherTabs}
              onCloseToRight={closeTabsToRight}
              onCloseToLeft={closeTabsToLeft}
              onCloseAll={closeAllTabs}
              hasClosedTab={hasClosedTab}
              onReopenClosed={reopenClosedTab}
              onMove={moveTab}
              onKeepOpen={pinTab}
              isSplit={split !== null}
              canSplit={allTabs.length >= 2}
              onSplit={splitTab}
              onMoveToOtherPane={(id) => moveTabToPane(id, pane === 'second' ? 'first' : 'second')}
            />
          ))}
          </SortableContext>
          </DndContext>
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
      <div className="shrink-0 self-center px-1">
        <Tooltip>
          <TooltipTrigger
            aria-label="New request"
            className="flex h-6 w-6 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => {
              // The cursor lands in the new tab's address field.
              setPendingUrlBarFocusTabId(openScratchpad())
            }}
          >
            <Plus size={14} />
          </TooltipTrigger>
          <TooltipContent side="bottom">New request</TooltipContent>
        </Tooltip>
      </div>
      {isOverflowing && (
        <TabOverflowMenu
          openTabs={openTabs}
          activeTabId={activeTabId}
          onActivate={setActiveTab}
          onClose={closeAndKeepFocus}
          onCloseOthers={closeOtherTabs}
          onCloseAll={closeAllTabs}
        />
      )}
      {singleCloseDialog}
      <BatchUnsavedChangesDialog
        open={pendingCloseBatch !== null}
        onOpenChange={(open) => { if (!open) setPendingCloseBatch(null) }}
        unsavedCount={pendingBatchUnsavedCount}
        totalCount={pendingCloseBatch?.length ?? 0}
        onDiscardAndClose={() => {
          if (!pendingCloseBatch) return
          for (const tab of pendingCloseBatch) {
            if (hasUnsavedEdits(tab, saveStatusByTab)) {
              if (tab.type === 'endpoint') clearDraft(tab.id)
              else discardScenarioDraft(tab.id)
            }
            closeTab(tab.id)
          }
          setPendingCloseBatch(null)
        }}
      />
    </div>
  )
}
