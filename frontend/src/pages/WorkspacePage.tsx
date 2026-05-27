import { TopBar } from '@/components/workspace/TopBar'
import { ProjectPanel } from '@/features/projects/components/ProjectPanel'

export function WorkspacePage() {
  return (
    <div className="h-screen flex flex-col overflow-hidden bg-background text-foreground">
      <TopBar />
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Sidebar */}
        <aside className="w-60 shrink-0 border-r border-border flex flex-col overflow-hidden">
          <ProjectPanel />
        </aside>

        {/* Main content area */}
        <main className="flex-1 min-w-0 flex flex-col overflow-hidden">
          <div className="flex-1 flex items-center justify-center">
            <span className="text-xs text-muted-foreground">
              Select a project to get started.
            </span>
          </div>
        </main>
      </div>
    </div>
  )
}
