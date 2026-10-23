import { useState, useEffect } from 'react'
import { toast } from 'sonner'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { RestrictedAccessNotice } from '@/components/RestrictedAccessNotice'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useUpdateProject } from '@/features/projects/queries/useProjectMutations'
import { useAllVariableSuggestions } from '@/hooks/useAllVariableSuggestions'
import { VariableInput } from '@/features/request/components/VariableInput'
import { LoginTokenAutomationSection } from '@/features/variables/components/LoginTokenAutomationSection'
import { BulkAuthReassignDialog } from './BulkAuthReassignDialog'
import { OAuth2AuthFields } from '@/features/request/components/OAuth2AuthFields'
import { migrateAuthConfig } from '@/lib/authInjector'
import type { AuthConfig } from '@/lib/authInjector'
import type { Project } from '@/types/project'
import type { EndpointAuthType } from '@/types/endpoint'
import { canEditProject } from '@/lib/permissions'
import { toastSaveError } from '@/lib/toastError'

type ProjectAuthType = Exclude<EndpointAuthType, 'inherit'>

const AUTH_TYPE_LABELS: Record<ProjectAuthType, string> = {
  none: 'No Auth',
  bearer: 'Bearer Token',
  basic: 'Basic Auth',
  api_key: 'API Key',
  oauth2: 'OAuth 2.0',
}

interface AuthTabProps {
  project: Project
}

export function AuthTab({ project }: AuthTabProps) {
  const canEdit = canEditProject(project)
  const currentType = (project.default_auth_type === 'inherit' ? 'none' : project.default_auth_type) as ProjectAuthType

  const [authType, setAuthType] = useState<ProjectAuthType>(currentType)
  const [config, setConfig] = useState<AuthConfig>(() =>
    migrateAuthConfig(project.default_auth_config as AuthConfig | null, currentType),
  )
  const [bulkReassignOpen, setBulkReassignOpen] = useState(false)

  const updateProject = useUpdateProject()
  const suggestions = useAllVariableSuggestions()

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAuthType(currentType)
    setConfig(migrateAuthConfig(project.default_auth_config as AuthConfig | null, currentType))
    // Intentional setState in effect: project.id change means a different project tab is active.
  }, [project.id, project.default_auth_type, project.default_auth_config, currentType])

  const isDirty =
    authType !== currentType ||
    JSON.stringify(config) !== JSON.stringify(migrateAuthConfig(project.default_auth_config as AuthConfig | null, currentType))

  function patch(update: Partial<AuthConfig>) {
    setConfig((c) => ({ ...c, ...update }))
  }

  function handleSave() {
    updateProject.mutate({
      id: project.id,
      payload: {
        default_auth_type: authType,
        default_auth_config: authType === 'none'
          ? null
          : ({ ...config, type: authType } as unknown as Record<string, string>),
      },
    }, {
      // The Save button only dims while saving; say when it landed (UX-settings-save-feedback).
      onSuccess: () => toast.success('Default auth saved'),
      onError: (error) => toastSaveError(error, 'Default auth'),
    })
  }

  if (!canEdit) {
    return (
      <div className="flex flex-col gap-4">
        <RestrictedAccessNotice resource="default auth" />
        <div>
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground mb-1">Default Auth</p>
          <p className="text-sm text-muted-foreground">{AUTH_TYPE_LABELS[currentType]}</p>
        </div>
        {currentType === 'oauth2' && (
          <OAuth2AuthFields
            config={config}
            onPatch={patch}
            suggestions={suggestions}
            projectId={project.id}
            endpointId={null}
            fieldClassName="h-8 max-w-xs"
            readOnly
          />
        )}
        <LoginTokenAutomationSection project={project} canEdit={false} />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        <Label className="text-xs text-muted-foreground">Default Auth Type</Label>
        <Select
          value={authType}
          onValueChange={(v) => setAuthType(v as ProjectAuthType)}
          disabled={updateProject.isPending}
        >
          <SelectTrigger className="h-8 text-xs max-w-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.entries(AUTH_TYPE_LABELS) as [ProjectAuthType, string][]).map(([value, label]) => (
              <SelectItem key={value} value={value} className="text-xs">{label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-[11px] text-muted-foreground">
          Endpoints with auth type "Inherit from Project" use this configuration.
        </p>
      </div>

      {authType === 'bearer' && (
        <div className="flex flex-col gap-1.5">
          <Label className="text-xs text-muted-foreground">Token</Label>
          <VariableInput
            className="h-8 text-xs font-mono border border-input rounded-md px-2 bg-transparent transition-colors shadow-none max-w-xs"
            placeholder="{{access_token}} or paste literal token"
            value={config.token ?? ''}
            onChange={(v) => patch({ token: v || undefined })}
            suggestions={suggestions}
            aria-label="Bearer token"
          />
          <p className="text-[11px] text-muted-foreground">
            Use <code className="font-mono">{'{{variable}}'}</code> to reference an environment variable, or paste a literal token.
          </p>
        </div>
      )}

      {authType === 'basic' && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs text-muted-foreground">Username</Label>
            <VariableInput
              className="h-8 text-xs font-mono border border-input rounded-md px-2 bg-transparent transition-colors shadow-none max-w-xs"
              placeholder="{{username}} or literal value"
              value={config.username ?? ''}
              onChange={(v) => patch({ username: v || undefined })}
              suggestions={suggestions}
              aria-label="Basic auth username"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs text-muted-foreground">Password</Label>
            <VariableInput
              className="h-8 text-xs font-mono border border-input rounded-md px-2 bg-transparent transition-colors shadow-none max-w-xs"
              placeholder="{{password}} or literal value"
              value={config.password ?? ''}
              onChange={(v) => patch({ password: v || undefined })}
              suggestions={suggestions}
              aria-label="Basic auth password"
            />
          </div>
        </div>
      )}

      {authType === 'api_key' && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs text-muted-foreground">Key Variable</Label>
            <VariableInput
              className="h-8 text-xs font-mono border border-input rounded-md px-2 bg-transparent transition-colors shadow-none max-w-xs"
              placeholder="api_key"
              value={config.keyVariable ?? ''}
              onChange={(v) => patch({ keyVariable: v || undefined })}
              suggestions={suggestions}
              aria-label="API key variable name"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs text-muted-foreground">Header Name</Label>
            <VariableInput
              className="h-8 text-xs font-mono border border-input rounded-md px-2 bg-transparent transition-colors shadow-none max-w-xs"
              placeholder="X-API-Key"
              value={config.keyHeader ?? ''}
              onChange={(v) => patch({ keyHeader: v || undefined })}
              suggestions={suggestions}
              aria-label="API key header name"
            />
          </div>
        </div>
      )}

      {authType === 'oauth2' && (
        <OAuth2AuthFields
          config={config}
          onPatch={patch}
          suggestions={suggestions}
          projectId={project.id}
          endpointId={null}
          fieldClassName="h-8 max-w-xs"
        />
      )}

      <div>
        <Button
          size="sm"
          className="h-7 px-3 text-xs"
          onClick={handleSave}
          disabled={!isDirty || updateProject.isPending}
        >
          {updateProject.isPending ? 'Saving…' : 'Save'}
        </Button>
      </div>

      <div className="flex flex-col gap-1.5 pt-1 border-t border-border">
        <Label className="text-xs text-muted-foreground pt-3">Existing Endpoints</Label>
        <p className="text-[11px] text-muted-foreground">
          Select endpoints to switch their own auth to Inherit from Project (or No Auth) in one batch —
          e.g. select all, then deselect a login endpoint that needs its own auth.
        </p>
        <div>
          <Button
            variant="outline"
            size="sm"
            className="h-7 px-3 text-xs"
            onClick={() => setBulkReassignOpen(true)}
          >
            Reassign endpoint auth…
          </Button>
        </div>
      </div>
      <BulkAuthReassignDialog open={bulkReassignOpen} onOpenChange={setBulkReassignOpen} projectId={project.id} />

      <LoginTokenAutomationSection project={project} canEdit={canEdit} />
    </div>
  )
}
