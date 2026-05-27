import { useState, useEffect } from 'react'
import { cn } from '@/lib/utils'
import { TopBar } from '@/components/workspace/TopBar'
import { TabBar } from '@/components/workspace/TabBar'
import { ProjectPanel } from '@/features/projects/components/ProjectPanel'
import { ResourcePanel } from '@/features/resources/components/ResourcePanel'
import { RequestPanel } from '@/features/request/components/RequestPanel'
import { DTOManager } from '@/features/dtos/components/DTOManager'
import { useUIStore, useActiveTab } from '@/lib/store'

type ViewMode = 'run' | 'schema'

export function WorkspacePage() {
  const selectedProjectId = useUIStore((s) => s.selectedProjectId)
  const activeTab = useActiveTab()

  // View mode resets to 'run' whenever the active tab changes.
  const [viewMode, setViewMode] = useState<ViewMode>('run')
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setViewMode('run')
  }, [activeTab?.id])

  return (
    <div className="h-screen flex flex-col overflow-hidden bg-background text-foreground">
      <TopBar />

      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Sidebar */}
        <aside className="w-60 shrink-0 border-r border-border flex flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto">
            <ProjectPanel />
            {selectedProjectId && (
              <ResourcePanel projectId={selectedProjectId} />
            )}
          </div>
        </aside>

        {/* Main content area */}
        <main className="flex-1 min-w-0 flex flex-col overflow-hidden">
          <TabBar />

          {activeTab ? (
            <>
              {/* View mode toggle */}
              <div
                className="h-8 shrink-0 flex items-center gap-0 px-3 border-b border-border bg-muted/20"
                role="tablist"
                aria-label="Endpoint view mode"
              >
                <button
                  role="tab"
                  aria-selected={viewMode === 'run'}
                  className={cn(
                    'px-3 h-full text-xs font-medium border-b-2 transition-colors',
                    viewMode === 'run'
                      ? 'border-foreground text-foreground'
                      : 'border-transparent text-muted-foreground hover:text-foreground',
                  )}
                  onClick={() => setViewMode('run')}
                >
                  Run
                </button>
                <button
                  role="tab"
                  aria-selected={viewMode === 'schema'}
                  className={cn(
                    'px-3 h-full text-xs font-medium border-b-2 transition-colors',
                    viewMode === 'schema'
                      ? 'border-foreground text-foreground'
                      : 'border-transparent text-muted-foreground hover:text-foreground',
                  )}
                  onClick={() => setViewMode('schema')}
                >
                  Schema
                </button>
              </div>

              <div className="flex-1 overflow-auto">
                {viewMode === 'run' ? (
                  <RequestPanel tab={activeTab} />
                ) : (
                  <DTOManager endpointId={activeTab.endpointId} />
                )}
              </div>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center">
              <span className="text-xs text-muted-foreground">
                {selectedProjectId
                  ? 'Select an endpoint to view its details.'
                  : 'Select a project to get started.'}
              </span>
            </div>
          )}
        </main>
      </div>
    </div>
  )
}
