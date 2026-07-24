import { useState } from 'react'
import { X, Plus, ChevronRight, ChevronDown, Globe, Info, Eye, EyeOff } from 'lucide-react'
import { useUIStore } from '@/lib/store'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { RestrictedAccessNotice } from '@/components/RestrictedAccessNotice'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import type { VariableRow } from '@/lib/store'
import { useProjectList } from '@/features/projects/queries/useProjectList'
import type { ProjectRole } from '@/types/project'
import {
  useProjectVariableList,
  useCreateProjectVariable,
  useUpdateProjectVariable,
  useDeleteProjectVariable,
} from '@/features/variables/queries/useProjectVariables'
import {
  useEnvironmentList,
  useCreateEnvironment,
  useRenameEnvironment,
  useDeleteEnvironment,
  useActivateEnvironment,
  useEnvironmentVariableList,
  useCreateEnvironmentVariable,
  useUpdateEnvironmentVariable,
  useDeleteEnvironmentVariable,
} from '@/features/variables/queries/useEnvironments'

type PanelTab = 'global' | 'project' | 'environments'

const CAN_EDIT: ProjectRole[] = ['owner', 'backend']

// ── Shared row list (global tab — session-only, no backend) ───────────────────

interface LocalVariableListProps {
  rows: VariableRow[]
  onAdd: () => void
  onUpdate: (id: string, patch: Partial<Omit<VariableRow, 'id'>>) => void
  onRemove: (id: string) => void
  emptyMessage: string
}

function LocalVariableList({ rows, onAdd, onUpdate, onRemove, emptyMessage }: LocalVariableListProps) {
  return (
    <div className="flex-1 overflow-y-auto p-2 flex flex-col gap-1">
      {rows.length === 0 && (
        <p className="text-xs text-muted-foreground px-1 py-2">{emptyMessage}</p>
      )}
      {rows.map((row) => (
        <div key={row.id} className="flex items-center gap-1">
          <Input className="flex-1 h-7 font-mono text-xs" placeholder="variable_name" title={row.key}
            value={row.key} onChange={(e) => onUpdate(row.id, { key: e.target.value })} aria-label="Variable name" />
          <Input
            className="flex-1 h-7 font-mono text-xs truncate"
            placeholder="value"
            title={row.value}
            value={row.value}
            onChange={(e) => onUpdate(row.id, { value: e.target.value })}
            aria-label="Variable value"
          />
          <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive shrink-0"
            onClick={() => onRemove(row.id)} aria-label="Remove variable">
            <X className="w-3 h-3" />
          </Button>
        </div>
      ))}
      {/* Add button inline after last row — never separated by empty space */}
      <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-muted-foreground self-start flex items-center gap-1 mt-0.5" onClick={onAdd}>
        <Plus size={11} />
        Add Variable
      </Button>
    </div>
  )
}

// ── Global tab ────────────────────────────────────────────────────────────────

function GlobalTab() {
  const globalVariables = useUIStore((s) => s.globalVariables)
  const addGlobalVariable = useUIStore((s) => s.addGlobalVariable)
  const updateGlobalVariable = useUIStore((s) => s.updateGlobalVariable)
  const removeGlobalVariable = useUIStore((s) => s.removeGlobalVariable)

  return (
    <LocalVariableList rows={globalVariables} onAdd={addGlobalVariable}
      onUpdate={updateGlobalVariable} onRemove={removeGlobalVariable}
      emptyMessage="No global variables yet. Add one below." />
  )
}

// ── Shared pending row type ───────────────────────────────────────────────────

interface PendingVar { id: string; key: string; value: string }

// ── Reveal-gated value display for restricted (read-only) roles ─────────────
// Mirrors the Authorization-header mask/reveal pattern in HeadersEditor.tsx.

function MaskedVariableValue({ value }: { value: string }) {
  const [revealed, setRevealed] = useState(false)
  const masked = value ? '•'.repeat(Math.min(value.length, 24)) : ''

  return (
    <span className="flex-1 h-7 min-w-0 flex items-center gap-1 font-mono text-xs text-muted-foreground">
      <span className="truncate" title={revealed ? value : 'Click to reveal'}>
        {revealed ? value : masked}
      </span>
      <Button
        variant="ghost"
        size="sm"
        className="h-7 w-7 p-0 shrink-0 text-muted-foreground hover:text-foreground"
        onClick={() => setRevealed((r) => !r)}
        aria-label={revealed ? 'Hide variable value' : 'Show variable value'}
      >
        {revealed ? <EyeOff size={12} /> : <Eye size={12} />}
      </Button>
    </span>
  )
}

// ── Project tab ───────────────────────────────────────────────────────────────

function ProjectTab() {
  const [pending, setPending] = useState<PendingVar[]>([])
  const selectedProjectId = useUIStore((s) => s.selectedProjectId)
  const activeEnvironmentId = useUIStore((s) => s.activeEnvironmentId)
  const setGlobalVariablesPanelTab = useUIStore((s) => s.setGlobalVariablesPanelTab)
  const { data: projects } = useProjectList()
  const project = projects?.find((p) => p.id === selectedProjectId)
  const canEdit = project?.my_role != null && CAN_EDIT.includes(project.my_role)
  const { data: vars = [], isLoading } = useProjectVariableList(selectedProjectId)
  const create = useCreateProjectVariable(selectedProjectId ?? '')
  const update = useUpdateProjectVariable(selectedProjectId ?? '')
  const remove = useDeleteProjectVariable(selectedProjectId ?? '')

  // Base URL: reads/writes the `baseUrl` key in the active environment's variable list.
  const { data: envVars = [] } = useEnvironmentVariableList(activeEnvironmentId)
  const createEnvVar = useCreateEnvironmentVariable(activeEnvironmentId ?? '')
  const updateEnvVar = useUpdateEnvironmentVariable(activeEnvironmentId ?? '')
  const baseUrlVar = envVars.find((v) => v.key === 'baseUrl')

  function handleBaseUrlBlur(value: string) {
    const trimmed = value.trim()
    if (baseUrlVar) {
      if (trimmed !== (baseUrlVar.value ?? '')) {
        updateEnvVar.mutate({ id: baseUrlVar.id, payload: { value: trimmed || null } })
      }
    } else if (trimmed && activeEnvironmentId) {
      createEnvVar.mutate({ key: 'baseUrl', value: trimmed })
    }
  }

  function addPending() { setPending((p) => [...p, { id: crypto.randomUUID(), key: '', value: '' }]) }
  function removePending(id: string) { setPending((p) => p.filter((r) => r.id !== id)) }
  function updatePending(id: string, patch: Partial<Omit<PendingVar, 'id'>>) {
    setPending((p) => p.map((r) => r.id === id ? { ...r, ...patch } : r))
  }
  function commitPending(id: string) {
    const row = pending.find((r) => r.id === id)
    if (!row || !row.key.trim()) { removePending(id); return }
    create.mutate(
      { key: row.key.trim(), value: row.value || null },
      { onSuccess: () => removePending(id) },
    )
  }

  if (!selectedProjectId) {
    return (
      <div className="flex-1 p-2">
        <p className="text-xs text-muted-foreground px-1 py-2">Select a project to manage its variables.</p>
      </div>
    )
  }

  if (isLoading) {
    return <div className="flex-1 p-2"><p className="text-xs text-muted-foreground px-1 py-2">Loading…</p></div>
  }

  return (
    <div className="flex-1 overflow-y-auto p-2 flex flex-col gap-2">
      {!canEdit && <RestrictedAccessNotice resource="variables" />}

      {/* Base URL — pinned row that reads/writes {{baseUrl}} in the active environment */}
      <div className="flex flex-col gap-1 pb-2 border-b border-border/50">
        <div className="flex items-center gap-1 px-1">
          <Globe className="h-3 w-3 text-muted-foreground shrink-0" />
          <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide flex-1">Base URL</span>
          <span title="Set this value in each environment to define the root URL for all requests in this project. Referenced as {{baseUrl}} in the URL bar.">
            <Info className="h-3 w-3 text-muted-foreground/50 cursor-default shrink-0" />
          </span>
        </div>
        {!activeEnvironmentId ? (
          <p className="text-xs text-muted-foreground px-1">
            <button
              className="underline hover:text-foreground transition-colors"
              onClick={() => setGlobalVariablesPanelTab('environments')}
            >
              Select an environment
            </button>
            {' '}to set the base URL.
          </p>
        ) : !canEdit ? (
          <p className="text-xs font-mono text-muted-foreground px-1 truncate">
            {baseUrlVar?.value || 'Not set'}
          </p>
        ) : (
          <Input
            key={activeEnvironmentId + (baseUrlVar?.id ?? 'new')}
            className="h-7 font-mono text-xs"
            placeholder="https://api.example.com"
            defaultValue={baseUrlVar?.value ?? ''}
            title={baseUrlVar?.value ?? ''}
            onBlur={(e) => handleBaseUrlBlur(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
            aria-label="Base URL for active environment"
          />
        )}
      </div>
      {vars.length === 0 && pending.length === 0 && (
        <p className="text-xs text-muted-foreground px-1 py-2">No project variables yet{canEdit ? '. Add one below.' : '.'}</p>
      )}
      {!canEdit && vars.map((v) => (
        <div key={v.id} className="flex items-center gap-1">
          <span className="flex-1 h-7 flex items-center font-mono text-xs text-muted-foreground truncate" title={v.key}>{v.key}</span>
          <MaskedVariableValue value={v.value ?? ''} />
        </div>
      ))}
      {canEdit && vars.map((v) => (
        <div key={v.id} className="flex items-center gap-1">
          <Input className="flex-1 h-7 font-mono text-xs" placeholder="variable_name" defaultValue={v.key} title={v.key}
            onBlur={(e) => { if (e.target.value !== v.key) update.mutate({ id: v.id, payload: { key: e.target.value } }) }}
            aria-label="Variable name" />
          <Input
            className="flex-1 h-7 font-mono text-xs truncate"
            placeholder="value"
            defaultValue={v.value ?? ''}
            title={v.value ?? ''}
            onBlur={(e) => { if (e.target.value !== (v.value ?? '')) update.mutate({ id: v.id, payload: { value: e.target.value || null } }) }}
            aria-label="Variable value"
          />
          <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive shrink-0"
            onClick={() => remove.mutate(v.id)} aria-label="Remove variable">
            <X className="w-3 h-3" />
          </Button>
        </div>
      ))}
      {canEdit && pending.map((pr) => (
        <div
          key={pr.id}
          className="flex items-center gap-1"
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) commitPending(pr.id)
          }}
        >
          <Input
            className="flex-1 h-7 font-mono text-xs"
            placeholder="variable_name"
            value={pr.key}
            title={pr.key}
            autoFocus
            onChange={(e) => updatePending(pr.id, { key: e.target.value })}
            onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
            aria-label="Variable name"
          />
          <Input
            className="flex-1 h-7 font-mono text-xs truncate"
            placeholder="value"
            value={pr.value}
            title={pr.value}
            onChange={(e) => updatePending(pr.id, { value: e.target.value })}
            onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
            aria-label="Variable value"
          />
          <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive shrink-0"
            onClick={() => removePending(pr.id)} aria-label="Remove variable">
            <X className="w-3 h-3" />
          </Button>
        </div>
      ))}
      {canEdit && (
        <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-muted-foreground self-start flex items-center gap-1 mt-0.5"
          onClick={addPending}>
          <Plus size={11} />
          Add Variable
        </Button>
      )}
    </div>
  )
}

// ── Environment variables sub-panel ──────────────────────────────────────────

function EnvVariables({ envId, canEdit }: { envId: string; canEdit: boolean }) {
  const [pending, setPending] = useState<PendingVar[]>([])
  const { data: vars = [], isLoading } = useEnvironmentVariableList(envId)
  const create = useCreateEnvironmentVariable(envId)
  const update = useUpdateEnvironmentVariable(envId)
  const remove = useDeleteEnvironmentVariable(envId)

  function addPending() { setPending((p) => [...p, { id: crypto.randomUUID(), key: '', value: '' }]) }
  function removePending(id: string) { setPending((p) => p.filter((r) => r.id !== id)) }
  function updatePending(id: string, patch: Partial<Omit<PendingVar, 'id'>>) {
    setPending((p) => p.map((r) => r.id === id ? { ...r, ...patch } : r))
  }
  function commitPending(id: string) {
    const row = pending.find((r) => r.id === id)
    if (!row || !row.key.trim()) { removePending(id); return }
    create.mutate(
      { key: row.key.trim(), value: row.value || null },
      { onSuccess: () => removePending(id) },
    )
  }

  if (isLoading) return <p className="text-xs text-muted-foreground px-2 py-1">Loading…</p>

  return (
    <div className="flex flex-col gap-1 py-1">
      {vars.length === 0 && pending.length === 0 && (
        <p className="text-xs text-muted-foreground px-1 py-1">No variables yet.</p>
      )}
      {!canEdit && vars.map((v) => (
        <div key={v.id} className="flex items-center gap-1">
          <span className="flex-1 h-7 flex items-center font-mono text-xs text-muted-foreground truncate" title={v.key}>{v.key}</span>
          <MaskedVariableValue value={v.value ?? ''} />
        </div>
      ))}
      {canEdit && vars.map((v) => (
        <div key={v.id} className="flex items-center gap-1">
          <Input className="flex-1 h-7 font-mono text-xs" placeholder="variable_name" defaultValue={v.key} title={v.key}
            onBlur={(e) => { if (e.target.value !== v.key) update.mutate({ id: v.id, payload: { key: e.target.value } }) }}
            aria-label="Variable name" />
          <Input
            className="flex-1 h-7 font-mono text-xs truncate"
            placeholder="value"
            defaultValue={v.value ?? ''}
            title={v.value ?? ''}
            onBlur={(e) => { if (e.target.value !== (v.value ?? '')) update.mutate({ id: v.id, payload: { value: e.target.value || null } }) }}
            aria-label="Variable value"
          />
          <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive shrink-0"
            onClick={() => remove.mutate(v.id)} aria-label="Remove variable">
            <X className="w-3 h-3" />
          </Button>
        </div>
      ))}
      {canEdit && pending.map((pr) => (
        <div
          key={pr.id}
          className="flex items-center gap-1"
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) commitPending(pr.id)
          }}
        >
          <Input
            className="flex-1 h-7 font-mono text-xs"
            placeholder="variable_name"
            value={pr.key}
            title={pr.key}
            autoFocus
            onChange={(e) => updatePending(pr.id, { key: e.target.value })}
            onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
            aria-label="Variable name"
          />
          <Input
            className="flex-1 h-7 font-mono text-xs truncate"
            placeholder="value"
            value={pr.value}
            title={pr.value}
            onChange={(e) => updatePending(pr.id, { value: e.target.value })}
            onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
            aria-label="Variable value"
          />
          <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive shrink-0"
            onClick={() => removePending(pr.id)} aria-label="Remove variable">
            <X className="w-3 h-3" />
          </Button>
        </div>
      ))}
      {canEdit && (
        <Button variant="ghost" size="sm" className="h-7 px-1 text-xs text-muted-foreground justify-start flex items-center gap-1 mt-0.5"
          onClick={addPending}>
          <Plus size={11} />
          Add Variable
        </Button>
      )}
    </div>
  )
}

// ── Environments tab ──────────────────────────────────────────────────────────

function EnvironmentsTab() {
  const [expandedEnvId, setExpandedEnvId] = useState<string | null>(null)
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null)

  const selectedProjectId = useUIStore((s) => s.selectedProjectId)
  const activeEnvironmentId = useUIStore((s) => s.activeEnvironmentId)
  const setActiveEnvironment = useUIStore((s) => s.setActiveEnvironment)
  const { data: projects } = useProjectList()
  const project = projects?.find((p) => p.id === selectedProjectId)
  const canEdit = project?.my_role != null && CAN_EDIT.includes(project.my_role)

  const { data: environments = [], isLoading } = useEnvironmentList(selectedProjectId)
  const create = useCreateEnvironment(selectedProjectId ?? '')
  const rename = useRenameEnvironment(selectedProjectId ?? '')
  const remove = useDeleteEnvironment(selectedProjectId ?? '')
  const activate = useActivateEnvironment(selectedProjectId ?? '')

  if (!selectedProjectId) {
    return (
      <div className="flex-1 p-2">
        <p className="text-xs text-muted-foreground px-1 py-2">Select a project to manage its environments.</p>
      </div>
    )
  }

  if (isLoading) {
    return <div className="flex-1 p-2"><p className="text-xs text-muted-foreground px-1 py-2">Loading…</p></div>
  }

  function handleActivate(id: string) {
    if (activeEnvironmentId === id) {
      setActiveEnvironment(null)
    } else {
      const previous = activeEnvironmentId
      setActiveEnvironment(id)
      activate.mutate(id, { onError: () => setActiveEnvironment(previous) })
    }
  }

  function handleDeleteConfirm() {
    if (!deleteConfirmId) return
    if (expandedEnvId === deleteConfirmId) setExpandedEnvId(null)
    if (activeEnvironmentId === deleteConfirmId) setActiveEnvironment(null)
    remove.mutate(deleteConfirmId)
    setDeleteConfirmId(null)
  }

  const deleteTarget = environments.find((e) => e.id === deleteConfirmId)

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {!canEdit && (
        <div className="px-2 pt-2">
          <RestrictedAccessNotice resource="variables" />
        </div>
      )}
      <div className="flex-1 overflow-y-auto">
        {environments.length === 0 && (
          <p className="text-xs text-muted-foreground px-3 py-2">No environments yet. Add one below.</p>
        )}
        {environments.map((env) => {
          const isExpanded = expandedEnvId === env.id
          return (
            <div key={env.id} className="border-b border-border/50 last:border-b-0">
              <div
                className={`flex items-center gap-1 px-2 h-8 cursor-pointer ${isExpanded ? 'bg-muted/30' : 'hover:bg-muted/20'}`}
                onClick={(e) => {
                  if ((e.target as HTMLElement).closest('input, button')) return
                  setExpandedEnvId(isExpanded ? null : env.id)
                }}
                role="button"
                aria-expanded={isExpanded}
                aria-label={`Toggle ${env.name} variables`}
              >
                <button
                  className={`w-3 h-3 rounded-full shrink-0 border transition-colors ${activeEnvironmentId === env.id ? 'bg-green-500 border-green-500' : 'border-muted-foreground hover:border-green-500'}`}
                  onClick={(e) => { e.stopPropagation(); handleActivate(env.id) }}
                  aria-label={activeEnvironmentId === env.id ? `Deactivate ${env.name}` : `Activate ${env.name}`}
                />
                {canEdit ? (
                  <Input
                    className="flex-1 h-7 font-mono text-xs border-0 bg-transparent shadow-none focus-visible:ring-0 px-1 cursor-text"
                    defaultValue={env.name}
                    title={env.name}
                    onBlur={(e) => { if (e.target.value.trim() && e.target.value !== env.name) rename.mutate({ id: env.id, name: e.target.value.trim() }) }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
                      if (e.key === 'Escape') {
                        ;(e.target as HTMLInputElement).value = env.name
                        ;(e.target as HTMLInputElement).blur()
                      }
                    }}
                    aria-label="Environment name"
                  />
                ) : (
                  <span className="flex-1 h-7 flex items-center font-mono text-xs px-1 truncate" title={env.name}>{env.name}</span>
                )}
                <button
                  className="shrink-0 text-muted-foreground p-0 hover:text-foreground"
                  onClick={(e) => { e.stopPropagation(); setExpandedEnvId(isExpanded ? null : env.id) }}
                  aria-label={isExpanded ? 'Collapse' : 'Expand'}
                  tabIndex={-1}
                >
                  {isExpanded
                    ? <ChevronDown size={12} />
                    : <ChevronRight size={12} />
                  }
                </button>
                {canEdit && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-6 w-6 p-0 text-muted-foreground hover:text-destructive shrink-0"
                    onClick={(e) => { e.stopPropagation(); setDeleteConfirmId(env.id) }}
                    aria-label={`Delete environment ${env.name}`}
                  >
                    <X className="w-3 h-3" />
                  </Button>
                )}
              </div>
              {isExpanded && (
                <div className="px-2 pb-1 bg-muted/10">
                  <EnvVariables envId={env.id} canEdit={canEdit} />
                </div>
              )}
            </div>
          )
        })}
        {/* Add Environment button inline after list — never separated by empty space */}
        {canEdit && (
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-3 text-xs text-muted-foreground justify-start flex items-center gap-1 mx-1 my-0.5"
            onClick={() => create.mutate({ name: `Environment ${environments.length + 1}` })}
            disabled={create.isPending}
          >
            <Plus size={11} />
            Add Environment
          </Button>
        )}
      </div>

      <Dialog open={deleteConfirmId != null} onOpenChange={(open) => { if (!open) setDeleteConfirmId(null) }}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Delete environment</DialogTitle>
            <DialogDescription>
              Delete environment &ldquo;{deleteTarget?.name}&rdquo;? This will also delete all its variables. This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setDeleteConfirmId(null)}>
              Cancel
            </Button>
            <Button variant="destructive" size="sm" onClick={handleDeleteConfirm} disabled={remove.isPending}>
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

// ── Panel shell ───────────────────────────────────────────────────────────────

const TABS: { id: PanelTab; label: string }[] = [
  { id: 'global', label: 'Global' },
  { id: 'project', label: 'Project' },
  { id: 'environments', label: 'Environments' },
]

export function GlobalVariablesPanel() {
  const activeTab = useUIStore((s) => s.globalVariablesPanelTab)
  const setActiveTab = useUIStore((s) => s.setGlobalVariablesPanelTab)
  const toggleGlobalVariablesPanel = useUIStore((s) => s.toggleGlobalVariablesPanel)

  return (
    <aside className="w-full flex flex-col overflow-hidden" aria-label="Variables">
      <div className="flex items-center h-9 px-3 border-b border-border shrink-0">
        <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide flex-1">Variables</span>
        <button className="h-6 w-6 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
          onClick={toggleGlobalVariablesPanel} aria-label="Close variables panel">
          <X className="w-3 h-3" />
        </button>
      </div>
      <div className="flex h-8 shrink-0 border-b border-border" role="tablist" aria-label="Variable scope">
        {TABS.map((tab) => (
          <button key={tab.id} role="tab" aria-selected={activeTab === tab.id}
            className={`flex-1 text-[10px] font-medium border-b-2 transition-colors ${activeTab === tab.id ? 'border-foreground text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'}`}
            onClick={() => setActiveTab(tab.id)}>
            {tab.label}
          </button>
        ))}
      </div>
      <div className="flex-1 flex flex-col overflow-hidden">
        {activeTab === 'global' && <GlobalTab />}
        {activeTab === 'project' && <ProjectTab />}
        {activeTab === 'environments' && <EnvironmentsTab />}
      </div>
    </aside>
  )
}
