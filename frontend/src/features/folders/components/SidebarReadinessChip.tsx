import { useEffect, useRef } from 'react'
import { TriangleAlert, X } from 'lucide-react'
import { useUIStore } from '@/lib/store'

interface SidebarReadinessChipProps {
  projectId: string
}

/** The readiness count narrowing this project's endpoint tree, with an X to clear it
 *  (SYNC-READINESS-FILTER-TREE). Renders nothing while no count is applied. */
export function SidebarReadinessChip({ projectId }: SidebarReadinessChipProps) {
  const filter = useUIStore((s) => s.sidebarReadinessFilters[projectId])
  const setSidebarReadinessFilter = useUIStore((s) => s.setSidebarReadinessFilter)

  // Dropped with the panel, like the typed filter: its only clear is the chip. The clear waits a
  // microtask because React StrictMode's development remount runs this cleanup and then the
  // effect again — only a real unmount (no remount in the same tick) clears, so a filter the
  // Integrations tab set before this panel opened survives its first mount.
  const mountedRef = useRef(false)
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      queueMicrotask(() => {
        if (!mountedRef.current) setSidebarReadinessFilter(projectId, null)
      })
    }
  }, [projectId, setSidebarReadinessFilter])

  if (!filter) return null

  return (
    <div
      className="px-2 py-1 flex items-center gap-1 border-b border-border/40"
      title={filter.capped ? 'Showing only the first 50 endpoints' : 'Showing only these endpoints'}
    >
      <TriangleAlert size={12} className="shrink-0 text-amber-700 dark:text-amber-400" aria-hidden />
      <span className="flex-1 min-w-0 truncate text-[11px] text-amber-700 dark:text-amber-400">
        {filter.label}
        {filter.capped && <span className="sr-only"> (first 50 shown)</span>}
      </span>
      <button
        type="button"
        className="shrink-0 w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground rounded-sm"
        onClick={() => setSidebarReadinessFilter(projectId, null)}
        aria-label="Clear gap filter"
        title="Clear gap filter"
      >
        <X size={11} />
      </button>
    </div>
  )
}
