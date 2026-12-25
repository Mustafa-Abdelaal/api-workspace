import { useState, useEffect, useRef, useMemo, type ReactNode } from 'react'
import { X, Plus, UserRoundPen, UserRoundPlus, PencilLine, RotateCcw } from 'lucide-react'
import { toast } from 'sonner'
import { useUIStore } from '@/lib/store'
import { isBaseUrlNearMiss, isReservedBaseUrlKey, usesProjectDefault } from '@/lib/interpolation'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useStoredVariableSuggestions } from '@/hooks/useAllVariableSuggestions'
import { useFocusOnClose } from '@/hooks/useFocusOnClose'
import { useSecretKeyTest } from '@/hooks/useSecretKeyTest'
import { rowSecret } from '@/lib/secretVariables'
import type { Environment, VariableOverride } from '@/types/variable'
import {
  useEnvironmentList,
  useEnvironmentVariableList,
  useCreateEnvironmentVariable,
  useUpdateEnvironmentVariable,
  useDeleteEnvironmentVariable,
} from '@/features/variables/queries/useEnvironments'
import { useProjectVariableList } from '@/features/variables/queries/useProjectVariables'
import { useVariableOverrideList, useCreateVariableOverride } from '@/features/variables/queries/usePersonalVariables'
import { type PendingVar, focusVariableRow, matchesVariableFilter } from './variableRows'
import { MaskedVariableValue, EditableVariableValue, BaseUrlNearMissWarning, VARIABLE_NAME_CELL, VARIABLE_VALUE_CELL } from './VariableRowParts'

/** A shared environment row's way to a personal override (VAR-OVERRIDE-ADD). Overridden here:
 *  **Overridden by you**, a link to that override — without it, editing this shared value would
 *  look like it has no effect for them. Otherwise **Use my own value**, which creates your
 *  override for this environment and jumps to it; for a member who can't edit, the row's only action. */
function OverrideRowAction({
  variableKey,
  envId,
  envName,
  overrides,
  onCreate,
}: {
  variableKey: string
  envId: string
  envName: string
  overrides: VariableOverride[]
  onCreate: (key: string) => void
}) {
  const focusVariableOverride = useUIStore((s) => s.focusVariableOverride)
  const own = overrides.find((o) => o.key === variableKey && o.environment_id === envId)
  const allEnvironments = overrides.find((o) => o.key === variableKey && o.environment_id == null)
  // The override that applies here: this environment's own beats an all-environments one; a blank one is skipped.
  const applying = own?.value ? own : allEnvironments?.value ? allEnvironments : null

  if (applying) {
    return (
      <Button
        variant="ghost"
        size="sm"
        className="h-7 w-7 p-0 shrink-0 text-primary hover:text-primary"
        onClick={() => focusVariableOverride(variableKey, applying.environment_id ?? null)}
        title={`Overridden by you: your own {{${variableKey}}} is used instead of this one, for you only. Click to go to it.`}
        aria-label={`Overridden by you: go to your ${variableKey}`}
      >
        <UserRoundPen className="w-3 h-3" />
      </Button>
    )
  }
  return (
    <Button
      variant="ghost"
      size="sm"
      className="h-7 w-7 p-0 shrink-0 text-muted-foreground hover:text-foreground"
      onClick={() => (own ? focusVariableOverride(variableKey, envId) : onCreate(variableKey))}
      title={`Use my own value: your own {{${variableKey}}} in ${envName}, for you only. Teammates keep this one.`}
      aria-label={`Use my own value for ${variableKey}`}
    >
      <UserRoundPlus className="w-3 h-3" />
    </Button>
  )
}

/** What a secret-like project value looks like where it is only mentioned (never the real value). */
function describeProjectValue(secret: boolean, value: string): string {
  if (!value) return '(empty)'
  return secret ? '•'.repeat(Math.min(value.length, 12)) : value
}

const TAG_CLASS = 'shrink-0 text-[10px] px-1 rounded border'

/** A project variable this environment doesn't set (no row, or an empty one): the project value
 *  shown muted with a "Project default" tag. Editors get "Set for <environment>", which turns the
 *  value into an input; a value typed there is saved by `onSave`, an empty one saves nothing. */
function DefaultVariableRow({
  projectKey,
  projectValue,
  secretLike,
  envName,
  canEdit,
  overrideAction,
  onSave,
}: {
  projectKey: string
  projectValue: string
  /** The project variable is a secret (its Secret switch, else its name). */
  secretLike: boolean
  envName: string
  canEdit: boolean
  overrideAction: ReactNode
  onSave: (key: string, value: string) => void
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const setButtonRef = useRef<HTMLButtonElement>(null)
  // Set once the editor has been saved or cancelled, so the blur that follows its unmounting
  // does not save a second time (or save what Escape cancelled).
  const closedRef = useRef(false)
  // The input replaces the value; hand focus back to the Set-for button when nothing was saved.
  useFocusOnClose(editing, setButtonRef)

  function open() {
    closedRef.current = false
    setDraft('')
    setEditing(true)
  }

  function close(save: boolean) {
    if (closedRef.current) return
    closedRef.current = true
    setEditing(false)
    if (save && draft.trim()) onSave(projectKey, draft)
  }

  return (
    <div data-variable-key={projectKey} className="flex items-center gap-1">
      <span className={`${VARIABLE_NAME_CELL} h-7 flex items-center font-mono text-[13px] font-medium text-muted-foreground truncate`} title={projectKey}>{projectKey}</span>
      {editing ? (
        <Input
          autoFocus
          className={`${VARIABLE_VALUE_CELL} h-7 font-mono text-xs`}
          placeholder={secretLike ? 'value' : projectValue || 'value'}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => close(true)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); close(true) }
            else if (e.key === 'Escape') { e.preventDefault(); close(false) }
          }}
          aria-label="Variable value"
        />
      ) : secretLike && projectValue ? (
        <MaskedVariableValue value={projectValue} />
      ) : (
        <span className={`${VARIABLE_VALUE_CELL} h-7 flex items-center truncate font-mono text-xs text-muted-foreground`} title={projectValue}>
          {projectValue || '(empty)'}
        </span>
      )}
      <span className={`${TAG_CLASS} text-muted-foreground border-border`}>Project default</span>
      {canEdit && (
        <Button
          ref={setButtonRef}
          variant="ghost"
          size="sm"
          className="h-7 w-7 p-0 shrink-0 text-muted-foreground hover:text-foreground"
          onClick={open}
          title={`Set for ${envName}: a shared value the whole team uses`}
          aria-label={`Set ${projectKey} for ${envName}`}
        >
          <PencilLine className="w-3 h-3" />
        </Button>
      )}
      {overrideAction}
    </div>
  )
}

/** `prefill` is one request to show a key here (a new object each time, so picking the same
 *  variable again scrolls to it and focuses it again). */
export function EnvVariables({ env, canEdit, prefill, filter = '' }: {
  env: Environment
  canEdit: boolean
  prefill?: { key: string }
  /** The panel's name filter; hides saved rows only, never a row still being added. */
  filter?: string
}) {
  const envId = env.id
  const [pending, setPending] = useState<PendingVar[]>([])
  // A row that just changed kind (Set for / Reset): focus it once the refreshed list renders it.
  const [focusAfterChange, setFocusAfterChange] = useState<{ key: string; kind: 'own' | 'default' } | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const { data: vars = [], isLoading: envVarsLoading, isFetching: envVarsFetching } = useEnvironmentVariableList(envId)
  const selectedProjectId = useUIStore((s) => s.selectedProjectId)
  const { data: projectVars = [], isLoading: projectVarsLoading } = useProjectVariableList(selectedProjectId)
  const focusVariableOverride = useUIStore((s) => s.focusVariableOverride)
  const { data: overrides = [] } = useVariableOverrideList(selectedProjectId)
  const createOverride = useCreateVariableOverride(selectedProjectId ?? '')
  // Your private `local` environment is yours alone already, so it offers no personal override.
  const offersOverride = selectedProjectId != null && !env.is_local
  function createOwnValue(key: string) {
    createOverride.mutate(
      { key, value: null, environment_id: envId },
      { onSuccess: () => focusVariableOverride(key, envId) },
    )
  }
  const overrideAction = (key: string) =>
    offersOverride && (
      <OverrideRowAction variableKey={key} envId={envId} envName={env.name} overrides={overrides} onCreate={createOwnValue} />
    )
  const variableSuggestions = useStoredVariableSuggestions()
  const isSecretKey = useSecretKeyTest(selectedProjectId, vars)
  const create = useCreateEnvironmentVariable(envId)
  const update = useUpdateEnvironmentVariable(envId)
  const { data: projectEnvironments = [] } = useEnvironmentList(selectedProjectId)
  // A private `local` environment mirrors no other: removing a key there removes only that row.
  const remove = useDeleteEnvironmentVariable(
    envId,
    env.is_local ? [] : projectEnvironments.filter((e) => e.id !== envId).map((e) => e.id),
    env.is_local,
  )

  // Default vs custom is decided by `usesProjectDefault` alone — the rule Send uses — so this
  // list never disagrees with what a request resolves. Own rows are the environment's real
  // values; a row left empty for a project key is hidden and its project value listed instead.
  const projectKeys = useMemo(() => new Set(projectVars.map((v) => v.key.trim())), [projectVars])
  const ownRows = useMemo(() => vars.filter((v) => !usesProjectDefault(v.key, v.value, projectKeys)), [vars, projectKeys])
  const hiddenRowIds = useMemo(
    () => new Map(vars.filter((v) => usesProjectDefault(v.key, v.value, projectKeys)).map((v) => [v.key.trim(), v.id])),
    [vars, projectKeys],
  )
  const defaultRows = useMemo(() => {
    const ownKeys = new Set(ownRows.map((v) => v.key.trim()))
    return projectVars.filter((pv) => pv.key.trim() && !ownKeys.has(pv.key.trim()))
  }, [projectVars, ownRows])
  const isLoading = envVarsLoading || projectVarsLoading

  // Arriving from an unresolved-variable error's clickable key (Phase 6.2 impeccable
  // critique) — seed a ready-to-type row for it, unless it's already defined here.
  // Waits for `isLoading` to settle before deciding: `vars` used to be reliably warm
  // by the time this ran because `ProjectTab()`'s old pinned Base URL field queried
  // this exact same env's variable list on every render, incidentally pre-fetching it
  // before this component ever mounted. Now that the pinned field is a project.base_url
  // mirror (2026-09-12) and no longer touches environment data at all, that warm cache
  // is gone — `vars` can genuinely still be `[]` (query in flight) the first time this
  // effect fires, which raced a duplicate pending row in for an already-committed key.
  // A key already listed here — one of the environment's own values or a project default
  // (a Search everywhere result) — is scrolled to and focused instead.
  useEffect(() => {
    if (!prefill || isLoading) return
    const prefillKey = prefill.key
    if (ownRows.some((v) => v.key === prefillKey) || defaultRows.some((pv) => pv.key === prefillKey)) {
      focusVariableRow(rootRef.current, prefillKey)
      return
    }
    if (!canEdit) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot per prefill request (or once loading finishes): no cascading-render risk
    setPending((p) => (p.some((r) => r.key === prefillKey) ? p : [...p, { id: crypto.randomUUID(), key: prefillKey, value: '' }]))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fire once per prefill request (or once isLoading flips false), not on every `vars`/`pending` change thereafter
  }, [prefill, canEdit, isLoading])

  // After Set for / Reset the row changes kind and the control that had focus unmounts: once the
  // refreshed list shows the row in its new kind, move focus onto it — but only if focus is
  // still lost (on the page body) or inside this list: someone who has already moved on to
  // another field keeps typing there, not into the key of the row that just appeared. The
  // request is dropped once the list has settled without showing the row (a failed refetch).
  useEffect(() => {
    if (!focusAfterChange) return
    const rows = focusAfterChange.kind === 'own' ? ownRows : defaultRows
    if (!rows.some((r) => r.key.trim() === focusAfterChange.key)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot: drops a request the refreshed list never honoured
      if (!envVarsFetching) setFocusAfterChange(null)
      return
    }
    const active = document.activeElement
    if (active == null || active === document.body || rootRef.current?.contains(active)) {
      focusVariableRow(rootRef.current, focusAfterChange.key)
    }
    setFocusAfterChange(null)
  }, [focusAfterChange, ownRows, defaultRows, envVarsFetching])

  function addPending() { setPending((p) => [...p, { id: crypto.randomUUID(), key: '', value: '' }]) }
  function removePending(id: string) { setPending((p) => p.filter((r) => r.id !== id)) }
  function updatePending(id: string, patch: Partial<Omit<PendingVar, 'id'>>) {
    setPending((p) => p.map((r) => r.id === id ? { ...r, ...patch } : r))
  }
  /** Saves a value for `key` in this environment: fills the hidden empty row when there is one
   *  (a second row with the same key would be rejected), otherwise creates the row. */
  function saveValue(key: string, value: string | null, onSuccess: () => void) {
    const hiddenId = hiddenRowIds.get(key)
    // mutateAsync, not mutate(…, { onSuccess }): TanStack runs a per-call onSuccess only for the
    // latest call on a mutation, so a second save in flight would leave this one's callback unrun.
    // The hook's own onError already shows the failure.
    const saved = hiddenId ? update.mutateAsync({ id: hiddenId, payload: { value } }) : create.mutateAsync({ key, value })
    saved.then(onSuccess, () => undefined)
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
    saveValue(key, row.value || null, () => removePending(id))
  }
  function setForEnvironment(key: string, value: string) {
    saveValue(key, value, () => setFocusAfterChange({ key, kind: 'own' }))
  }
  // Never deletes: removing the key would remove it from every environment. An empty value
  // makes this environment use the project value again.
  function resetToProjectDefault(rowId: string, key: string) {
    update.mutate({ id: rowId, payload: { value: null } }, { onSuccess: () => setFocusAfterChange({ key, kind: 'default' }) })
  }

  if (isLoading) return <p className="text-xs text-muted-foreground px-2 py-1">Loading…</p>

  /** The "Custom here" tag, and under the row the project value it replaces. */
  const customTag = <span className={`${TAG_CLASS} text-primary border-primary/40`}>Custom here</span>
  const replacedDefault = (key: string) => {
    const projectVar = projectVars.find((pv) => pv.key.trim() === key.trim())
    if (!projectVar) return null
    return (
      // Starts at the row's left edge: the name cell grows with the panel while this line has no tag
      // or buttons beside it, so an indent could never keep it under the value cell. "Project default:"
      // already says what the value is.
      <p className="pl-1 text-[11px] text-muted-foreground truncate">
        {`Project default: ${describeProjectValue(isSecretKey(key), projectVar.value ?? '')}`}
      </p>
    )
  }

  // Filtered for display only: `ownRows` and `defaultRows` stay whole for the logic above.
  const visibleOwnRows = ownRows.filter((v) => matchesVariableFilter(v.key, filter))
  const visibleDefaultRows = defaultRows.filter((pv) => matchesVariableFilter(pv.key, filter))

  return (
    <div ref={rootRef} className="flex flex-col gap-1 py-1">
      {ownRows.length === 0 && defaultRows.length === 0 && pending.length === 0 && (
        <p className="text-xs text-muted-foreground px-1 py-1">No variables yet.</p>
      )}
      {ownRows.length + defaultRows.length > 0 && visibleOwnRows.length + visibleDefaultRows.length === 0 && (
        <p className="text-xs text-muted-foreground px-1 py-1">No match</p>
      )}
      {!canEdit && visibleOwnRows.map((v) => (
        <div key={v.id} data-variable-key={v.key}>
          <div className="flex items-center gap-1">
            <span className={`${VARIABLE_NAME_CELL} h-7 flex items-center font-mono text-[13px] font-medium text-foreground truncate`} title={v.key}>{v.key}</span>
            {isBaseUrlNearMiss(v.key) && <BaseUrlNearMissWarning variableKey={v.key} />}
            <MaskedVariableValue value={v.value ?? ''} />
            {projectKeys.has(v.key.trim()) && customTag}
            {overrideAction(v.key)}
          </div>
          {replacedDefault(v.key)}
        </div>
      ))}
      {canEdit && visibleOwnRows.map((v) => (
        <div key={v.id} data-variable-key={v.key}>
          <div className="flex items-center gap-1">
            <Input className={`${VARIABLE_NAME_CELL} h-7 font-mono text-[13px] font-medium text-foreground`} placeholder="variable_name" defaultValue={v.key} title={v.key}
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
              secretLike={isSecretKey(v.key)}
              variableKey={v.key}
              ownSecret={rowSecret(v)}
              otherCopies="the project variable, another environment or your override"
              onSecretChange={(secret) => update.mutate({ id: v.id, payload: { is_secret: secret } })}
            />
            {projectKeys.has(v.key.trim()) && customTag}
            {overrideAction(v.key)}
            {projectKeys.has(v.key.trim()) && (
              <Button variant="ghost" size="sm" className="h-7 w-7 p-0 shrink-0 text-muted-foreground hover:text-foreground"
                onClick={() => resetToProjectDefault(v.id, v.key.trim())}
                title={`Reset to project default: ${env.name} uses the project value again`}
                aria-label={`Reset ${v.key} to project default`}>
                <RotateCcw className="w-3 h-3" />
              </Button>
            )}
            <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive shrink-0"
              onClick={() => remove.mutate(v)}
              title={env.is_local ? `Remove ${v.key}` : `Remove ${v.key} from every environment`}
              aria-label={env.is_local ? `Remove ${v.key}` : `Remove ${v.key} from every environment`}>
              <X className="w-3 h-3" />
            </Button>
          </div>
          {replacedDefault(v.key)}
        </div>
      ))}
      {visibleDefaultRows.map((pv) => (
        <DefaultVariableRow
          key={`default-${pv.key}`}
          projectKey={pv.key.trim()}
          projectValue={pv.value ?? ''}
          secretLike={isSecretKey(pv.key.trim())}
          envName={env.name}
          canEdit={canEdit}
          overrideAction={overrideAction(pv.key.trim())}
          onSave={setForEnvironment}
        />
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
            className={`${VARIABLE_NAME_CELL} h-7 font-mono text-[13px] font-medium text-foreground`}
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
            className={`${VARIABLE_VALUE_CELL} h-7 font-mono text-xs truncate`}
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
