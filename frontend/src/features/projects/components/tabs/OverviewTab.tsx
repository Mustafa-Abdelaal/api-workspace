import { useState, useEffect } from 'react'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { VariableInput } from '@/features/request/components/VariableInput'
import { useAllVariableSuggestions } from '@/hooks/useAllVariableSuggestions'
import { useUpdateProject } from '@/features/projects/queries/useProjectMutations'
import { BulkRemoveEndpointString } from '@/features/endpoints/components/BulkRemoveEndpointString'
import { ExportPostmanSection } from '@/features/projects/components/ExportPostmanSection'
import { VerifiedBadge } from '@/components/VerifiedBadge'
import { canEditProject } from '@/lib/permissions'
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

  const updateProject = useUpdateProject()
  const variableSuggestions = useAllVariableSuggestions()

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
          </p>
        </div>
        <div>
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground mb-1">Description</p>
          <p className="text-sm text-muted-foreground">{project.description ?? '—'}</p>
        </div>
        <div>
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground mb-1">Base URL</p>
          <p className="text-sm font-mono text-muted-foreground">{project.base_url ?? '—'}</p>
        </div>
        {canEditEndpoints && (
          <div className="pt-2 border-t border-border max-w-sm">
            <BulkRemoveEndpointString projectId={project.id} />
          </div>
        )}
        <div className="pt-2 border-t border-border">
          <ExportPostmanSection project={project} />
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="proj-name" className="text-xs text-muted-foreground flex items-center gap-1.5">
          Name
          {project.is_verified && <VerifiedBadge title="Verified project — this is the canonical version" />}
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
        <Label className="text-xs text-muted-foreground">Base URL</Label>
        <VariableInput
          className="h-8 text-xs font-mono"
          placeholder="https://{{env}}.example.com"
          value={baseUrl}
          onChange={setBaseUrl}
          suggestions={variableSuggestions}
          aria-label="Base URL"
          chips
        />
        <p className="text-[11px] text-muted-foreground">
          Shown as the host on the Base URL chip at the start of the URL bar (click it for the full value), and editable as a shortcut from the Variables panel — both edit this same field. Mix static text with <code className="font-mono">{'{{variable}}'}</code> segments as usual.
        </p>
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
        <BulkRemoveEndpointString projectId={project.id} />
      </div>
      <div className="pt-2 border-t border-border">
        <ExportPostmanSection project={project} />
      </div>
    </div>
  )
}
