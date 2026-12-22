import { useId, useRef, useState } from 'react'
import { Info, Variable } from 'lucide-react'
import { toast } from 'sonner'
import { toastApiError } from '@/lib/toastError'
import { ApiError } from '@/lib/api'
import { cn } from '@/lib/utils'
import { useQueryClient } from '@tanstack/react-query'
import { useUpsertProjectVariable } from '@/features/variables/queries/useProjectVariables'
import { useUpsertEnvironmentVariable } from '@/features/variables/queries/useEnvironments'
import {
  canWriteSharedVariables,
  findCachedOverride,
  useUpsertGlobalVariable,
} from '@/features/variables/queries/usePersonalVariables'
import { isReservedBaseUrlKey } from '@/lib/interpolation'
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { useUIStore } from '@/lib/store'
import type { ChainRuleScope } from '@/types/chain'

interface UseAsVariableButtonProps {
  value: string
  suggestedKey: string
  projectId?: string | null
  environmentId?: string | null
  className?: string
  /** Icon size in px. */
  iconSize?: number
  /** Told when the popover opens or closes, so a parent that mounts this button only on hover can keep it mounted while the popover is open. */
  onOpenChange?: (open: boolean) => void
  /** The JSON path of the value (e.g. `data.items[0].id`). Only offered with a tab id. */
  path?: string
  /** The tab whose Extractions tab gets the rule when "Update on every send" is ticked. */
  tabId?: string
}

const SCOPE_LABELS: Record<ChainRuleScope, string> = {
  env: 'Environment',
  project: 'Project',
  global: 'Global',
}

function sanitizeKey(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_]/g, '_').replace(/^_+/, '')
  return cleaned || 'value'
}

/** Writes a response leaf value straight into the variable store the Workflow extractor
 * already uses — interactive chaining from the single-request Run view without a
 * scripting engine (2026-08-20 UX audit P1-6). */
export function UseAsVariableButton({
  value,
  suggestedKey,
  projectId,
  environmentId,
  className,
  iconSize = 10,
  onOpenChange,
  path,
  tabId,
}: UseAsVariableButtonProps) {
  const availableScopes: ChainRuleScope[] = [
    ...(environmentId ? (['env'] as const) : []),
    ...(projectId ? (['project'] as const) : []),
    'global',
  ]

  const [open, setOpen] = useState(false)
  const [key, setKey] = useState(() => sanitizeKey(suggestedKey))
  const [scope, setScope] = useState<ChainRuleScope>(availableScopes[0] ?? 'global')
  const [updateOnEverySend, setUpdateOnEverySend] = useState(false)
  const keyInputRef = useRef<HTMLInputElement>(null)
  const checkboxId = useId()
  const checkboxHintId = useId()

  const upsertProjectVariable = useUpsertProjectVariable(projectId ?? null)
  const upsertEnvVariable = useUpsertEnvironmentVariable(environmentId ?? null, projectId ?? null)
  const upsertGlobalVariable = useUpsertGlobalVariable()
  const queryClient = useQueryClient()

  function handleOpenChange(next: boolean) {
    setOpen(next)
    onOpenChange?.(next)
    if (next) {
      setKey(sanitizeKey(suggestedKey))
      setScope(availableScopes[0] ?? 'global')
      setUpdateOnEverySend(false)
    }
  }

  function handleSave() {
    const trimmedKey = key.trim()
    if (!trimmedKey) return
    // `baseUrl` at either Project or Environment scope IS project.base_url, not a second
    // variable — `useUpsertProjectVariable`/`useUpsertEnvironmentVariable` redirect this
    // one key to updating it directly (a different host per environment via this key is
    // not a supported concept — see `isReservedBaseUrlKey`).
    const savingProjectBaseUrl = scope !== 'global' && isReservedBaseUrlKey(trimmedKey)
    // A key this user has overridden — or any key, for a member who may not edit the project
    // (WF-ANY-01) — is saved to their override instead of the shared row (see
    // `useUpsertEnvironmentVariable`): say so, rather than claiming a shared save.
    const savingToOverride =
      scope !== 'global' &&
      !savingProjectBaseUrl &&
      (!canWriteSharedVariables(queryClient, projectId ?? null) ||
        !!findCachedOverride(queryClient, projectId ?? null, trimmedKey, environmentId ?? null))

    // Add an Extractions rule when "Update on every send" is ticked, before the value
    // save resolves — the popover can unmount before `onSuccess` fires. Never add a
    // duplicate rule for the same path and variable key on this tab.
    let ruleAdded = false
    if (updateOnEverySend && tabId && path && !isReservedBaseUrlKey(trimmedKey)) {
      const already = useUIStore.getState().chainRules[tabId]?.some(
        (r) => r.jsonPath === path && r.variableKey === trimmedKey,
      )
      if (!already) {
        useUIStore.getState().addChainRuleFromTemplate(tabId, {
          jsonPath: path,
          variableKey: trimmedKey,
          scope,
        })
        ruleAdded = true
      }
    }

    // Toast only once the save lands — a member without edit rights gets a 404 on
    // `baseUrl`, which must not read as a success.
    const callbacks = {
      onSuccess: () => {
        const base =
          savingProjectBaseUrl
            ? "Updated the project's Base URL"
            : savingToOverride
              ? `Saved {{${trimmedKey}}} to your override`
              : `Saved {{${trimmedKey}}}`
        toast.success(
          ruleAdded ? `${base} · rule added, save the endpoint to keep it` : base,
        )
      },
      // The popover has already closed, so a 422 (which `toastApiError` leaves to inline
      // form errors) must be toasted here too.
      onError: (error: unknown) => {
        if (error instanceof ApiError && error.status === 422) toast.error(error.payload.message)
        else toastApiError(error)
      },
    }

    if (scope === 'global') {
      upsertGlobalVariable.mutate({ key: trimmedKey, value }, callbacks)
    } else if (scope === 'project') {
      if (!projectId) return
      upsertProjectVariable.mutate({ key: trimmedKey, value }, callbacks)
    } else {
      if (!environmentId) return
      upsertEnvVariable.mutate({ key: trimmedKey, value }, callbacks)
    }

    setOpen(false)
    onOpenChange?.(false)
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger
        className={cn(
          'shrink-0 w-6 h-6 flex items-center justify-center opacity-0 group-hover:opacity-100 focus-visible:opacity-100 text-muted-foreground hover:text-foreground transition-colors rounded-sm',
          className,
        )}
        aria-label="Use as variable"
        title="Use as variable"
      >
        <Variable size={iconSize} />
      </PopoverTrigger>
      <PopoverContent className="w-64 p-3" align="start" initialFocus={keyInputRef}>
        <div className="flex flex-col gap-2">
          <span className="text-xs font-medium text-foreground">Use as variable</span>
          <p className="truncate font-mono text-[10px] text-muted-foreground" title={value}>
            = {value}
          </p>
          <div className="flex items-center gap-1">
            <input
              ref={keyInputRef}
              type="text"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder="Variable key"
              aria-label="Variable key"
              className={cn(
                'h-7 min-w-0 flex-1 rounded border border-border bg-muted/40 px-2',
                'font-mono text-xs text-foreground placeholder:text-muted-foreground',
                'focus:outline-none focus:ring-1 focus:ring-ring',
              )}
            />
            {scope !== 'global' && isReservedBaseUrlKey(key) && (
              <span
                className="shrink-0 text-muted-foreground"
                title="Updates the project's Base URL field directly — it's not a separate variable."
              >
                <Info className="w-3 h-3" />
              </span>
            )}
          </div>
          <Select value={scope} onValueChange={(v) => setScope(v as ChainRuleScope)}>
            <SelectTrigger className="h-7 text-xs" aria-label="Variable scope">
              <SelectValue>{SCOPE_LABELS[scope]}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {availableScopes.map((s) => (
                <SelectItem key={s} value={s}>
                  {SCOPE_LABELS[s]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {tabId && path && !isReservedBaseUrlKey(key.trim()) && (
            <div className="flex items-center gap-2 text-xs">
              <Checkbox
                id={checkboxId}
                checked={updateOnEverySend}
                onCheckedChange={setUpdateOnEverySend}
                aria-labelledby={`${checkboxId}-label`}
                aria-describedby={checkboxHintId}
              />
              <Label
                id={`${checkboxId}-label`}
                className="text-xs cursor-pointer"
                onClick={() => setUpdateOnEverySend((prev) => !prev)}
                title="Adds a rule under Extractions"
              >
                Update on every send
              </Label>
              <span id={checkboxHintId} className="sr-only">
                Adds a rule under Extractions
              </span>
            </div>
          )}
          <button
            type="button"
            onClick={handleSave}
            disabled={!key.trim()}
            className={cn(
              'h-7 rounded bg-foreground text-xs font-medium text-background transition-colors',
              'disabled:cursor-not-allowed disabled:opacity-50',
            )}
          >
            Save
          </button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
