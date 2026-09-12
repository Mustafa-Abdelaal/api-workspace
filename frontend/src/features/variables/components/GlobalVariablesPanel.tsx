import { useState, useEffect } from 'react'
import { X, Plus, ChevronRight, ChevronDown, Columns3, Globe, Info, Eye, EyeOff, AlertTriangle } from 'lucide-react'
import { toast } from 'sonner'
import { useUIStore } from '@/lib/store'
import { isBaseUrlNearMiss, isReservedBaseUrlKey } from '@/lib/interpolation'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { VariableInput } from '@/features/request/components/VariableInput'
import { useAllVariableSuggestions } from '@/hooks/useAllVariableSuggestions'
import { RestrictedAccessNotice } from '@/components/RestrictedAccessNotice'
import { EnvironmentComparisonDialog } from './EnvironmentComparisonDialog'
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
import { useUpdateProject } from '@/features/projects/queries/useProjectMutations'
import { canEditProject } from '@/lib/permissions'
import type { Environment } from '@/types/variable'
import type { VariableSuggestion } from '@/hooks/useAllVariableSuggestions'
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
  useCreateVariableInAllEnvironments,
} from '@/features/variables/queries/useEnvironments'

type PanelTab = 'global' | 'project'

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
          <Input className="w-32 shrink-0 h-7 font-mono text-[13px] font-medium text-foreground" placeholder="variable_name" title={row.key}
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
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* Disclosure: unlike Project/Environment variables (backend-persisted, shared with
          every teammate on the project), Global variables live only in this browser's own
          storage — no API call is ever made for them. Surfacing this up front, rather than
          letting it be discovered via silent data loss on a cleared profile or a new machine,
          matches the care already given this phase's other idle/informational states
          (Phase 6.2 impeccable critique, "Global scope durability" finding). */}
      <div className="flex items-start gap-1.5 px-3 pt-2 pb-1 shrink-0">
        <Info className="h-3 w-3 text-muted-foreground shrink-0 mt-0.5" />
        <p className="text-[10px] text-muted-foreground leading-snug">
          Stored in this browser only — not shared with teammates or synced across devices.
          Use Project variables for anything the team should share.
        </p>
      </div>
      <LocalVariableList rows={globalVariables} onAdd={addGlobalVariable}
        onUpdate={updateGlobalVariable} onRemove={removeGlobalVariable}
        emptyMessage="No global variables yet. Add one below." />
    </div>
  )
}

// ── Shared pending row type ───────────────────────────────────────────────────

interface PendingVar { id: string; key: string; value: string }

// Heuristic for "this variable probably holds a secret" (2026-08-20 UX audit
// P2-11) — an `auth_token` row showed in plain text with no reveal toggle at all,
// unlike the Headers tab's Authorization row. There's no explicit "is secret"
// flag on a variable, so this mirrors the same judgment call a developer makes
// when naming one.
const SECRET_LIKE_KEY = /token|secret|password|passwd|auth|key|credential/i

function looksSecretLike(key: string): boolean {
  return SECRET_LIKE_KEY.test(key)
}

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

// ── Base URL field (pinned — a direct mirror of project.base_url) ─────────────
// 2026-09-12: this used to read/write the *active environment's* own `baseUrl`
// variable, letting Local/Staging/Production point at different hosts — but that
// made this field and Project Settings' Base URL field look like two independent
// values, which was the actual, repeated source of user confusion. `baseUrl` is
// now reserved (see `isReservedBaseUrlKey`): this field IS project.base_url, a
// shortcut for editing the same field Project Settings' Overview tab edits, not a
// second value. Local-state wrapper so VariableInput (controlled) can still use
// the old remount-on-identity-change trick to reset its draft — keyed by project
// id now, not environment id.

function BaseUrlInput({
  initialValue,
  suggestions,
  onCommit,
  placeholder,
}: {
  initialValue: string
  suggestions: VariableSuggestion[]
  onCommit: (value: string) => void
  placeholder?: string
}) {
  const [value, setValue] = useState(initialValue)
  return (
    <VariableInput
      value={value}
      onChange={setValue}
      onBlur={() => onCommit(value)}
      suggestions={suggestions}
      placeholder={placeholder || 'https://api.example.com'}
      aria-label="Project Base URL"
      className="h-7 font-mono text-xs"
      chips
    />
  )
}

// ── Bulk "Add Variable" — seeds a variable into every environment at once ─────

function AddVariableToAllEnvironments({ environments, canEdit }: { environments: Environment[]; canEdit: boolean }) {
  const [adding, setAdding] = useState(false)
  const [draft, setDraft] = useState({ key: '', value: '' })
  const create = useCreateVariableInAllEnvironments(environments)

  if (!canEdit) return null

  function commit() {
    const key = draft.key.trim()
    // `baseUrl` is reserved (see isReservedBaseUrlKey) — a row created here would be
    // filtered out of every environment's variable list immediately, which would look
    // like the row silently vanished. Explain instead of letting that happen.
    if (key && isReservedBaseUrlKey(key)) {
      toast.error('"baseUrl" is reserved for the project\'s own Base URL — edit it in the Base URL field above, or in Project Settings.')
    } else if (key) {
      create.mutate({ key, value: draft.value || null })
    }
    setAdding(false)
    setDraft({ key: '', value: '' })
  }

  if (!adding) {
    return (
      <Button
        variant="ghost"
        size="sm"
        className="h-7 px-2 text-xs text-muted-foreground self-start flex items-center gap-1"
        onClick={() => setAdding(true)}
        disabled={environments.length === 0}
        title={environments.length === 0 ? 'Add an environment first' : 'Creates this variable in every environment below'}
      >
        <Plus size={11} />
        Add Variable
      </Button>
    )
  }

  return (
    <div
      className="flex items-center gap-1"
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) commit() }}
    >
      <Input
        className="w-32 shrink-0 h-7 font-mono text-[13px] font-medium text-foreground"
        placeholder="variable_name"
        value={draft.key}
        autoFocus
        onChange={(e) => setDraft((d) => ({ ...d, key: e.target.value }))}
        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
        aria-label="Variable name"
      />
      <Input
        className="flex-1 h-7 font-mono text-xs"
        placeholder="value (used to seed every environment)"
        value={draft.value}
        onChange={(e) => setDraft((d) => ({ ...d, value: e.target.value }))}
        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
        aria-label="Variable value"
      />
      <Button
        variant="ghost"
        size="sm"
        className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive shrink-0"
        onClick={() => { setAdding(false); setDraft({ key: '', value: '' }) }}
        aria-label="Cancel add variable"
      >
        <X className="w-3 h-3" />
      </Button>
    </div>
  )
}

// ── Environment variables sub-panel ──────────────────────────────────────────

/** Local-state wrapper so a committed row's value field can offer `{{var}}` chips +
 * autocomplete while keeping the same "commit on blur, only if changed" semantics
 * the previous plain `<Input defaultValue>` had. */
function EditableVariableValue({
  initialValue,
  onCommit,
  suggestions,
  secretLike,
}: {
  initialValue: string
  onCommit: (value: string) => void
  suggestions: VariableSuggestion[]
  /** Mask this row behind a reveal toggle by default (2026-08-20 UX audit P2-11) —
   *  matches the Headers tab's Authorization mask/reveal pattern. Still editable
   *  once revealed; this only gates the at-rest display. */
  secretLike?: boolean
}) {
  const [value, setValue] = useState(initialValue)
  const [revealed, setRevealed] = useState(false)

  if (secretLike && !revealed) {
    const masked = value ? '•'.repeat(Math.min(value.length, 24)) : ''
    return (
      <span className="flex-1 h-7 min-w-0 flex items-center gap-1 font-mono text-xs text-muted-foreground">
        <span className="truncate" title="Click to reveal">{masked || '(empty)'}</span>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 w-7 p-0 shrink-0 text-muted-foreground hover:text-foreground"
          onClick={() => setRevealed(true)}
          aria-label="Show variable value"
        >
          <Eye size={12} />
        </Button>
      </span>
    )
  }

  return (
    <span className="flex-1 min-w-0 flex items-center gap-1">
      <VariableInput
        value={value}
        onChange={setValue}
        onBlur={() => { if (value !== initialValue) onCommit(value) }}
        suggestions={suggestions}
        placeholder="value"
        aria-label="Variable value"
        className="flex-1 h-7 font-mono text-xs truncate"
        chips
      />
      {secretLike && (
        <Button
          variant="ghost"
          size="sm"
          className="h-7 w-7 p-0 shrink-0 text-muted-foreground hover:text-foreground"
          onClick={() => setRevealed(false)}
          aria-label="Hide variable value"
        >
          <EyeOff size={12} />
        </Button>
      )}
    </span>
  )
}

/** P0-2: `base_url`/`baseURL`/etc. look like the base-URL mechanism but are just an
 * inert variable — only the exact key `baseUrl` feeds `resolveBaseUrl`. */
function BaseUrlNearMissWarning({ variableKey }: { variableKey: string }) {
  return (
    <span
      className="shrink-0 text-amber-700 dark:text-amber-400"
      title={`"${variableKey}" won't be used as the base URL — only the exact key "baseUrl" is. Rename it to baseUrl, or it will be treated as a normal, unused variable.`}
    >
      <AlertTriangle className="w-3 h-3" />
    </span>
  )
}

function EnvVariables({ envId, canEdit, prefillKey }: { envId: string; canEdit: boolean; prefillKey?: string }) {
  const [pending, setPending] = useState<PendingVar[]>([])
  const { data: vars = [], isLoading } = useEnvironmentVariableList(envId)
  const variableSuggestions = useAllVariableSuggestions()
  const create = useCreateEnvironmentVariable(envId)
  const update = useUpdateEnvironmentVariable(envId)
  const remove = useDeleteEnvironmentVariable(envId)

  // Arriving from an unresolved-variable error's clickable key (Phase 6.2 impeccable
  // critique) — seed a ready-to-type row for it, unless it's already defined here.
  // Waits for `isLoading` to settle before deciding: `vars` used to be reliably warm
  // by the time this ran because `ProjectTab()`'s old pinned Base URL field queried
  // this exact same env's variable list on every render, incidentally pre-fetching it
  // before this component ever mounted. Now that the pinned field is a project.base_url
  // mirror (2026-09-12) and no longer touches environment data at all, that warm cache
  // is gone — `vars` can genuinely still be `[]` (query in flight) the first time this
  // effect fires, which raced a duplicate pending row in for an already-committed key.
  useEffect(() => {
    if (!prefillKey || !canEdit || isLoading) return
    if (vars.some((v) => v.key === prefillKey)) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot per prefillKey arrival (or once loading finishes): no cascading-render risk
    setPending((p) => (p.some((r) => r.key === prefillKey) ? p : [...p, { id: crypto.randomUUID(), key: prefillKey, value: '' }]))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fire once per prefillKey arrival (or once isLoading flips false), not on every `vars`/`pending` change thereafter
  }, [prefillKey, canEdit, isLoading])

  function addPending() { setPending((p) => [...p, { id: crypto.randomUUID(), key: '', value: '' }]) }
  function removePending(id: string) { setPending((p) => p.filter((r) => r.id !== id)) }
  function updatePending(id: string, patch: Partial<Omit<PendingVar, 'id'>>) {
    setPending((p) => p.map((r) => r.id === id ? { ...r, ...patch } : r))
  }
  function commitPending(id: string) {
    const row = pending.find((r) => r.id === id)
    if (!row || !row.key.trim()) { removePending(id); return }
    const key = row.key.trim()
    // `baseUrl` is reserved (see isReservedBaseUrlKey) — a row created here would be
    // filtered out of this list immediately, which would look like it silently vanished.
    // Explain instead of letting that happen.
    if (isReservedBaseUrlKey(key)) {
      toast.error('"baseUrl" is reserved for the project\'s own Base URL — edit it in the Base URL field above, or in Project Settings.')
      removePending(id)
      return
    }
    create.mutate(
      { key, value: row.value || null },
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
          <span className="w-32 shrink-0 h-7 flex items-center font-mono text-[13px] font-medium text-foreground truncate" title={v.key}>{v.key}</span>
          {isBaseUrlNearMiss(v.key) && <BaseUrlNearMissWarning variableKey={v.key} />}
          <MaskedVariableValue value={v.value ?? ''} />
        </div>
      ))}
      {canEdit && vars.map((v) => (
        <div key={v.id} className="flex items-center gap-1">
          <Input className="w-32 shrink-0 h-7 font-mono text-[13px] font-medium text-foreground" placeholder="variable_name" defaultValue={v.key} title={v.key}
            onBlur={(e) => {
              if (e.target.value === v.key) return
              // `baseUrl` is reserved (see isReservedBaseUrlKey) — renaming to it here
              // would make this row vanish (filtered out of the list) rather than
              // become the base URL override it used to. Revert instead of silently
              // dropping the rename.
              if (isReservedBaseUrlKey(e.target.value)) {
                toast.error('"baseUrl" is reserved for the project\'s own Base URL — edit it in the Base URL field above, or in Project Settings.')
                e.target.value = v.key
                return
              }
              update.mutate({ id: v.id, payload: { key: e.target.value } })
            }}
            aria-label="Variable name" />
          {isBaseUrlNearMiss(v.key) && <BaseUrlNearMissWarning variableKey={v.key} />}
          <EditableVariableValue
            initialValue={v.value ?? ''}
            onCommit={(value) => update.mutate({ id: v.id, payload: { value: value || null } })}
            suggestions={variableSuggestions}
            secretLike={looksSecretLike(v.key)}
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
            className="w-32 shrink-0 h-7 font-mono text-[13px] font-medium text-foreground"
            placeholder="variable_name"
            value={pr.key}
            title={pr.key}
            autoFocus
            onChange={(e) => updatePending(pr.id, { key: e.target.value })}
            onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
            aria-label="Variable name"
          />
          {isBaseUrlNearMiss(pr.key) && <BaseUrlNearMissWarning variableKey={pr.key} />}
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

// ── Project tab (environment-organized) ────────────────────────────────────────
// Merges the former separate "Project" (flat, environment-independent variables)
// and "Environments" tabs into one: every project variable now lives inside a
// specific environment. "Add Variable" seeds the same key/value into every
// environment at once; each environment's copy can then diverge independently.

function ProjectTab() {
  const [expandedEnvId, setExpandedEnvId] = useState<string | null>(null)
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null)
  const [compareOpen, setCompareOpen] = useState(false)
  // Captures the key from `pendingVariableKeyToFocus` for the one render where it's needed as
  // an `EnvVariables` prop — the store field itself is cleared right after being read, below.
  const [prefillTarget, setPrefillTarget] = useState<{ envId: string; key: string } | null>(null)

  const selectedProjectId = useUIStore((s) => s.selectedProjectId)
  const activeEnvironmentId = useUIStore((s) => s.activeEnvironmentId)
  const setActiveEnvironment = useUIStore((s) => s.setActiveEnvironment)
  const pendingVariableKeyToFocus = useUIStore((s) => s.pendingVariableKeyToFocus)
  const clearPendingVariableKeyToFocus = useUIStore((s) => s.clearPendingVariableKeyToFocus)
  const { data: projects } = useProjectList()
  const project = projects?.find((p) => p.id === selectedProjectId)
  const canEdit = canEditProject(project?.my_role)

  const { data: environments = [], isLoading } = useEnvironmentList(selectedProjectId)

  // Arrived here via a clickable unresolved-variable key (Phase 6.2 impeccable critique) —
  // jump straight to the governing environment instead of leaving the user to find it.
  // Consumes (clears) the request so re-opening this tab manually doesn't re-trigger it.
  useEffect(() => {
    if (!pendingVariableKeyToFocus || environments.length === 0) return
    const targetEnvId = activeEnvironmentId ?? environments[0].id
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot: pendingVariableKeyToFocus arrives once per navigation from the error banner, no cascading-render risk
    setExpandedEnvId(targetEnvId)
    setPrefillTarget({ envId: targetEnvId, key: pendingVariableKeyToFocus })
    clearPendingVariableKeyToFocus()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fire once per pending key arrival, not on every environments/activeEnvironmentId change
  }, [pendingVariableKeyToFocus, environments.length])
  const create = useCreateEnvironment(selectedProjectId ?? '')
  const rename = useRenameEnvironment(selectedProjectId ?? '')
  const remove = useDeleteEnvironment(selectedProjectId ?? '')
  const activate = useActivateEnvironment(selectedProjectId ?? '')

  // Base URL: a direct mirror of project.base_url — see the note above BaseUrlInput.
  const updateProject = useUpdateProject()
  const variableSuggestions = useAllVariableSuggestions()

  function handleBaseUrlCommit(value: string) {
    if (!project) return
    const trimmed = value.trim()
    if (trimmed !== (project.base_url ?? '')) {
      updateProject.mutate({ id: project.id, payload: { base_url: trimmed || null } })
    }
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

      {/* Base URL — pinned row, a direct shortcut onto project.base_url (Project
          Settings' Overview tab edits the same field). Not an environment-specific
          value — see the note above BaseUrlInput for why. */}
      <div className="flex flex-col gap-1 px-2 pt-2 pb-2 border-b border-border/50 shrink-0">
        <div className="flex items-center gap-1 px-1">
          <Globe className="h-3 w-3 text-muted-foreground shrink-0" />
          <span className="text-[11px] font-medium text-muted-foreground uppercase tracking-wide flex-1">Base URL</span>
          <span title="This is the project's Base URL — the same field Project Settings' Overview tab edits. Editing it here updates that field directly.">
            <Info className="h-3 w-3 text-muted-foreground cursor-default shrink-0" />
          </span>
        </div>
        {!canEdit ? (
          <p className="text-xs font-mono text-muted-foreground px-1 truncate">
            {project?.base_url || 'Not set'}
          </p>
        ) : (
          <BaseUrlInput
            key={project?.id ?? 'none'}
            initialValue={project?.base_url ?? ''}
            suggestions={variableSuggestions}
            onCommit={handleBaseUrlCommit}
          />
        )}
      </div>

      {/* Add Variable — seeds a variable into every environment below at once */}
      <div className="px-2 pt-2 pb-1 border-b border-border/50 shrink-0 flex items-center justify-between gap-1">
        <AddVariableToAllEnvironments environments={environments} canEdit={canEdit} />
        <Button
          variant="ghost"
          size="sm"
          className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground gap-1 shrink-0"
          onClick={() => setCompareOpen(true)}
          disabled={environments.length < 2}
          title={environments.length < 2 ? 'Add a second environment to compare' : 'Compare variables across environments'}
        >
          <Columns3 size={11} />
          Compare
        </Button>
      </div>

      <div className="flex-1 overflow-y-auto">
        {environments.length === 0 && (
          <p className="text-xs text-muted-foreground px-3 py-2">No environments yet. Add one below.</p>
        )}
        {environments.map((env) => {
          const isExpanded = expandedEnvId === env.id
          return (
            <div key={env.id} className="border-b border-border/50 last:border-b-0">
              <div
                // Not role="button": this row hosts several real interactive
                // descendants (activate dot, rename Input, expand toggle, delete)
                // — putting a button role here would nest them inside another
                // interactive element, an invalid ARIA/HTML content model (WCAG
                // 4.1.2). The onClick below is a mouse-only convenience for
                // clicking the row's empty space; the expand/collapse button
                // just below is the real, keyboard-operable control.
                className={`flex items-center gap-1 px-2 h-8 cursor-pointer ${isExpanded ? 'bg-muted/30' : 'hover:bg-muted/20'}`}
                onClick={(e) => {
                  if ((e.target as HTMLElement).closest('input, button')) return
                  setExpandedEnvId(isExpanded ? null : env.id)
                }}
              >
                <button
                  className="group w-6 h-6 shrink-0 flex items-center justify-center rounded-full"
                  onClick={(e) => { e.stopPropagation(); handleActivate(env.id) }}
                  aria-label={activeEnvironmentId === env.id ? `Deactivate ${env.name}` : `Activate ${env.name}`}
                >
                  <span
                    aria-hidden="true"
                    className={`w-3 h-3 rounded-full border transition-colors ${activeEnvironmentId === env.id ? 'bg-green-500 border-green-500' : 'border-muted-foreground group-hover:border-green-500'}`}
                  />
                </button>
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
                  className="shrink-0 w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground"
                  onClick={(e) => { e.stopPropagation(); setExpandedEnvId(isExpanded ? null : env.id) }}
                  aria-label={isExpanded ? 'Collapse' : 'Expand'}
                  aria-expanded={isExpanded}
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
                  <EnvVariables
                    envId={env.id}
                    canEdit={canEdit}
                    prefillKey={prefillTarget?.envId === env.id ? prefillTarget.key : undefined}
                  />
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

      <EnvironmentComparisonDialog
        environments={environments}
        open={compareOpen}
        onOpenChange={setCompareOpen}
      />
    </div>
  )
}

// ── Panel shell ───────────────────────────────────────────────────────────────

const TABS: { id: PanelTab; label: string }[] = [
  { id: 'global', label: 'Global' },
  { id: 'project', label: 'Project' },
]

export function GlobalVariablesPanel() {
  const activeTab = useUIStore((s) => s.globalVariablesPanelTab)
  const setActiveTab = useUIStore((s) => s.setGlobalVariablesPanelTab)
  const toggleGlobalVariablesPanel = useUIStore((s) => s.toggleGlobalVariablesPanel)

  return (
    <aside className="w-full flex flex-col overflow-hidden" aria-label="Variables">
      <div className="flex items-center h-9 px-3 border-b border-border shrink-0">
        <span className="text-[11px] font-medium text-muted-foreground uppercase tracking-wide flex-1">Variables</span>
        <button className="h-6 w-6 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
          onClick={toggleGlobalVariablesPanel} aria-label="Close variables panel">
          <X className="w-3 h-3" />
        </button>
      </div>
      <div className="flex h-8 shrink-0 border-b border-border" role="tablist" aria-label="Variable scope">
        {TABS.map((tab) => (
          <button key={tab.id} role="tab" aria-selected={activeTab === tab.id}
            className={`flex-1 text-[11px] font-medium border-b-2 transition-colors ${activeTab === tab.id ? 'border-foreground text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'}`}
            onClick={() => setActiveTab(tab.id)}>
            {tab.label}
          </button>
        ))}
      </div>
      <div className="flex-1 flex flex-col overflow-hidden">
        {activeTab === 'global' && <GlobalTab />}
        {activeTab === 'project' && <ProjectTab />}
      </div>
    </aside>
  )
}
