import { useState, useEffect, useMemo, useRef } from 'react'
import { X, Plus, ChevronRight, ChevronDown, Columns3, Globe, Info, Eye, EyeOff, AlertTriangle, Lock, UserRoundPen } from 'lucide-react'
import { toast } from 'sonner'
import { useUIStore, setChosenNoEnvironment } from '@/lib/store'
import { isBaseUrlNearMiss, isReservedBaseUrlKey, unwrapVariableKey } from '@/lib/interpolation'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { VariableInput } from '@/features/request/components/VariableInput'
import { useAllVariableSuggestions } from '@/hooks/useAllVariableSuggestions'
import { useGoverningEnvironment } from '@/hooks/useGoverningEnvironment'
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
import { useProjectList } from '@/features/projects/queries/useProjectList'
import { useUpdateProject } from '@/features/projects/queries/useProjectMutations'
import { canEditProject } from '@/lib/permissions'
import type { Environment, VariableOverride } from '@/types/variable'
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
import { ApiError } from '@/lib/api'
import { useProjectVariableList } from '@/features/variables/queries/useProjectVariables'
import {
  useGlobalVariableList,
  useCreateGlobalVariable,
  useUpdateGlobalVariable,
  useDeleteGlobalVariable,
  useVariableOverrideList,
  useCreateVariableOverride,
  useUpdateVariableOverride,
  useDeleteVariableOverride,
} from '@/features/variables/queries/usePersonalVariables'
import { handleTablistKeyDown } from '@/lib/tablistKeys'
import { formatExactTime, formatRelativeTime } from '@/lib/formatTime'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

type PanelTab = 'global' | 'project'

// ── Global tab ────────────────────────────────────────────────────────────────
// Everything on this tab is private to the signed-in user and stored on their account
// (`/api/global-variables`, `/api/projects/:id/variable-overrides`), so it follows them
// between the web and desktop builds and is never visible to teammates.

/** Shared (environment + project) variable keys of `projectId` — what a personal
 *  override can target. Environment keys come from the governing environment, falling
 *  back to the first one: the backend keeps every environment of a project on the same
 *  key set, so any one of them lists them all. */
function useOverridableVariables(projectId: string | null): VariableSuggestion[] {
  const { environmentId } = useGoverningEnvironment(projectId)
  const { data: environments = [] } = useEnvironmentList(projectId)
  const { data: envVars = [] } = useEnvironmentVariableList(environmentId ?? environments[0]?.id ?? null)
  const { data: projectVars = [] } = useProjectVariableList(projectId)

  return useMemo(() => {
    const seen = new Set<string>()
    const out: VariableSuggestion[] = []
    for (const v of envVars) {
      const k = v.key.trim()
      if (!k || seen.has(k)) continue
      seen.add(k)
      out.push({ key: k, value: v.value ?? '', scope: 'env' })
    }
    for (const v of projectVars) {
      const k = v.key.trim()
      if (!k || seen.has(k)) continue
      seen.add(k)
      out.push({ key: k, value: v.value ?? '', scope: 'project' })
    }
    return out
  }, [envVars, projectVars])
}

function GlobalTab() {
  const selectedProjectId = useUIStore((s) => s.selectedProjectId)
  const { data: projects } = useProjectList()
  const project = projects?.find((p) => p.id === selectedProjectId)

  const [pending, setPending] = useState<PendingVar[]>([])
  // Pending rows already turned into an override via the `{{` picker — their row
  // unmounts right after, and a trailing blur must not also save them as a global.
  const convertedPendingIds = useRef(new Set<string>())
  const [focusOverrideKey, setFocusOverrideKey] = useState<string | null>(null)

  const { data: globals = [], isLoading } = useGlobalVariableList()
  const { data: overrides = [] } = useVariableOverrideList(selectedProjectId)
  const variableSuggestions = useAllVariableSuggestions()
  const overridable = useOverridableVariables(selectedProjectId)

  // Arrived from a Search everywhere result: scroll to that row and focus it, once.
  const listRef = useRef<HTMLDivElement>(null)
  const pendingGlobalVariableKeyToFocus = useUIStore((s) => s.pendingGlobalVariableKeyToFocus)
  const clearPendingGlobalVariableKeyToFocus = useUIStore((s) => s.clearPendingGlobalVariableKeyToFocus)
  useEffect(() => {
    if (!pendingGlobalVariableKeyToFocus || isLoading) return
    focusVariableRow(listRef.current, pendingGlobalVariableKeyToFocus)
    clearPendingGlobalVariableKeyToFocus()
  }, [pendingGlobalVariableKeyToFocus, isLoading, clearPendingGlobalVariableKeyToFocus])
  // The `{{` picker creates an all-environments override, so a key already overridden
  // for every environment isn't offered again; per-environment ones still can be added.
  const overrideTargets = useMemo(
    () => overridable.filter((v) => !overrides.some((o) => o.key === v.key && o.environment_id == null)),
    [overridable, overrides],
  )

  const create = useCreateGlobalVariable()
  const update = useUpdateGlobalVariable()
  const remove = useDeleteGlobalVariable()
  const createOverride = useCreateVariableOverride(selectedProjectId ?? '')

  function addPending() { setPending((p) => [...p, { id: crypto.randomUUID(), key: '', value: '' }]) }
  function removePending(id: string) { setPending((p) => p.filter((r) => r.id !== id)) }
  function updatePending(id: string, patch: Partial<Omit<PendingVar, 'id'>>) {
    setPending((p) => p.map((r) => r.id === id ? { ...r, ...patch } : r))
  }

  function convertToOverride(row: PendingVar, key: string) {
    if (!selectedProjectId) return
    convertedPendingIds.current.add(row.id)
    removePending(row.id)
    createOverride.mutate(
      { key, value: row.value || null },
      {
        onSuccess: () => {
          setFocusOverrideKey(key)
          toast.success(`Overriding {{${key}}} for you only`)
        },
      },
    )
  }

  function commitPending(id: string) {
    if (convertedPendingIds.current.has(id)) return
    const row = pending.find((r) => r.id === id)
    if (!row || !row.key.trim()) { removePending(id); return }
    const trimmed = row.key.trim()
    const key = unwrapVariableKey(trimmed)
    // A fully typed `{{sharedKey}}` means the same as picking it from the dropdown.
    if (key !== trimmed) {
      if (overrideTargets.some((v) => v.key === key)) {
        convertToOverride(row, key)
      } else {
        toast.error(
          overrides.some((o) => o.key === key && o.environment_id == null)
            ? `You already override {{${key}}} — edit it below.`
            : `${project?.name ?? 'This project'} has no shared variable named "${key}". Pick one from the list, or remove the braces to add a global variable.`,
        )
      }
      return
    }
    // Anything else still carrying braces is a half-typed override, not a name.
    if (key.includes('{') || key.includes('}')) {
      toast.error('Pick a shared variable from the list to override it, or remove the braces to add a global variable.')
      return
    }
    create.mutate(
      { key, value: row.value || null },
      { onSuccess: () => removePending(id) },
    )
  }

  const overrideHint = project && overrideTargets.length > 0

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <div className="flex items-start gap-1.5 px-3 pt-2 pb-1 shrink-0">
        <Lock className="h-3 w-3 text-muted-foreground shrink-0 mt-0.5" />
        <p className="text-[10px] text-muted-foreground leading-snug">
          Private to your account and synced across the web and desktop apps. Teammates never
          see these — use Project variables for anything the team should share.
        </p>
      </div>

      <div className="flex-1 overflow-y-auto">
        <div ref={listRef} className="p-2 flex flex-col gap-1">
          {isLoading && <p className="text-xs text-muted-foreground px-1 py-2">Loading…</p>}
          {!isLoading && globals.length === 0 && pending.length === 0 && (
            <p className="text-xs text-muted-foreground px-1 py-2">No global variables yet. Add one below.</p>
          )}
          {globals.map((v) => (
            <div key={v.id} data-variable-key={v.key} className="flex items-center gap-1">
              <Input
                className="w-32 shrink-0 h-7 font-mono text-[13px] font-medium text-foreground"
                placeholder="variable_name"
                defaultValue={v.key}
                title={v.key}
                onBlur={(e) => {
                  const next = e.target.value.trim()
                  if (!next) { e.target.value = v.key; return }
                  if (next !== v.key) update.mutate({ id: v.id, payload: { key: next } })
                }}
                onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
                aria-label="Variable name"
              />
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
          {pending.map((pr) => (
            <div
              key={pr.id}
              className="flex items-center gap-1"
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) commitPending(pr.id)
              }}
            >
              <div className="w-32 shrink-0">
                <VariableInput
                  value={pr.key}
                  onChange={(key) => updatePending(pr.id, { key })}
                  suggestions={overrideTargets}
                  onSelectSuggestion={(s) => convertToOverride(pr, s.key)}
                  placeholder="variable_name"
                  autoFocus
                  onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
                  aria-label="Variable name"
                  className="h-7 px-2 text-[13px] font-medium"
                />
              </div>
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
          {pending.length > 0 && overrideHint && (
            <p className="text-[10px] text-muted-foreground px-1 leading-snug">
              Start the name with <span className="font-mono text-foreground">{'{{'}</span> to override one of{' '}
              {project.name}&apos;s shared variables with your own value instead.
            </p>
          )}
          {/* Add button inline after last row — never separated by empty space */}
          <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-muted-foreground self-start flex items-center gap-1 mt-0.5" onClick={addPending}>
            <Plus size={11} />
            Add Variable
          </Button>
        </div>

        {selectedProjectId && project && (
          <VariableOverridesSection
            projectId={selectedProjectId}
            projectName={project.name}
            overrides={overrides}
            overridable={overridable}
            focusKey={focusOverrideKey}
            onFocused={() => setFocusOverrideKey(null)}
          />
        )}
      </div>
    </div>
  )
}

// ── Personal overrides of the selected project's shared variables ─────────────

/** The scope picker's value for an all-environments override (`environment_id` null). */
const ALL_ENVIRONMENTS = '__all__'

function VariableOverridesSection({
  projectId,
  projectName,
  overrides,
  overridable,
  focusKey,
  onFocused,
}: {
  projectId: string
  projectName: string
  overrides: VariableOverride[]
  overridable: VariableSuggestion[]
  /** Key of an override just created from the `{{` picker — its value field takes focus. */
  focusKey: string | null
  onFocused: () => void
}) {
  const variableSuggestions = useAllVariableSuggestions()
  const { data: environments = [] } = useEnvironmentList(projectId)
  const update = useUpdateVariableOverride(projectId)
  const remove = useDeleteVariableOverride(projectId)

  useEffect(() => {
    if (focusKey && overrides.some((o) => o.key === focusKey)) onFocused()
  }, [focusKey, overrides, onFocused])

  const environmentName = (id: string | null) =>
    id == null ? 'All environments' : (environments.find((e) => e.id === id)?.name ?? 'Deleted environment')
  // Grouped by key, the all-environments row first, so a key's per-environment values sit together.
  const sorted = [...overrides].sort(
    (a, b) =>
      a.key.localeCompare(b.key) ||
      Number(a.environment_id != null) - Number(b.environment_id != null) ||
      environmentName(a.environment_id).localeCompare(environmentName(b.environment_id)),
  )

  function moveTo(override: VariableOverride, environmentId: string | null) {
    if ((override.environment_id ?? null) === environmentId) return
    if (overrides.some((o) => o.id !== override.id && o.key === override.key && (o.environment_id ?? null) === environmentId)) {
      toast.error(`You already have your own {{${override.key}}} for ${environmentName(environmentId)} — edit that row instead.`)
      return
    }
    update.mutate({ id: override.id, payload: { environment_id: environmentId } })
  }

  return (
    <section className="border-t border-border/50 p-2 flex flex-col gap-1" aria-label={`Your overrides for ${projectName}`}>
      <div className="flex items-center gap-1 px-1 h-6">
        <UserRoundPen className="h-3 w-3 text-muted-foreground shrink-0" />
        <span className="text-[11px] font-medium text-muted-foreground uppercase tracking-wide truncate" title={projectName}>
          Your overrides · {projectName}
        </span>
        <span
          className="ml-auto"
          title="Replaces a shared variable's value for you only — in every environment of this project, or in just one. One environment's own override beats an all-environments one. Checked before environment and project variables everywhere a variable is resolved. Teammates keep using the shared value. Leave an override blank to fall back to the shared value."
        >
          <Info className="h-3 w-3 text-muted-foreground cursor-default shrink-0" />
        </span>
      </div>
      {overrides.length === 0 && (
        <p className="text-xs text-muted-foreground px-1 py-1 leading-snug">
          None yet. Add a variable above and type <span className="font-mono text-foreground">{'{{'}</span> in its
          name to swap one of this project&apos;s shared values — say, a login — for your own. Or hover any{' '}
          <span className="font-mono text-foreground">{'{{variable}}'}</span> in a request or Workflow and type your value there.
        </p>
      )}
      {sorted.map((o) => {
        const shared = overridable.find((v) => v.key === o.key)
        return (
          // Two lines: the panel is too narrow for name, scope and value side by side.
          <div key={o.id} className="flex flex-col gap-0.5">
            <div className="flex items-center gap-1">
              <span
                className="w-32 shrink-0 h-7 px-3 flex items-center font-mono text-[13px] font-medium text-foreground truncate"
                title={shared ? `Overrides the shared {{${o.key}}}` : `{{${o.key}}} is not currently a shared variable in ${projectName} — this override still applies wherever {{${o.key}}} is used`}
              >
                {o.key}
              </span>
              {!shared && (
                <span className="shrink-0 text-amber-700 dark:text-amber-400" title={`No shared variable named "${o.key}" in ${projectName} right now — it may have been renamed or removed, or only ever existed as your own value.`}>
                  <AlertTriangle className="w-3 h-3" />
                </span>
              )}
              <EditableVariableValue
                initialValue={o.value ?? ''}
                onCommit={(value) => update.mutate({ id: o.id, payload: { value: value || null } })}
                suggestions={variableSuggestions}
                secretLike={looksSecretLike(o.key)}
                placeholder="blank = use shared value"
                autoFocus={focusKey === o.key && o.environment_id == null}
              />
              <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive shrink-0"
                onClick={() => remove.mutate(o.id)}
                aria-label={o.environment_id ? `Remove override of ${o.key} in ${environmentName(o.environment_id)}` : `Remove override of ${o.key}`}>
                <X className="w-3 h-3" />
              </Button>
            </div>
            <div className="flex items-center gap-1 pl-3">
              <span className="text-[10px] text-muted-foreground shrink-0">Applies in</span>
              <Select
                value={o.environment_id ?? ALL_ENVIRONMENTS}
                onValueChange={(next) => moveTo(o, next === ALL_ENVIRONMENTS ? null : (next as string))}
              >
                <SelectTrigger size="sm" className="data-[size=sm]:h-6 w-auto max-w-[180px] py-0 text-[11px]" aria-label={`Where your ${o.key} applies`}>
                  <SelectValue>
                    <span className="truncate">{environmentName(o.environment_id ?? null)}</span>
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_ENVIRONMENTS} className="text-xs">All environments</SelectItem>
                  {environments.map((e) => (
                    <SelectItem key={e.id} value={e.id} className="text-xs">{e.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        )
      })}
    </section>
  )
}

// ── Shared pending row type ───────────────────────────────────────────────────

interface PendingVar { id: string; key: string; value: string }

/** Scrolls the committed row for `key` (marked `data-variable-key`) into view and focuses its
 *  first control — the name field for an editor, the reveal button for a read-only row. */
function focusVariableRow(container: HTMLElement | null, key: string) {
  const row = Array.from(container?.querySelectorAll<HTMLElement>('[data-variable-key]') ?? []).find(
    (el) => el.dataset.variableKey === key,
  )
  if (!row) return
  row.scrollIntoView?.({ block: 'nearest' })
  row.querySelector<HTMLElement>('input, button')?.focus()
}

// Heuristic for "this variable probably holds a secret" (2026-08-20 UX audit
// P2-11) — an `auth_token` row showed in plain text with no reveal toggle at all,
// unlike the Headers tab's Authorization row. There's no explicit "is secret"
// flag on a variable, so this mirrors the same judgment call a developer makes
// when naming one.
const SECRET_LIKE_KEY = /token|secret|password|passwd|auth|key|credential/i

/** "expires in 23 hours" for a local environment; "expires soon" in its last minute and once it is
 *  past due but the hourly purge hasn't run yet (ADR 037 §4). */
function formatExpiry(expiresAt: string, now: number = Date.now()): string {
  const left = new Date(expiresAt).getTime() - now
  if (left <= 60 * 1000) return 'expires soon'
  const hour = 60 * 60 * 1000
  // Whole hours, capped at 23: at 24 hours `formatRelativeTime` would say "tomorrow".
  if (left >= hour) {
    const hours = Math.min(23, Math.floor(left / hour))
    return `expires in ${hours} ${hours === 1 ? 'hour' : 'hours'}`
  }
  return `expires ${formatRelativeTime(expiresAt, now)}`
}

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
  placeholder = 'value',
  autoFocus = false,
}: {
  initialValue: string
  onCommit: (value: string) => void
  suggestions: VariableSuggestion[]
  placeholder?: string
  /** Focus the field on mount (revealed, even when `secretLike`). */
  autoFocus?: boolean
  /** Mask this row behind a reveal toggle by default (2026-08-20 UX audit P2-11) —
   *  matches the Headers tab's Authorization mask/reveal pattern. Still editable
   *  once revealed; this only gates the at-rest display. */
  secretLike?: boolean
}) {
  const [value, setValue] = useState(initialValue)
  const [revealed, setRevealed] = useState(autoFocus)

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
        placeholder={placeholder}
        aria-label="Variable value"
        className="flex-1 h-7 font-mono text-xs truncate"
        autoFocus={autoFocus}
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

/** Marks a shared variable the signed-in user has personally overridden — without it,
 *  editing this shared value would look like it has no effect for them. */
function OverriddenByYouMarker({ variableKey }: { variableKey: string }) {
  return (
    <span
      className="shrink-0 text-primary"
      title={`You've overridden {{${variableKey}}} — your own value (Global tab → Your overrides) is used instead of this one, for you only.`}
      aria-label={`Overridden by you`}
    >
      <UserRoundPen className="w-3 h-3" />
    </span>
  )
}

/** `prefill` is one request to show a key here (a new object each time, so picking the same
 *  variable again scrolls to it and focuses it again). */
function EnvVariables({ envId, canEdit, prefill }: { envId: string; canEdit: boolean; prefill?: { key: string } }) {
  const [pending, setPending] = useState<PendingVar[]>([])
  const rootRef = useRef<HTMLDivElement>(null)
  const { data: vars = [], isLoading } = useEnvironmentVariableList(envId)
  const selectedProjectId = useUIStore((s) => s.selectedProjectId)
  const { data: overrides = [] } = useVariableOverrideList(selectedProjectId)
  // Only an override that applies in this environment (its own, or an all-environments one).
  const isOverridden = (key: string) =>
    overrides.some((o) => o.key === key && !!o.value && (o.environment_id == null || o.environment_id === envId))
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
  // A key already defined here (a Search everywhere result) is scrolled to and focused instead.
  useEffect(() => {
    if (!prefill || isLoading) return
    const prefillKey = prefill.key
    if (vars.some((v) => v.key === prefillKey)) {
      focusVariableRow(rootRef.current, prefillKey)
      return
    }
    if (!canEdit) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot per prefill request (or once loading finishes): no cascading-render risk
    setPending((p) => (p.some((r) => r.key === prefillKey) ? p : [...p, { id: crypto.randomUUID(), key: prefillKey, value: '' }]))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fire once per prefill request (or once isLoading flips false), not on every `vars`/`pending` change thereafter
  }, [prefill, canEdit, isLoading])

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
    <div ref={rootRef} className="flex flex-col gap-1 py-1">
      {vars.length === 0 && pending.length === 0 && (
        <p className="text-xs text-muted-foreground px-1 py-1">No variables yet.</p>
      )}
      {!canEdit && vars.map((v) => (
        <div key={v.id} data-variable-key={v.key} className="flex items-center gap-1">
          <span className="w-32 shrink-0 h-7 flex items-center font-mono text-[13px] font-medium text-foreground truncate" title={v.key}>{v.key}</span>
          {isBaseUrlNearMiss(v.key) && <BaseUrlNearMissWarning variableKey={v.key} />}
          {isOverridden(v.key) && <OverriddenByYouMarker variableKey={v.key} />}
          <MaskedVariableValue value={v.value ?? ''} />
        </div>
      ))}
      {canEdit && vars.map((v) => (
        <div key={v.id} data-variable-key={v.key} className="flex items-center gap-1">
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
          {isOverridden(v.key) && <OverriddenByYouMarker variableKey={v.key} />}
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
  const pendingVariableEnvironmentIdToFocus = useUIStore((s) => s.pendingVariableEnvironmentIdToFocus)
  const clearPendingVariableKeyToFocus = useUIStore((s) => s.clearPendingVariableKeyToFocus)
  const { data: projects } = useProjectList()
  const project = projects?.find((p) => p.id === selectedProjectId)
  const canEdit = canEditProject(project)

  const { data: environments = [], isLoading } = useEnvironmentList(selectedProjectId)

  // Arrived here via a clickable unresolved-variable key (Phase 6.2 impeccable critique) —
  // jump straight to the governing environment instead of leaving the user to find it.
  // Consumes (clears) the request so re-opening this tab manually doesn't re-trigger it.
  // A Search everywhere variable result names its own environment, which wins.
  useEffect(() => {
    if (!pendingVariableKeyToFocus || environments.length === 0) return
    const targetEnvId =
      environments.find((e) => e.id === pendingVariableEnvironmentIdToFocus)?.id ?? activeEnvironmentId ?? environments[0].id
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
      if (selectedProjectId) setChosenNoEnvironment(selectedProjectId, true)
      setActiveEnvironment(null)
    } else {
      const previous = activeEnvironmentId
      setActiveEnvironment(id)
      // Only a server rejection undoes the local pick — a request cut off by a reload or
      // navigation (or never sent) leaves this browser's selection standing.
      activate.mutate(id, {
        onError: (error) => { if (error instanceof ApiError) setActiveEnvironment(previous) },
      })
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
                {/* A private local environment is always named `local` (ADR 037 §3): no rename. */}
                {canEdit && !env.is_local ? (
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
                  <span
                    className="flex-1 h-7 flex items-center gap-1 font-mono text-xs px-1 truncate"
                    title={env.is_local ? 'Your private local environment: only you see it, and its name is fixed' : env.name}
                  >
                    {env.name}
                    {env.is_local && (
                      <>
                        <Lock size={10} className="shrink-0 text-muted-foreground" aria-hidden="true" />
                        <span className="sr-only"> (private)</span>
                        {/* Deleted 24 hours after its last push (ADR 037 §4); the next push restarts the clock. */}
                        {env.expires_at && (
                          <span
                            className="shrink-0 font-sans text-[10px] text-muted-foreground"
                            title={`Deleted ${formatExactTime(env.expires_at)}, 24 hours after your last push. Pushing again restarts the 24 hours.`}
                          >
                            · {formatExpiry(env.expires_at)}
                          </span>
                        )}
                      </>
                    )}
                  </span>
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
                    prefill={prefillTarget?.envId === env.id ? prefillTarget : undefined}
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
              {deleteTarget?.is_local
                ? <>Delete your private environment &ldquo;{deleteTarget.name}&rdquo;? This will also delete all its variables and the endpoints and Resources only your pushes have. Your next push creates a new one. This action cannot be undone.</>
                : <>Delete environment &ldquo;{deleteTarget?.name}&rdquo;? This will also delete all its variables. This action cannot be undone.</>}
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
      <div className="flex h-8 shrink-0 border-b border-border" role="tablist" onKeyDown={handleTablistKeyDown} aria-label="Variable scope">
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
