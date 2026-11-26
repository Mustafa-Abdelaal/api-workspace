import { useState, useEffect, useRef, useId } from 'react'
import { toast } from 'sonner'
import { ArrowRight, ChevronDown, ChevronRight } from 'lucide-react'
import { Label } from '@/components/ui/label'
import { InfoTip } from '@/components/InfoTip'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { VariableInput } from '@/features/request/components/VariableInput'
import { useAllVariableSuggestions } from '@/hooks/useAllVariableSuggestions'
import { useUpdateProject } from '@/features/projects/queries/useProjectMutations'
import { BulkRemoveEndpointString } from '@/features/endpoints/components/BulkRemoveEndpointString'
import { ExportPostmanSection } from '@/features/projects/components/ExportPostmanSection'
import { VerifiedBadge } from '@/components/VerifiedBadge'
import { OfficialBadge } from '@/components/OfficialBadge'
import { InlineMarkdown } from '@/components/InlineMarkdown'
import { canEditProject } from '@/lib/permissions'
import { useUIStore } from '@/lib/store'
import { toastSaveError } from '@/lib/toastError'
import type { Project } from '@/types/project'

interface OverviewTabProps {
  project: Project
}

export function OverviewTab({ project }: OverviewTabProps) {
  const isOwner = project.my_role === 'owner'
  const canEditEndpoints = canEditProject(project)
  const [name, setName] = useState(project.name)
  const [description, setDescription] = useState(project.description ?? '')
  const [baseUrl, setBaseUrl] = useState(project.base_url ?? '')
  const [maintenanceExpanded, setMaintenanceExpanded] = useState(false)

  const updateProject = useUpdateProject()
  const variableSuggestions = useAllVariableSuggestions()
  const baseUrlInputRef = useRef<HTMLInputElement>(null)
  const pendingBaseUrlFocusProjectId = useUIStore((s) => s.pendingBaseUrlFocusProjectId)
  const clearPendingBaseUrlFocus = useUIStore((s) => s.clearPendingBaseUrlFocus)

  // The Base URL chip's "Set/Edit in Project Settings" link lands here — put the caret in
  // the field it is about. Cleared even for a read-only viewer (no field to focus), so the
  // request never fires later on an unrelated visit.
  useEffect(() => {
    if (pendingBaseUrlFocusProjectId !== project.id) return
    baseUrlInputRef.current?.focus()
    clearPendingBaseUrlFocus()
  }, [pendingBaseUrlFocusProjectId, project.id, clearPendingBaseUrlFocus])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setName(project.name)
     
    setDescription(project.description ?? '')
     
    setBaseUrl(project.base_url ?? '')
    // Intentional setState in effect: project.id change means a different project
    // is being viewed — resetting form state is correct, not a re-render risk.
  }, [project.id, project.name, project.description, project.base_url])

  function handleSave() {
    updateProject.mutate({
      id: project.id,
      payload: {
        name: name.trim() || project.name,
        description: description.trim() || null,
        base_url: baseUrl.trim() || null,
      },
    }, {
      // UX-settings-save-feedback: the Save button alone gave no sign the change landed.
      onSuccess: () => toast.success('Project settings saved'),
      onError: (error) => toastSaveError(error, 'Project settings'),
    })
  }

  if (!isOwner) {
    return (
      <div className="flex flex-col gap-5">
        <div>
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground mb-1">Name</p>
          <p className="text-sm text-foreground flex items-center gap-1.5">
            {project.name}
            {project.is_verified && <VerifiedBadge title="Verified project — this is the canonical version" />}
            {project.is_official && <OfficialBadge />}
          </p>
        </div>
        <div>
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground mb-1">Description</p>
          <p className="text-sm text-muted-foreground whitespace-pre-line break-words">
            {project.description ? <InlineMarkdown text={project.description} /> : '—'}
          </p>
        </div>
        <div>
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground mb-1">Base URL</p>
          <p className="text-sm font-mono text-muted-foreground">{project.base_url ?? '—'}</p>
        </div>
        <EnvironmentsPointer />
        <div className="pt-2 border-t border-border">
          <ExportPostmanSection project={project} />
        </div>
        {canEditEndpoints && (
          <MaintenanceGroup
            projectId={project.id}
            expanded={maintenanceExpanded}
            onToggle={() => setMaintenanceExpanded((v) => !v)}
          />
        )}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="proj-name" className="text-xs text-muted-foreground flex items-center gap-1.5">
          Name
          {project.is_verified && <VerifiedBadge title="Verified project — this is the canonical version" />}
          {project.is_official && <OfficialBadge />}
        </Label>
        <Input
          id="proj-name"
          className="h-8 text-xs max-w-sm"
          value={name}
          onChange={(e) => setName(e.target.value)}
          disabled={updateProject.isPending}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="proj-desc" className="text-xs text-muted-foreground">Description</Label>
        <Textarea
          id="proj-desc"
          className="text-xs max-w-sm resize-none"
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          disabled={updateProject.isPending}
        />
      </div>
      <div className="flex flex-col gap-1.5 max-w-sm">
        <div className="flex items-center gap-1">
          <Label className="text-xs text-muted-foreground">Base URL</Label>
          <InfoTip label="Base URL">
            Shown as the host chip in the URL bar; also editable in the Variables panel. Mix text with{' {{variable}}'}.
          </InfoTip>
        </div>
        <VariableInput
          ref={baseUrlInputRef}
          className="h-8 text-xs font-mono"
          placeholder="https://api.example.com or {{apiHost}}"
          value={baseUrl}
          onChange={setBaseUrl}
          suggestions={variableSuggestions}
          aria-label="Base URL"
          chips
        />
      </div>
      <div>
        <Button
          size="sm"
          className="h-7 px-3 text-xs"
          onClick={handleSave}
          disabled={updateProject.isPending}
        >
          {updateProject.isPending ? 'Saving…' : 'Save'}
        </Button>
      </div>
      <div className="pt-2 border-t border-border">
        <EnvironmentsPointer />
      </div>
      <div className="pt-2 border-t border-border">
        <ExportPostmanSection project={project} />
      </div>
      <MaintenanceGroup
        projectId={project.id}
        expanded={maintenanceExpanded}
        onToggle={() => setMaintenanceExpanded((v) => !v)}
      />
    </div>
  )
}

/** Project Settings has no Environments tab — environments and their variables are
 *  managed in the Variables panel, so Overview says where and opens it on the Project
 *  tab, the same destination as the environment picker's "New environment" (2026-10-11
 *  UX audit). */
function EnvironmentsPointer() {
  const globalVariablesPanelOpen = useUIStore((s) => s.globalVariablesPanelOpen)
  const toggleGlobalVariablesPanel = useUIStore((s) => s.toggleGlobalVariablesPanel)
  const setGlobalVariablesPanelTab = useUIStore((s) => s.setGlobalVariablesPanelTab)

  function openVariablesPanel() {
    if (!globalVariablesPanelOpen) toggleGlobalVariablesPanel()
    setGlobalVariablesPanelTab('project')
  }

  return (
    <p className="text-[11px] text-muted-foreground">
      Environments and their variables live in the{' '}
      <button
        type="button"
        onClick={openVariablesPanel}
        className="inline-flex items-center gap-0.5 rounded-sm text-foreground underline-offset-2 hover:underline outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        Variables panel
        <ArrowRight size={11} aria-hidden="true" />
      </button>
    </p>
  )
}

/** Closed by default: the bulk remove string tool lives behind it, so first use of
 *  Overview isn't greeted by a maintenance operation. State (open/closed) lives in
 *  OverviewTab; the group renders nothing while closed. */
function MaintenanceGroup({
  projectId,
  expanded,
  onToggle,
}: {
  projectId: string
  expanded: boolean
  onToggle: () => void
}) {
  const contentId = useId()
  return (
    <div className="pt-2 border-t border-border max-w-sm">
      <button
        type="button"
        className="flex min-h-6 items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
        aria-expanded={expanded}
        aria-controls={expanded ? contentId : undefined}
        onClick={onToggle}
      >
        {expanded ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
        Maintenance
      </button>
      {expanded && (
        <div id={contentId}>
          <BulkRemoveEndpointString projectId={projectId} />
        </div>
      )}
    </div>
  )
}
