import { cn } from '@/lib/utils'
import { useUIStore } from '@/lib/store'
import { MethodBadge } from '@/components/MethodBadge'
import { useEndpointList } from '@/features/endpoints/queries/useEndpointList'
import type { WorkspaceTab } from '@/lib/store'

// ── TabItem ───────────────────────────────────────────────────────────────────
// Each tab subscribes to its own project's endpoint list so it re-renders
// automatically when the endpoint is renamed or updated — no stale snapshot.

interface TabItemProps {
  tab: WorkspaceTab
  isActive: boolean
  onActivate: (id: string) => void
  onClose: (id: string) => void
}

function TabItem({ tab, isActive, onActivate, onClose }: TabItemProps) {
  const { data: endpoints } = useEndpointList(tab.projectId)
  const endpoint = endpoints?.find((e) => e.id === tab.endpointId)

  return (
    <div
      role="tab"
      aria-selected={isActive}
      tabIndex={0}
      className={cn(
        'flex items-center gap-1.5 px-3 border-r border-border cursor-pointer shrink-0',
        'text-xs select-none group',
        isActive
          ? 'bg-background text-foreground'
          : 'bg-transparent text-muted-foreground hover:bg-muted/50',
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
        </>
      ) : (
        <span className="text-muted-foreground/60 italic">Loading…</span>
      )}
      <button
        className={cn(
          'ml-1 shrink-0 rounded-sm w-4 h-4 flex items-center justify-center',
          'text-muted-foreground/60 hover:text-foreground hover:bg-muted',
          'opacity-0 group-hover:opacity-100',
          isActive && 'opacity-100',
        )}
        onClick={(e) => {
          e.stopPropagation()
          onClose(tab.id)
        }}
        aria-label={`Close ${endpoint?.name ?? endpoint?.path ?? 'tab'}`}
      >
        ×
      </button>
    </div>
  )
}

// ── TabBar ────────────────────────────────────────────────────────────────────

export function TabBar() {
  const openTabs = useUIStore((s) => s.openTabs)
  const activeTabId = useUIStore((s) => s.activeTabId)
  const closeTab = useUIStore((s) => s.closeTab)
  const setActiveTab = useUIStore((s) => s.setActiveTab)

  if (openTabs.length === 0) return null

  return (
    <div
      className="h-9 shrink-0 border-b border-border bg-muted/30 flex items-stretch overflow-x-auto"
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
  )
}
