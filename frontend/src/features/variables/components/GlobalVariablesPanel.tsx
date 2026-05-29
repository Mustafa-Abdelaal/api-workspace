import { useState } from 'react'
import { X } from 'lucide-react'
import { useUIStore } from '@/lib/store'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { VariableRow } from '@/lib/store'

type PanelTab = 'global' | 'project' | 'environments'

// ── Shared variable row list ──────────────────────────────────────────────────

interface VariableListProps {
  rows: VariableRow[]
  onAdd: () => void
  onUpdate: (id: string, patch: Partial<Omit<VariableRow, 'id'>>) => void
  onRemove: (id: string) => void
  emptyMessage: string
}

function VariableList({ rows, onAdd, onUpdate, onRemove, emptyMessage }: VariableListProps) {
  return (
    <>
      <div className="flex-1 overflow-y-auto p-2 flex flex-col gap-1">
        {rows.length === 0 && (
          <p className="text-xs text-muted-foreground px-1 py-2">{emptyMessage}</p>
        )}
        {rows.map((row) => (
          <div key={row.id} className="flex items-center gap-1">
            <Input
              className="flex-1 h-7 font-mono text-xs"
              placeholder="variable_name"
              value={row.key}
              onChange={(e) => onUpdate(row.id, { key: e.target.value })}
              aria-label="Variable name"
            />
            <Input
              className="flex-1 h-7 font-mono text-xs"
              placeholder="value"
              value={row.value}
              onChange={(e) => onUpdate(row.id, { value: e.target.value })}
              aria-label="Variable value"
            />
            <Button
              variant="ghost"
              size="sm"
              className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive shrink-0"
              onClick={() => onRemove(row.id)}
              aria-label="Remove variable"
            >
              <X className="w-3 h-3" />
            </Button>
          </div>
        ))}
      </div>
      <div className="px-2 pb-2 shrink-0">
        <Button
          variant="ghost"
          size="sm"
          className="h-7 px-2 text-xs text-muted-foreground w-full justify-start"
          onClick={onAdd}
        >
          + Add Variable
        </Button>
      </div>
    </>
  )
}

// ── Global tab ────────────────────────────────────────────────────────────────

function GlobalTab() {
  const globalVariables = useUIStore((s) => s.globalVariables)
  const addGlobalVariable = useUIStore((s) => s.addGlobalVariable)
  const updateGlobalVariable = useUIStore((s) => s.updateGlobalVariable)
  const removeGlobalVariable = useUIStore((s) => s.removeGlobalVariable)

  return (
    <VariableList
      rows={globalVariables}
      onAdd={addGlobalVariable}
      onUpdate={updateGlobalVariable}
      onRemove={removeGlobalVariable}
      emptyMessage="No global variables yet. Add one below."
    />
  )
}

// ── Project tab ───────────────────────────────────────────────────────────────

function ProjectTab() {
  const selectedProjectId = useUIStore((s) => s.selectedProjectId)
  const allProjectVariables = useUIStore((s) => s.projectVariables)
  const addProjectVariable = useUIStore((s) => s.addProjectVariable)
  const updateProjectVariable = useUIStore((s) => s.updateProjectVariable)
  const removeProjectVariable = useUIStore((s) => s.removeProjectVariable)

  if (!selectedProjectId) {
    return (
      <div className="flex-1 p-2">
        <p className="text-xs text-muted-foreground px-1 py-2">
          Select a project to manage its variables.
        </p>
      </div>
    )
  }

  const rows = allProjectVariables[selectedProjectId] ?? []

  return (
    <VariableList
      rows={rows}
      onAdd={() => addProjectVariable(selectedProjectId)}
      onUpdate={(id, patch) => updateProjectVariable(selectedProjectId, id, patch)}
      onRemove={(id) => removeProjectVariable(selectedProjectId, id)}
      emptyMessage="No project variables yet. Add one below."
    />
  )
}

// ── Environments tab ──────────────────────────────────────────────────────────

function EnvironmentsTab() {
  const [editingEnvId, setEditingEnvId] = useState<string | null>(null)

  const environments = useUIStore((s) => s.environments)
  const activeEnvironmentId = useUIStore((s) => s.activeEnvironmentId)
  const addEnvironment = useUIStore((s) => s.addEnvironment)
  const removeEnvironment = useUIStore((s) => s.removeEnvironment)
  const renameEnvironment = useUIStore((s) => s.renameEnvironment)
  const addEnvVariable = useUIStore((s) => s.addEnvVariable)
  const updateEnvVariable = useUIStore((s) => s.updateEnvVariable)
  const removeEnvVariable = useUIStore((s) => s.removeEnvVariable)

  const editingEnv = environments.find((e) => e.id === editingEnvId) ?? null

  function handleRemoveEnv(id: string) {
    if (editingEnvId === id) setEditingEnvId(null)
    removeEnvironment(id)
  }

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* Environment list */}
      <div className="shrink-0 p-2 flex flex-col gap-1 border-b border-border">
        {environments.length === 0 && (
          <p className="text-xs text-muted-foreground px-1 py-1">
            No environments yet. Add one below.
          </p>
        )}
        {environments.map((env) => (
          <div
            key={env.id}
            className={`flex items-center gap-1 rounded px-1 cursor-pointer ${editingEnvId === env.id ? 'bg-muted/40' : 'hover:bg-muted/20'}`}
            onClick={() => setEditingEnvId(env.id === editingEnvId ? null : env.id)}
            aria-label={`Select environment ${env.name}`}
            role="button"
          >
            {activeEnvironmentId === env.id && (
              <span className="w-1.5 h-1.5 rounded-full bg-green-500 shrink-0" aria-label="Active environment indicator" />
            )}
            <Input
              className="flex-1 h-7 font-mono text-xs border-0 bg-transparent shadow-none focus-visible:ring-0 px-0"
              value={env.name}
              onChange={(e) => renameEnvironment(env.id, e.target.value)}
              onClick={(e) => e.stopPropagation()}
              aria-label="Environment name"
            />
            <Button
              variant="ghost"
              size="sm"
              className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive shrink-0"
              onClick={(e) => { e.stopPropagation(); handleRemoveEnv(env.id) }}
              aria-label={`Remove environment ${env.name}`}
            >
              <X className="w-3 h-3" />
            </Button>
          </div>
        ))}
        <Button
          variant="ghost"
          size="sm"
          className="h-7 px-2 text-xs text-muted-foreground w-full justify-start"
          onClick={addEnvironment}
        >
          + Add Environment
        </Button>
      </div>

      {/* Variables for the selected environment */}
      {editingEnv ? (
        <>
          <div className="px-3 pt-2 pb-1 shrink-0">
            <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide">
              {editingEnv.name} Variables
            </span>
          </div>
          <VariableList
            rows={editingEnv.variables}
            onAdd={() => addEnvVariable(editingEnv.id)}
            onUpdate={(varId, patch) => updateEnvVariable(editingEnv.id, varId, patch)}
            onRemove={(varId) => removeEnvVariable(editingEnv.id, varId)}
            emptyMessage="No variables yet. Add one below."
          />
        </>
      ) : (
        <div className="flex-1 p-2">
          <p className="text-xs text-muted-foreground px-1 py-2">
            {environments.length > 0
              ? 'Click an environment to edit its variables.'
              : ''}
          </p>
        </div>
      )}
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
  const [activeTab, setActiveTab] = useState<PanelTab>('global')
  const toggleGlobalVariablesPanel = useUIStore((s) => s.toggleGlobalVariablesPanel)

  return (
    <aside
      className="w-64 shrink-0 border-l border-border flex flex-col overflow-hidden"
      aria-label="Variables"
    >
      {/* Header */}
      <div className="flex items-center h-9 px-3 border-b border-border shrink-0">
        <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide flex-1">
          Variables
        </span>
        <button
          className="h-6 w-6 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
          onClick={toggleGlobalVariablesPanel}
          aria-label="Close variables panel"
        >
          <X className="w-3 h-3" />
        </button>
      </div>

      {/* Tab strip */}
      <div
        className="flex h-8 shrink-0 border-b border-border"
        role="tablist"
        aria-label="Variable scope"
      >
        {TABS.map((tab) => (
          <button
            key={tab.id}
            role="tab"
            aria-selected={activeTab === tab.id}
            className={`flex-1 text-[10px] font-medium border-b-2 transition-colors ${
              activeTab === tab.id
                ? 'border-foreground text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab content */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {activeTab === 'global' && <GlobalTab />}
        {activeTab === 'project' && <ProjectTab />}
        {activeTab === 'environments' && <EnvironmentsTab />}
      </div>
    </aside>
  )
}
