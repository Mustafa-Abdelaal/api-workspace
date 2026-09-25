import { BookOpen, ArrowUpRight } from 'lucide-react'
import { useUIStore } from '@/lib/store'
import { useExampleList } from '@/features/examples/queries/useExampleList'
import type { WorkspaceTab } from '@/lib/store'
import type { Endpoint } from '@/types/endpoint'

interface ExampleTabHeaderProps {
  tab: WorkspaceTab
  endpoint: Endpoint | undefined
}

/** The strip above an Example tab's request panel — names the example and its endpoint,
 *  says plainly that edits here stay in this tab, and links back to the endpoint. Takes the
 *  place of the endpoint tab's Run/Contract/Examples/History row. */
export function ExampleTabHeader({ tab, endpoint }: ExampleTabHeaderProps) {
  const { data: examples } = useExampleList(tab.endpointId)
  const example = examples?.find((e) => e.id === tab.exampleId)
  const openTab = useUIStore((s) => s.openTab)
  const endpointLabel = endpoint ? endpoint.name || endpoint.path : null

  return (
    <div className="h-8 shrink-0 flex items-center gap-2 px-3 border-b border-border bg-background min-w-0">
      <BookOpen size={11} className="shrink-0 text-muted-foreground" />
      <span className="shrink-0 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Example</span>
      <span className="text-xs font-medium text-foreground truncate" title={example?.name}>
        {example?.name ?? 'Loading…'}
      </span>
      {endpointLabel && (
        <span className="text-xs text-muted-foreground truncate" title={endpointLabel}>
          of {endpointLabel}
        </span>
      )}
      <span className="ml-auto shrink-0 text-[11px] text-muted-foreground">Edits here aren’t saved to the endpoint</span>
      {endpoint && (
        <button
          type="button"
          className="shrink-0 flex items-center gap-1 h-6 px-2 rounded text-[11px] font-medium text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
          onClick={() => openTab({ type: 'endpoint', id: endpoint.id, endpointId: endpoint.id, projectId: endpoint.project_id })}
          title="Open the endpoint's own tab"
        >
          <ArrowUpRight size={11} />
          Open endpoint
        </button>
      )}
    </div>
  )
}
