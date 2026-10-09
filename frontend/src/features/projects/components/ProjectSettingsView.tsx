import { cn } from '@/lib/utils'
import { Skeleton } from '@/components/ui/skeleton'
import { useProjectList } from '@/features/projects/queries/useProjectList'
import { useUIStore, type ProjectSettingsSubTab } from '@/lib/store'
import { OverviewTab } from './tabs/OverviewTab'
import { AuthTab } from './tabs/AuthTab'
import { HeadersTab } from './tabs/HeadersTab'
import { MembersTab } from './tabs/MembersTab'
import { ContractHealthTab } from './tabs/ContractHealthTab'
import { IntegrationsTab } from './tabs/IntegrationsTab'
import { handleTablistKeyDown } from '@/lib/tablistKeys'

const SUB_TABS: { id: ProjectSettingsSubTab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'auth', label: 'Auth' },
  { id: 'headers', label: 'Headers' },
  { id: 'members', label: 'Members' },
  { id: 'integrations', label: 'Integrations' },
  { id: 'contract-health', label: 'Contract Health' },
]

interface ProjectSettingsViewProps {
  projectId: string
}

export function ProjectSettingsView({ projectId }: ProjectSettingsViewProps) {
  // Lifted into the store (keyed by projectId, which is also this tab's id) rather than
  // local useState, so WorkspacePage's URL mirror can read which sub-tab is active
  // (2026-08-22 UX audit follow-up — project tabs previously had no way to expose this).
  const subTab = useUIStore((s) => s.activeProjectSettingsSubTab[projectId] ?? 'overview')
  const setProjectSettingsSubTab = useUIStore((s) => s.setProjectSettingsSubTab)
  const setSubTab = (id: ProjectSettingsSubTab) => setProjectSettingsSubTab(projectId, id)
  const { data: projects, isLoading } = useProjectList()
  const project = projects?.find((p) => p.id === projectId)

  if (isLoading) {
    return (
      <div className="p-6 flex flex-col gap-4">
        <Skeleton className="h-5 w-48" />
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-8 w-64" />
      </div>
    )
  }

  if (!project) {
    return (
      <div className="flex items-center justify-center h-full">
        <p className="text-xs text-muted-foreground">Project not found</p>
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Project title */}
      <div className="px-6 pt-5 pb-3 border-b border-border shrink-0">
        <h2 className="text-sm font-semibold text-foreground">{project.name}</h2>
        <p className="text-[11px] text-muted-foreground mt-0.5">Project Settings</p>
      </div>

      {/* Sub-tab strip */}
      <div
        className="h-8 shrink-0 flex items-center px-6 border-b border-border bg-muted/20"
        role="tablist" onKeyDown={handleTablistKeyDown}
        aria-label="Project settings sections"
      >
        {SUB_TABS.map(({ id, label }) => (
          <button
            key={id}
            role="tab"
            aria-selected={subTab === id}
            className={cn(
              'px-3 h-full text-xs font-medium border-b-2 transition-colors mr-1',
              subTab === id
                ? 'border-foreground text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
            onClick={() => setSubTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-6">
        {subTab === 'overview' && <OverviewTab project={project} />}
        {subTab === 'auth' && <AuthTab project={project} />}
        {subTab === 'headers' && <HeadersTab project={project} />}
        {subTab === 'members' && <MembersTab project={project} />}
        {subTab === 'integrations' && <IntegrationsTab project={project} />}
        {subTab === 'contract-health' && <ContractHealthTab project={project} />}
      </div>
    </div>
  )
}
