import { TopBar } from '@/components/workspace/TopBar'
import { TabBar } from '@/components/workspace/TabBar'
import { ProjectPanel } from '@/features/projects/components/ProjectPanel'
import { EndpointDetailView } from '@/features/endpoints/components/EndpointDetailView'
import { useUIStore, useActiveTab } from '@/lib/store'

export function WorkspacePage() {
  const selectedProjectId = useUIStore((s) => s.selectedProjectId)
  const activeTab = useActiveTab()

  return (
    <div className="h-screen flex flex-col overflow-hidden bg-background text-foreground">
      <TopBar />

      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Sidebar — projects expand inline to reveal their endpoints */}
        <aside className="w-60 shrink-0 border-r border-border flex flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto">
            <ProjectPanel />
          </div>
        </aside>

        {/* Main content area */}
        <main className="flex-1 min-w-0 flex flex-col overflow-hidden">
          <TabBar />

          <div className="flex-1 overflow-auto">
            {activeTab ? (
              <EndpointDetailView tab={activeTab} />
            ) : (
              <div className="flex-1 h-full flex items-center justify-center">
                <span className="text-xs text-muted-foreground">
                  {selectedProjectId
                    ? 'Select an endpoint to view its details.'
                    : 'Select a project to get started.'}
                </span>
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  )
}
