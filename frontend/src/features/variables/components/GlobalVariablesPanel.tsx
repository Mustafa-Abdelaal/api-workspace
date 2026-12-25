import { useState, useEffect, useId, useMemo, useRef, type ReactNode } from 'react'
import { X, Plus, Columns3, Globe, Info, AlertTriangle, Lock, UserRoundPen } from 'lucide-react'
import { toast } from 'sonner'
import { toastApiError, toastSaveError } from '@/lib/toastError'
import { useUIStore, setChosenNoEnvironment } from '@/lib/store'
import { isBaseUrlNearMiss, isReservedBaseUrlKey, unwrapVariableKey, usesProjectDefault } from '@/lib/interpolation'
import { Button } from '@/components/ui/button'
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover'
import { Input } from '@/components/ui/input'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { VariableInput } from '@/features/request/components/VariableInput'
import { useAllVariableSuggestions, useStoredVariableSuggestions } from '@/hooks/useAllVariableSuggestions'
import { useGoverningEnvironment } from '@/hooks/useGoverningEnvironment'
import { useFocusOnClose } from '@/hooks/useFocusOnClose'
import { RestrictedAccessNotice } from '@/components/RestrictedAccessNotice'
import { EnvironmentComparisonDialog } from './EnvironmentComparisonDialog'
import { EnvVariables } from './EnvVariables'
import { EnvironmentRow } from './EnvironmentRow'
import { type PendingVar, focusVariableRow, matchesVariableFilter } from './variableRows'
import { VariableFilterInput } from './VariableFilterInput'
import { MaskedVariableValue, EditableVariableValue, BaseUrlNearMissWarning, VARIABLE_NAME_CELL, VARIABLE_VALUE_CELL } from './VariableRowParts'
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
import type { VariableOverride } from '@/types/variable'
import type { VariableSuggestion } from '@/hooks/useAllVariableSuggestions'
import {
  useEnvironmentList,
  useCreateEnvironment,
  useRenameEnvironment,
  useDeleteEnvironment,
  useDuplicateEnvironment,
  useActivateEnvironment,
  useDeactivateEnvironment,
  useEnvironmentVariableList,
} from '@/features/variables/queries/useEnvironments'
import { ApiError } from '@/lib/api'
import { isSecretSuggestion, rowSecret } from '@/lib/secretVariables'
import { useSecretKeyTest } from '@/hooks/useSecretKeyTest'
import {
  useProjectVariableList,
  useCreateProjectVariable,
  useUpdateProjectVariable,
  useDeleteProjectVariable,
} from '@/features/variables/queries/useProjectVariables'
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { playUndo } from '@/lib/sakuga/playUndo'

type PanelTab = 'global' | 'project'

// ── Global tab ────────────────────────────────────────────────────────────────
// Everything on this tab is private to the signed-in user and stored on their account
// (`/api/global-variables`, `/api/projects/:id/variable-overrides`), so it follows them
// between the web and desktop builds and is never visible to teammates.

/** Shared (environment + project) variable keys of `projectId` — what a personal
 *  override can target. Environment keys come from the governing environment, falling
 *  back to the first one: the backend keeps every environment of a project on the same
 *  key set, so any one of them lists them all. */
function useOverridableVariables(projectId: string | null): { variables: VariableSuggestion[]; isLoading: boolean } {
  const isSecretKey = useSecretKeyTest(projectId)
  const { environmentId } = useGoverningEnvironment(projectId)
  const { data: environments = [], isLoading: environmentsLoading } = useEnvironmentList(projectId)
  const { data: envVars = [], isLoading: envVarsLoading } = useEnvironmentVariableList(environmentId ?? environments[0]?.id ?? null)
  const { data: projectVars = [], isLoading: projectVarsLoading } = useProjectVariableList(projectId)

  const variables = useMemo(() => {
    const seen = new Set<string>()
    const out: VariableSuggestion[] = []
    // An empty environment value defers to the project variable of the same key, as Send does.
    const projectKeys = new Set(projectVars.map((v) => v.key.trim()))
    for (const v of envVars) {
      const k = v.key.trim()
      if (!k || seen.has(k) || usesProjectDefault(k, v.value, projectKeys)) continue
      seen.add(k)
      out.push({ key: k, value: v.value ?? '', scope: 'env', secret: isSecretKey(k) })
    }
    for (const v of projectVars) {
      const k = v.key.trim()
      if (!k || seen.has(k)) continue
      seen.add(k)
      out.push({ key: k, value: v.value ?? '', scope: 'project', secret: isSecretKey(k) })
    }
    return out
  }, [envVars, projectVars, isSecretKey])
  return { variables, isLoading: environmentsLoading || envVarsLoading || projectVarsLoading }
}

const ONLY_YOU_EXPLANATION =
  'Private to your account and synced between the web and desktop apps. Teammates never see these; use Project variables for anything the team should share.'

const OVERRIDES_EXPLANATION =
  "An override is your own value for one of this project's shared variables: you get it, teammates keep the shared one. Add one with Override a shared variable below, or Use my own value on a Project tab row. It applies in every environment of this project, or in just one; one environment's own override beats an all-environments one. Checked before environment and project variables everywhere a variable is resolved. Leave an override blank to fall back to the shared value."

function GlobalTab({ filter, onClearFilter }: { filter: string; onClearFilter: () => void }) {
  const onlyYouDescId = useId()
  const selectedProjectId = useUIStore((s) => s.selectedProjectId)
  const { data: projects } = useProjectList()
  const project = projects?.find((p) => p.id === selectedProjectId)

  const [pending, setPending] = useState<PendingVar[]>([])
  // Pending rows already turned into an override via the `{{` picker — their row
  // unmounts right after, and a trailing blur must not also save them as a global.
  const convertedPendingIds = useRef(new Set<string>())
  // An override whose value field should take focus (one just created, or one jumped to from the
  // Project tab), until its row is on screen; then the row it named, focused once per request.
  const [focusRequest, setFocusRequest] = useState<OverrideFocusRequest | null>(null)
  const [focusedOverride, setFocusedOverride] = useState<{ id: string; n: number } | null>(null)
  const focusRequestCount = useRef(0)
  function requestOverrideFocus(key: string, environmentId: string | null) {
    // The row to focus may be one the filter hides.
    onClearFilter()
    focusRequestCount.current += 1
    setFocusRequest({ key, environmentId, n: focusRequestCount.current })
  }

  const { data: globals = [], isLoading } = useGlobalVariableList()
  const { data: overrides = [] } = useVariableOverrideList(selectedProjectId)
  const variableSuggestions = useStoredVariableSuggestions()
  const isSecretKey = useSecretKeyTest(selectedProjectId)
  const { variables: overridable, isLoading: overridableLoading } = useOverridableVariables(selectedProjectId)

  // Arrived from a Search everywhere result: scroll to that row and focus it, once.
  const listRef = useRef<HTMLDivElement>(null)
  const pendingGlobalVariableKeyToFocus = useUIStore((s) => s.pendingGlobalVariableKeyToFocus)
  const clearPendingGlobalVariableKeyToFocus = useUIStore((s) => s.clearPendingGlobalVariableKeyToFocus)
  useEffect(() => {
    if (!pendingGlobalVariableKeyToFocus || isLoading) return
    focusVariableRow(listRef.current, pendingGlobalVariableKeyToFocus)
    clearPendingGlobalVariableKeyToFocus()
  }, [pendingGlobalVariableKeyToFocus, isLoading, clearPendingGlobalVariableKeyToFocus])

  // Arrived from a Project tab row's "Use my own value" or "Overridden by you": focus that override.
  const pendingOverrideToFocus = useUIStore((s) => s.pendingOverrideToFocus)
  const clearPendingOverrideToFocus = useUIStore((s) => s.clearPendingOverrideToFocus)
  useEffect(() => {
    if (!pendingOverrideToFocus) return
    focusRequestCount.current += 1
    setFocusRequest({ ...pendingOverrideToFocus, n: focusRequestCount.current })
    clearPendingOverrideToFocus()
  }, [pendingOverrideToFocus, clearPendingOverrideToFocus])

  // Hands a focus request to its row once that row exists, and drops it, so a later change to the
  // row (moving it to another environment) never refocuses it or reveals its value again.
  useEffect(() => {
    if (!focusRequest) return
    const target = overrides.find((o) => o.key === focusRequest.key && (o.environment_id ?? null) === focusRequest.environmentId)
    if (!target) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot per focus request, once the requested row has loaded
    setFocusedOverride({ id: target.id, n: focusRequest.n })
    setFocusRequest(null)
  }, [focusRequest, overrides])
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
          requestOverrideFocus(key, null)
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
  const visibleGlobals = globals.filter((v) => matchesVariableFilter(v.key, filter))

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <div className="flex items-center gap-1.5 px-3 pt-2 pb-1 shrink-0">
        <Tooltip>
          <TooltipTrigger
            aria-describedby={onlyYouDescId}
            className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground border-0 bg-transparent p-0 cursor-default"
          >
            <Lock aria-hidden="true" className="h-3 w-3 shrink-0" />
            Only you
          </TooltipTrigger>
          <TooltipContent side="bottom" align="start" className="max-w-sm">
            {ONLY_YOU_EXPLANATION}
          </TooltipContent>
        </Tooltip>
        {/* The tooltip popup isn't linked to its trigger for assistive tech; this copy is. */}
        <span id={onlyYouDescId} className="sr-only">{ONLY_YOU_EXPLANATION}</span>
      </div>

      <div className="flex-1 overflow-y-auto">
        <div ref={listRef} className="p-2 flex flex-col gap-1">
          {isLoading && <p className="text-xs text-muted-foreground px-1 py-2">Loading…</p>}
          {!isLoading && globals.length === 0 && pending.length === 0 && (
            <p className="text-xs text-muted-foreground px-1 py-2">No global variables yet. Add one below.</p>
          )}
          {globals.length > 0 && visibleGlobals.length === 0 && (
            <p className="text-xs text-muted-foreground px-1 py-2">No match</p>
          )}
          {visibleGlobals.map((v) => (
            <div key={v.id} data-variable-key={v.key} className="flex items-center gap-1">
              <Input
                className={`${VARIABLE_NAME_CELL} h-7 font-mono text-[13px] font-medium text-foreground`}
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
                secretLike={isSecretKey(v.key)}
                variableKey={v.key}
                ownSecret={rowSecret(v)}
                otherCopies="a project variable, an environment variable or your override"
                onSecretChange={(secret) => update.mutate({ id: v.id, payload: { is_secret: secret } })}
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
              <div className={VARIABLE_NAME_CELL} title={pr.key}>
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
            filter={filter}
            overridable={overridable}
            overridableLoading={overridableLoading}
            focusedOverride={focusedOverride}
            onRequestFocus={requestOverrideFocus}
          />
        )}
      </div>
    </div>
  )
}

// ── Personal overrides of the selected project's shared variables ─────────────

/** The scope picker's value for an all-environments override (`environment_id` null). */
const ALL_ENVIRONMENTS = '__all__'

/** Which override row's value field to focus; `n` makes a repeat request for the same row new. */
interface OverrideFocusRequest { key: string; environmentId: string | null; n: number }

function VariableOverridesSection({
  projectId,
  projectName,
  overrides,
  filter,
  overridable,
  overridableLoading,
  focusedOverride,
  onRequestFocus,
}: {
  projectId: string
  projectName: string
  overrides: VariableOverride[]
  filter: string
  overridable: VariableSuggestion[]
  overridableLoading: boolean
  /** The override row whose value field takes focus when it mounts; a new `n` focuses it again. */
  focusedOverride: { id: string; n: number } | null
  onRequestFocus: (key: string, environmentId: string | null) => void
}) {
  const variableSuggestions = useStoredVariableSuggestions()
  const isSecretKey = useSecretKeyTest(projectId)
  const { data: environments = [] } = useEnvironmentList(projectId)
  // A new override applies in the environment you have selected, like the `{{variable}}` hover field;
  // your private `local` environment is yours alone, so there it applies in all environments.
  const { environmentId: governingEnvironmentId, environment: governingEnvironment } = useGoverningEnvironment(projectId)
  const selectedEnvironmentId = governingEnvironment?.is_local ? null : governingEnvironmentId
  const pickerTriggerRef = useRef<HTMLButtonElement>(null)
  const create = useCreateVariableOverride(projectId)
  const update = useUpdateVariableOverride(projectId)
  const remove = useDeleteVariableOverride(projectId)

  const environmentName = (id: string | null) =>
    id == null ? 'All environments' : (environments.find((e) => e.id === id)?.name ?? 'Deleted environment')
  // Grouped by key, the all-environments row first, so a key's per-environment values sit together.
  const sorted = [...overrides].sort(
    (a, b) =>
      a.key.localeCompare(b.key) ||
      Number(a.environment_id != null) - Number(b.environment_id != null) ||
      environmentName(a.environment_id).localeCompare(environmentName(b.environment_id)),
  )

  const visible = sorted.filter((o) => matchesVariableFilter(o.key, filter))

  function moveTo(override: VariableOverride, environmentId: string | null) {
    if ((override.environment_id ?? null) === environmentId) return
    if (overrides.some((o) => o.id !== override.id && o.key === override.key && (o.environment_id ?? null) === environmentId)) {
      toast.error(`You already have your own {{${override.key}}} for ${environmentName(environmentId)} — edit that row instead.`)
      return
    }
    update.mutate({ id: override.id, payload: { environment_id: environmentId } })
  }

  /** Adds your override of `key` where it applies by default, or jumps to the one you already have there. */
  function overrideShared(key: string) {
    const environmentId = selectedEnvironmentId
    if (overrides.some((o) => o.key === key && (o.environment_id ?? null) === environmentId)) {
      onRequestFocus(key, environmentId)
      return
    }
    create.mutate(
      { key, value: null, environment_id: environmentId },
      {
        onSuccess: () => {
          onRequestFocus(key, environmentId)
          toast.success(`Added your own {{${key}}} for ${environmentId ? environmentName(environmentId) : 'all environments'}: type your value`)
        },
        // The popover left focus for the new row; with no row, it goes back to the button.
        onError: () => pickerTriggerRef.current?.focus(),
      },
    )
  }

  return (
    <section className="border-t border-border/50 p-2 flex flex-col gap-1" aria-label={`My values for ${projectName}`}>
      <div className="flex items-center gap-1 px-1 h-6">
        <UserRoundPen className="h-3 w-3 text-muted-foreground shrink-0" />
        <span className="text-[11px] font-medium text-muted-foreground uppercase tracking-wide truncate" title={projectName}>
          My values for this project
        </span>
        <span className="ml-auto" title={OVERRIDES_EXPLANATION}>
          <Info aria-hidden="true" className="h-3 w-3 text-muted-foreground cursor-default shrink-0" />
          <span className="sr-only">{OVERRIDES_EXPLANATION}</span>
        </span>
      </div>
      {overrides.length === 0 && (
        <p className="text-xs text-muted-foreground px-1 py-1">None yet</p>
      )}
      {overrides.length > 0 && visible.length === 0 && (
        <p className="text-xs text-muted-foreground px-1 py-1">No match</p>
      )}
      {visible.map((o) => {
        const shared = overridable.find((v) => v.key === o.key)
        const isFocusTarget = focusedOverride?.id === o.id
        return (
          // Two lines: the panel is too narrow for name, scope and value side by side.
          <div key={o.id} className="flex flex-col gap-0.5">
            <div className="flex items-center gap-1">
              <span
                className={`${VARIABLE_NAME_CELL} h-7 px-3 flex items-center font-mono text-[13px] font-medium text-foreground truncate`}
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
                secretLike={isSecretKey(o.key)}
                variableKey={o.key}
                ownSecret={rowSecret(o)}
                otherCopies="the shared project or environment variable"

                onSecretChange={(secret) => update.mutate({ id: o.id, payload: { is_secret: secret } })}
                placeholder="blank = use shared value"
                // Remounted when a focus request names this row, so `autoFocus` also reaches a row already on screen.
                key={isFocusTarget ? `focus-${focusedOverride.n}` : 'value'}
                autoFocus={isFocusTarget}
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
      <OverrideSharedVariablePicker
        triggerRef={pickerTriggerRef}
        projectName={projectName}
        overridable={overridable}
        loading={overridableLoading}
        appliesIn={selectedEnvironmentId ? environmentName(selectedEnvironmentId) : 'All environments'}
        onPick={overrideShared}
      />
    </section>
  )
}

/** The overrides section's visible add control: a searchable list of the project's shared
 *  variables, each with its current shared value (masked when it looks like a credential). */
function OverrideSharedVariablePicker({
  triggerRef,
  projectName,
  overridable,
  loading,
  appliesIn,
  onPick,
}: {
  triggerRef: React.RefObject<HTMLButtonElement | null>
  projectName: string
  overridable: VariableSuggestion[]
  loading: boolean
  /** Where a picked override applies: the selected environment's name, or "All environments". */
  appliesIn: string
  onPick: (key: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [highlighted, setHighlighted] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  // A pick hands focus to the new override's value field, so the popover must not take it back to the button.
  const pickedRef = useRef(false)
  const listboxId = useId()
  const optionId = (index: number) => `${listboxId}-option-${index}`

  const q = query.trim().toLowerCase()
  const filtered = q ? overridable.filter((v) => v.key.toLowerCase().includes(q)) : overridable

  function handleOpenChange(next: boolean) {
    if (next) {
      pickedRef.current = false
      setQuery('')
      setHighlighted(0)
    }
    setOpen(next)
  }

  function pick(v: VariableSuggestion) {
    pickedRef.current = true
    setOpen(false)
    onPick(v.key)
  }

  function highlight(index: number) {
    setHighlighted(index)
    document.getElementById(optionId(index))?.scrollIntoView?.({ block: 'nearest' })
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (filtered.length === 0) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      highlight(Math.min(highlighted + 1, filtered.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      highlight(Math.max(highlighted - 1, 0))
    } else if (e.key === 'Enter' && filtered[highlighted]) {
      e.preventDefault()
      pick(filtered[highlighted])
    }
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger
        ref={triggerRef}
        render={<Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-muted-foreground self-start flex items-center gap-1 mt-0.5" />}
      >
        <Plus size={11} />
        Override a shared variable
      </PopoverTrigger>
      <PopoverContent
        className="w-72 max-w-[calc(100vw-2rem)] p-1"
        align="start"
        initialFocus={inputRef}
        finalFocus={() => !pickedRef.current}
      >
        <Input
          ref={inputRef}
          className="h-7 text-xs font-mono"
          placeholder="Search shared variables…"
          value={query}
          onChange={(e) => { setQuery(e.target.value); setHighlighted(0) }}
          onKeyDown={handleKeyDown}
          role="combobox"
          aria-label="Search shared variables"
          aria-autocomplete="list"
          aria-expanded
          aria-controls={listboxId}
          aria-activedescendant={filtered.length > 0 ? optionId(highlighted) : undefined}
        />
        <p className="px-2 pt-1.5 pb-1 text-[10px] text-muted-foreground leading-snug">
          Applies in <span className="text-foreground">{appliesIn}</span>, for you only. You can change where on its row.
        </p>
        {filtered.length === 0 ? (
          <p className="px-2 py-1.5 text-xs text-muted-foreground">
            {loading ? 'Loading…' : overridable.length === 0 ? `${projectName} has no shared variables yet.` : 'No shared variable matches.'}
          </p>
        ) : (
          <div id={listboxId} role="listbox" aria-label="Shared variables" className="max-h-60 overflow-y-auto">
            {filtered.map((v, index) => (
              <div
                key={v.key}
                id={optionId(index)}
                role="option"
                aria-selected={index === highlighted}
                className={`flex h-7 cursor-default items-center gap-2 rounded-md px-2 text-xs ${index === highlighted ? 'bg-accent text-accent-foreground' : ''}`}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setHighlighted(index)}
                onClick={() => pick(v)}
              >
                <span className="font-mono font-medium truncate shrink-0 max-w-[55%]">{v.key}</span>
                <span className="ml-auto font-mono text-muted-foreground truncate" title={isSecretSuggestion(v) ? undefined : v.value}>
                  {v.value ? (isSecretSuggestion(v) ? '•'.repeat(Math.min(v.value.length, 12)) : v.value) : '(empty)'}
                </span>
              </div>
            ))}
          </div>
        )}
      </PopoverContent>
    </Popover>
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

// ── Project variables section (one value shared by every environment) ────────

function ProjectVariablesSection({
  projectId,
  canEdit,
  filter,
  actions,
}: {
  projectId: string
  canEdit: boolean
  filter: string
  /** Rendered right-aligned on the footer row, next to Add Project Variable (the Compare button). */
  actions?: ReactNode
}) {
  const { data: projectVars = [], isLoading, isError, isFetching } = useProjectVariableList(projectId)
  const variableSuggestions = useStoredVariableSuggestions()
  const isSecretKey = useSecretKeyTest(projectId)
  const create = useCreateProjectVariable(projectId)
  const update = useUpdateProjectVariable(projectId)
  const remove = useDeleteProjectVariable(projectId)
  const [adding, setAdding] = useState(false)
  const [draft, setDraft] = useState({ key: '', value: '' })
  const addButtonRef = useRef<HTMLButtonElement>(null)
  // Set by Escape so the blur that follows the pending row unmounting does not commit it.
  const cancelledRef = useRef(false)
  // The pending row replaces the Add button; hand focus back to it when the row closes.
  useFocusOnClose(adding, addButtonRef)

  // Filtered for display only: the duplicate check below reads every `projectVars` row.
  const visibleVars = projectVars.filter((v) => matchesVariableFilter(v.key, filter))

  function closePending() {
    setAdding(false)
    setDraft({ key: '', value: '' })
  }

  function cancelPending() {
    cancelledRef.current = true
    closePending()
  }

  function commitPending() {
    if (cancelledRef.current) return
    const key = draft.key.trim()
    if (!key) {
      // Blank name = nothing to send.
    } else if (isReservedBaseUrlKey(key)) {
      // `baseUrl` is reserved (see isReservedBaseUrlKey) — a row created here would be
      // filtered out of the list immediately, which would look like it silently vanished.
      toast.error('"baseUrl" is reserved for the project\'s own Base URL — edit it in the Base URL field above, or in Project Settings.')
    } else if (projectVars.some((v) => v.key === key)) {
      toast.error(`"${key}" is already a project variable`)
    } else {
      create.mutate({ key, value: draft.value || null }, { onError: (error) => { toastApiError(error) } })
    }
    closePending()
  }

  return (
    <section aria-label="Project variables" className="flex flex-col gap-1 px-2 pt-2 pb-1 border-b border-border/50 shrink-0">
      <div className="flex items-center gap-1 px-1">
        <span className="text-[11px] font-medium text-muted-foreground uppercase tracking-wide flex-1">Project variables</span>
        <span title="One value shared by every environment. An environment that sets its own value uses that instead.">
          <Info aria-hidden="true" className="h-3 w-3 text-muted-foreground cursor-default shrink-0" />
          <span className="sr-only">One value shared by every environment. An environment that sets its own value uses that instead.</span>
        </span>
      </div>
      {isLoading ? (
        <p className="text-xs text-muted-foreground px-1 py-1">Loading…</p>
      ) : isError ? (
        <p className="text-xs text-destructive px-1 py-1">Couldn't load the project variables.</p>
      ) : (
        <>
          {projectVars.length === 0 && !adding && !isFetching && !create.isPending && (
            <p className="text-xs text-muted-foreground px-1 py-1">No project variables yet.</p>
          )}
          {projectVars.length > 0 && visibleVars.length === 0 && (
            <p className="text-xs text-muted-foreground px-1 py-1">No match</p>
          )}
          {!canEdit && visibleVars.map((v) => (
            <div key={v.id} data-variable-key={v.key} className="flex items-center gap-1">
              <span className={`${VARIABLE_NAME_CELL} h-7 flex items-center font-mono text-[13px] font-medium text-foreground truncate`} title={v.key}>{v.key}</span>
              {isBaseUrlNearMiss(v.key) && <BaseUrlNearMissWarning variableKey={v.key} />}
              <MaskedVariableValue value={v.value ?? ''} />
            </div>
          ))}
          {canEdit && visibleVars.map((v) => (
            <div key={v.id} data-variable-key={v.key} className="flex items-center gap-1">
              <Input className={`${VARIABLE_NAME_CELL} h-7 font-mono text-[13px] font-medium text-foreground`} placeholder="variable_name" defaultValue={v.key} title={v.key}
                onBlur={(e) => {
                  if (e.target.value === v.key) return
                  // Same guards as an environment row's rename: never send a blank key, and
                  // `baseUrl` is reserved, so revert instead of silently dropping the rename.
                  if (!e.target.value.trim()) {
                    e.target.value = v.key
                    return
                  }
                  if (isReservedBaseUrlKey(e.target.value)) {
                    toast.error('"baseUrl" is reserved for the project\'s own Base URL — edit it in the Base URL field above, or in Project Settings.')
                    e.target.value = v.key
                    return
                  }
                  const input = e.target
                  update.mutate({ id: v.id, payload: { key: input.value.trim() } }, {
                    onError: (error) => {
                      // The server refused the rename (e.g. it differs only by letter case): show the saved key again.
                      input.value = v.key
                      toastApiError(error)
                    },
                  })
                }}
                aria-label="Variable name" />
              {isBaseUrlNearMiss(v.key) && <BaseUrlNearMissWarning variableKey={v.key} />}
              <EditableVariableValue
                initialValue={v.value ?? ''}
                onCommit={(value) => update.mutate({ id: v.id, payload: { value: value || null } }, { onError: (error) => { toastApiError(error) } })}
                suggestions={variableSuggestions}
                secretLike={isSecretKey(v.key)}
                variableKey={v.key}
                ownSecret={rowSecret(v)}
                otherCopies="an environment's variable or your override"
                onSecretChange={(secret) => update.mutate({ id: v.id, payload: { is_secret: secret } }, { onError: (error) => { toastApiError(error) } })}
              />
              <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive shrink-0"
                onClick={(e) => {
                  // The row is about to go: put focus on the next row (else the previous, else the Add button).
                  const row = e.currentTarget.closest('[data-variable-key]')
                  const sibling = (row?.nextElementSibling?.hasAttribute('data-variable-key') ? row.nextElementSibling : null)
                    ?? (row?.previousElementSibling?.hasAttribute('data-variable-key') ? row.previousElementSibling : null)
                  const target = sibling?.querySelector<HTMLElement>('input, button') ?? addButtonRef.current
                  target?.focus()
                  // Removing a project variable makes every environment that used it resolve to empty,
                  // so the toast offers Undo: it re-creates the variable with the same value and Secret switch.
                  const restore = { key: v.key, value: v.value, is_secret: v.is_secret ?? null }
                  remove.mutate(v.id, {
                    onSuccess: () => {
                      toast.success(`Removed "${v.key}"`, {
                        action: {
                          label: 'Undo',
                          onClick: (event) => {
                            playUndo(event)
                            create.mutate(restore, { onError: (error) => { toastApiError(error) } })
                          },
                        },
                      })
                    },
                    onError: (error) => { toastApiError(error) },
                  })
                }} aria-label="Remove variable">
                <X className="w-3 h-3" />
              </Button>
            </div>
          ))}
          {canEdit && adding && (
            <div
              className="flex items-center gap-1"
              onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) commitPending() }}
            >
              <Input
                className={`${VARIABLE_NAME_CELL} h-7 font-mono text-[13px] font-medium text-foreground`}
                placeholder="variable_name"
                value={draft.key}
                title={draft.key}
                autoFocus
                onChange={(e) => setDraft((d) => ({ ...d, key: e.target.value }))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
                  if (e.key === 'Escape') cancelPending()
                }}
                aria-label="Variable name"
              />
              <Input
                className={`${VARIABLE_VALUE_CELL} h-7 font-mono text-xs`}
                placeholder="value"
                value={draft.value}
                onChange={(e) => setDraft((d) => ({ ...d, value: e.target.value }))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
                  if (e.key === 'Escape') cancelPending()
                }}
                aria-label="Variable value"
              />
              <Button
                variant="ghost"
                size="sm"
                className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive shrink-0"
                onClick={cancelPending}
                aria-label="Cancel add project variable"
              >
                <X className="w-3 h-3" />
              </Button>
            </div>
          )}
        </>
      )}
      <div className="flex items-center justify-between gap-1">
        {canEdit && !adding ? (
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs text-muted-foreground flex items-center gap-1"
            ref={addButtonRef}
            onClick={() => { cancelledRef.current = false; setAdding(true) }}
            title="Creates one variable shared by every environment"
          >
            <Plus size={11} />
            Add Project Variable
          </Button>
        ) : <span />}
        {actions}
      </div>
    </section>
  )
}
// ── Project tab (environment-organized) ────────────────────────────────────────
// Project variables (one value for every environment) live at the top under the
// Base URL row, in ProjectVariablesSection. Below that, each environment lists
// its own variables — an environment value left empty uses the project variable
// of the same key. Add Environment remains at the bottom of the list.

function ProjectTab({ filter }: { filter: string }) {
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
  const duplicate = useDuplicateEnvironment(selectedProjectId ?? '')
  const activate = useActivateEnvironment(selectedProjectId ?? '')
  const deactivate = useDeactivateEnvironment(selectedProjectId ?? '')

  // Base URL: a direct mirror of project.base_url — see the note above BaseUrlInput.
  const updateProject = useUpdateProject()
  const variableSuggestions = useAllVariableSuggestions()

  function handleBaseUrlCommit(value: string) {
    if (!project) return
    const trimmed = value.trim()
    if (trimmed !== (project.base_url ?? '')) {
      // Committed on blur/Enter with no Save button, so confirm it (UX-settings-save-feedback).
      updateProject.mutate(
        { id: project.id, payload: { base_url: trimmed || null } },
        {
          onSuccess: () => toast.success(trimmed ? 'Base URL saved' : 'Base URL cleared'),
          onError: (error) => toastSaveError(error, 'Base URL'),
        },
      )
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
      // Saved on the server too, like a pick, so the choice follows this account (ADR 037 §1).
      if (selectedProjectId) setChosenNoEnvironment(selectedProjectId, true)
      setActiveEnvironment(null)
      deactivate.mutate(undefined, {
        onError: (error) => {
          if (!(error instanceof ApiError)) return
          if (selectedProjectId) setChosenNoEnvironment(selectedProjectId, false)
          setActiveEnvironment(id)
        },
      })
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
      {!canEdit && <div className="px-3 pt-2"><RestrictedAccessNotice resource="variables" /></div>}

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

      {/* Project variables — one value shared by every environment; Compare sits on its footer row */}
      <ProjectVariablesSection
        projectId={selectedProjectId}
        canEdit={canEdit}
        filter={filter}
        actions={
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
        }
      />

      <div className="flex-1 overflow-y-auto">
        {environments.length === 0 && (
          <p className="text-xs text-muted-foreground px-3 py-2">No environments yet. Add one below.</p>
        )}
        {environments.map((env) => {
          const isExpanded = expandedEnvId === env.id
          return (
            <div key={env.id} className="border-b border-border/50 last:border-b-0">
              <EnvironmentRow
                env={env}
                isExpanded={isExpanded}
                isActive={activeEnvironmentId === env.id}
                canEdit={canEdit}
                onToggle={() => setExpandedEnvId(isExpanded ? null : env.id)}
                onActivate={() => handleActivate(env.id)}
                onRename={(name) => rename.mutateAsync({ id: env.id, name })}
                onDuplicate={() => duplicate.mutate(env.id)}
                onDelete={() => setDeleteConfirmId(env.id)}
              />
              {isExpanded && (
                <div className="px-2 pb-1 bg-muted/10" role="region" aria-label={`Variables in ${env.name}`}>
                  <EnvVariables
                    env={env}
                    canEdit={canEdit}
                    filter={filter}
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
        projectId={selectedProjectId}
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
  // Closing the panel unmounts it, which clears the text; full screen only hides it.
  const [filter, setFilter] = useState('')
  // A jump to a variable (Search everywhere, an unresolved key, Use my own value) must not land on
  // a hidden row. Cleared during render, so the row is there when the tab's focus effect runs.
  const jump = useUIStore(
    (s) => s.pendingVariableKeyToFocus ?? s.pendingGlobalVariableKeyToFocus ?? s.pendingOverrideToFocus,
  )
  const [seenJump, setSeenJump] = useState(jump)
  if (jump !== seenJump) {
    setSeenJump(jump)
    if (jump != null) setFilter('')
  }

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
      <VariableFilterInput value={filter} onChange={setFilter} />
      <div className="flex-1 flex flex-col overflow-hidden">
        {activeTab === 'global' && <GlobalTab filter={filter} onClearFilter={() => setFilter('')} />}
        {activeTab === 'project' && <ProjectTab filter={filter} />}
      </div>
    </aside>
  )
}
