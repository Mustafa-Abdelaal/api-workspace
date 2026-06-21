import { useState, useEffect } from 'react'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useUpdateProject } from '@/features/projects/queries/useProjectMutations'
import type { Project, ProjectRole } from '@/types/project'
import type { EndpointAuthType } from '@/types/endpoint'

const AUTH_TYPE_LABELS: Record<Exclude<EndpointAuthType, 'inherit'>, string> = {
  none: 'No Auth',
  bearer: 'Bearer Token',
  basic: 'Basic Auth',
  api_key: 'API Key',
}

const CREDENTIAL_VARIABLE_LABEL: Partial<Record<EndpointAuthType, string>> = {
  bearer: 'Token variable',
  basic: 'Username variable',
  api_key: 'Key variable',
}

const CAN_EDIT: ProjectRole[] = ['owner', 'backend']

interface AuthTabProps {
  project: Project
}

export function AuthTab({ project }: AuthTabProps) {
  const canEdit = project.my_role !== null && CAN_EDIT.includes(project.my_role)
  const currentType = (project.default_auth_type === 'inherit' ? 'none' : project.default_auth_type) as Exclude<EndpointAuthType, 'inherit'>
  const currentCredVar = (project.default_auth_config as Record<string, string> | null)?.tokenVariable
    ?? (project.default_auth_config as Record<string, string> | null)?.usernameVariable
    ?? (project.default_auth_config as Record<string, string> | null)?.keyVariable
    ?? ''

  const [authType, setAuthType] = useState<Exclude<EndpointAuthType, 'inherit'>>(currentType)
  const [credVar, setCredVar] = useState(currentCredVar)

  const updateProject = useUpdateProject()

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAuthType((project.default_auth_type === 'inherit' ? 'none' : project.default_auth_type) as Exclude<EndpointAuthType, 'inherit'>)
     
    setCredVar(currentCredVar)
    // Intentional setState in effect: project.id change means a different project tab is active.
  }, [project.id, project.default_auth_type, currentCredVar])

  const showCredField = authType === 'bearer' || authType === 'basic' || authType === 'api_key'

  function buildAuthConfig() {
    const trimmed = credVar.trim()
    if (authType === 'bearer') return trimmed ? { type: 'bearer', tokenVariable: trimmed } : null
    if (authType === 'basic') return trimmed ? { type: 'basic', usernameVariable: trimmed } : null
    if (authType === 'api_key') return trimmed ? { type: 'api_key', keyVariable: trimmed } : null
    return null
  }

  function handleSave() {
    updateProject.mutate({
      id: project.id,
      payload: {
        default_auth_type: authType,
        default_auth_config: buildAuthConfig() as Record<string, string> | null,
      },
    })
  }

  if (!canEdit) {
    return (
      <div className="flex flex-col gap-4">
        <div>
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground mb-1">Default Auth</p>
          <p className="text-sm text-muted-foreground">{AUTH_TYPE_LABELS[currentType]}</p>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        <Label className="text-xs text-muted-foreground">Default Auth Type</Label>
        <Select
          value={authType}
          onValueChange={(v) => setAuthType(v as Exclude<EndpointAuthType, 'inherit'>)}
          disabled={updateProject.isPending}
        >
          <SelectTrigger className="h-8 text-xs max-w-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.entries(AUTH_TYPE_LABELS) as [Exclude<EndpointAuthType, 'inherit'>, string][]).map(([value, label]) => (
              <SelectItem key={value} value={value} className="text-xs">{label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {showCredField && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="auth-cred-var" className="text-xs text-muted-foreground">
            {CREDENTIAL_VARIABLE_LABEL[authType]}
          </Label>
          <Input
            id="auth-cred-var"
            className="h-8 text-xs font-mono max-w-xs"
            placeholder="token"
            value={credVar}
            onChange={(e) => setCredVar(e.target.value)}
            disabled={updateProject.isPending}
          />
          <p className="text-[11px] text-muted-foreground">
            Variable name resolved from session / environment / project scope.
          </p>
        </div>
      )}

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
    </div>
  )
}
