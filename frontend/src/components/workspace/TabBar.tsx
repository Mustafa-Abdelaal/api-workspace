import { useCallback, useEffect, useRef, useState } from 'react'
import { Settings, Terminal, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useUIStore } from '@/lib/store'
import { useExecutionStore } from '@/stores/executionStore'
import { MethodBadge } from '@/components/MethodBadge'
import { useEndpointList } from '@/features/endpoints/queries/useEndpointList'
import { useUpdateEndpoint } from '@/features/endpoints/queries/useEndpointMutations'
import type { WorkspaceTab } from '@/lib/store'
import type { HttpMethod } from '@/types/endpoint'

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
  const draft = useUIStore((s) => s.requestDrafts[tab.id])
  const updateEndpoint = useUpdateEndpoint(tab.projectId)
  const isDirty = !!endpoint && !!draft &&
    (draft.url !== endpoint.path || draft.method !== endpoint.method)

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
          {isDirty && (
            <button
              className="group/unsaved w-6 h-6 shrink-0 flex items-center justify-center rounded-full"
              title="Unsaved endpoint changes — click to save (⌘S / Ctrl+S)"
              onClick={(e) => {
                e.stopPropagation()
                updateEndpoint.mutate({ id: tab.endpointId!, payload: { method: draft.method, path: draft.url } })
              }}
              aria-label="Save unsaved endpoint changes"
            >
              <span
                aria-hidden="true"
                className="w-1.5 h-1.5 rounded-full border border-amber-700 dark:border-amber-400 group-hover/unsaved:bg-amber-400/30 transition-colors"
              />
            </button>
          )}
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
  return <EndpointTabItem tab={tab} isActive={isActive} onActivate={onActivate} onClose={onClose} />
}

// ── TabBar ────────────────────────────────────────────────────────────────────

export function TabBar() {
  const openTabs = useUIStore((s) => s.openTabs)
  const activeTabId = useUIStore((s) => s.activeTabId)
  const closeTab = useUIStore((s) => s.closeTab)
  const setActiveTab = useUIStore((s) => s.setActiveTab)
  const sidebarWidth = useUIStore((s) => s.sidebarWidth)

  const scrollRef = useRef<HTMLDivElement>(null)
  const [showLeftFade, setShowLeftFade] = useState(false)
  const [showRightFade, setShowRightFade] = useState(false)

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

  return (
    <div className="relative h-9 shrink-0 border-b border-border bg-muted/20">
      <div
        ref={scrollRef}
        className="h-full flex items-end gap-0.5 px-1.5 overflow-x-auto"
        role="tablist"
        aria-label="Open endpoints"
      >
        {openTabs.map((tab) => (
          <TabItem
            key={tab.id}
            tab={tab}
            isActive={activeTabId === tab.id}
            onActivate={setActiveTab}
            onClose={closeTab}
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
  )
}
