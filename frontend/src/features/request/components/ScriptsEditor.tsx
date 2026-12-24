import { ChevronDown, Check, Info, Plus, TriangleAlert, X } from 'lucide-react'
import { useMemo } from 'react'
import { useUIStore } from '@/lib/store'
import { cn } from '@/lib/utils'
import { isReservedBaseUrlKey, unwrapVariableKey } from '@/lib/interpolation'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useExtractionPathSuggestions } from '@/hooks/useExtractionPathSuggestions'
import { useGoverningEnvironment } from '@/hooks/useGoverningEnvironment'
import { useInheritedAuth } from '@/hooks/useInheritedAuth'
import { pickTokenPath, resolveJsonPath } from '@/lib/jsonPath'
import { useExecutionStore } from '@/stores/executionStore'
import type { Endpoint } from '@/types/endpoint'
import type { ChainRule, ChainRuleScope } from '@/types/chain'
import { JsonPathInput } from './JsonPathInput'
import { parseJsonExact } from '@/lib/parseJsonExact'

const EMPTY_RULES: ChainRule[] = []
// Narrower than `looksSecretLike`: `cacheKey` or `authorId` aren't login tokens.
const LOGIN_TOKEN_KEY = /token|jwt|bearer|session/i

interface ScriptsEditorProps {
  tabId: string
  /** The endpoint's linked Resource — its contract paths are suggested until a response exists. */
  /** The endpoint whose response contract suggests extraction paths. */
  endpoint?: Endpoint | null
}

const SCOPE_LABELS: Record<ChainRuleScope, string> = {
  env: 'Env',
  project: 'Project',
  global: 'Global',
}

export function ScriptsEditor({ tabId, endpoint }: ScriptsEditorProps) {
  const pathSuggestions = useExtractionPathSuggestions(tabId, endpoint)
  const rules = useUIStore((s) => s.chainRules[tabId] ?? EMPTY_RULES)
  const addChainRule = useUIStore((s) => s.addChainRule)
  const addChainRuleFromTemplate = useUIStore((s) => s.addChainRuleFromTemplate)
  const updateChainRule = useUIStore((s) => s.updateChainRule)
  const removeChainRule = useUIStore((s) => s.removeChainRule)
  const openTab = useUIStore((s) => s.openTab)
  const setProjectSettingsSubTab = useUIStore((s) => s.setProjectSettingsSubTab)
  const selectedProjectId = useUIStore((s) => s.selectedProjectId)

  // A rule that captures a login token can't log in again once the token expires; Login Token
  // Automation can (UX-token-automation-silent). Pointed at once such a rule exists (the token
  // template makes one), not on every empty tab.
  const projectId = endpoint?.project_id
  const showLoginPointer = !!projectId && rules.some((r) => LOGIN_TOKEN_KEY.test(r.variableKey))
  // The login that governs this endpoint (ADR 039): once it has a login endpoint it already logs
  // in by itself, so the pointer says so instead of telling the user to set it up.
  const governingLogin = useInheritedAuth(projectId, endpoint?.id).login
  const loggedInHere = !!governingLogin?.login_endpoint_id

  // Token template path: pick from last response paths (or contract paths before first Send),
  // fall back to 'token' (no $.) when nothing matches.
  const templatePath = useMemo(
    () => pickTokenPath(pathSuggestions.items.map((i) => i.path)) ?? 'token',
    [pathSuggestions.items],
  )

  // Use the same project/environment resolution as Send (useExecuteRequest.ts):
  // projectIdForRules = tab's endpoint project_id ?? globally selected project
  // environmentId = governing environment for that project (only valid if it belongs to that project)
  const projectIdForRules = endpoint?.project_id ?? selectedProjectId
  const { environmentId: governingEnvironmentId } = useGoverningEnvironment(projectIdForRules)

  // Last response body for per-rule result lines.
  const lastBody = useExecutionStore((s) => s.tabs[tabId]?.response?.body ?? null)
  const parsedLastBody = useMemo<{ kind: 'none' | 'notJson' | 'json'; value: unknown }>(() => {
    if (!lastBody || !lastBody.trim()) return { kind: 'none', value: null }
    try {
      return { kind: 'json', value: parseJsonExact(lastBody) }
    } catch {
      return { kind: 'notJson', value: null }
    }
  }, [lastBody])

  // Rules run on Send only (useExecuteRequest.ts): a rule counts as saved only when it was on the
  // tab, unchanged, when the last Send ran. One added or edited since has found a value but not saved it.
  const appliedRules = useExecutionStore((s) => s.tabs[tabId]?.lastAppliedRules)
  function ranOnLastSend(rule: ChainRule): boolean {
    return (
      appliedRules?.some(
        (a) =>
          a.id === rule.id &&
          a.jsonPath === rule.jsonPath &&
          a.variableKey === rule.variableKey &&
          a.scope === rule.scope,
      ) ?? false
    )
  }

  // Compute a result line for a single rule.
  function ruleResult(rule: ChainRule): { tone: 'ok' | 'pending' | 'warn'; text: string } | null {
    if (!rule.jsonPath.trim() || !rule.variableKey.trim()) return null
    if (parsedLastBody.kind === 'none') return null
    if (parsedLastBody.kind === 'notJson') {
      return { tone: 'warn', text: 'Last response wasn\'t JSON, so nothing was extracted.' }
    }
    const extracted = resolveJsonPath(parsedLastBody.value, rule.jsonPath)
    if (extracted !== null) {
      if (rule.scope === 'env' && !governingEnvironmentId) {
        return { tone: 'warn', text: 'Found, but no environment is selected, so it can\'t be saved.' }
      }
      if (rule.scope === 'project' && !projectIdForRules) {
        return { tone: 'warn', text: 'Found, but no project is selected, so it can\'t be saved.' }
      }
      const key = rule.variableKey.trim()
      return ranOnLastSend(rule)
        ? { tone: 'ok', text: `Saved to ${key} on the last Send.` }
        : { tone: 'pending', text: `Found in the last response. Send again to save it to ${key}.` }
    }
    return { tone: 'warn', text: `No value at ${rule.jsonPath} in the last response.` }
  }

  function openLoginTokenAutomation() {
    if (!projectId) return
    setProjectSettingsSubTab(projectId, 'auth')
    openTab({ type: 'project', id: projectId, endpointId: '', projectId })
  }

  return (
    <div className="flex flex-col gap-2 p-3">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
          Post-Request Extractions
        </span>
        <div className="flex items-center gap-1">
          <DropdownMenu>
            <DropdownMenuTrigger
              className={cn(
                'h-7 px-2 text-xs font-medium rounded border border-border flex items-center gap-1',
                'text-muted-foreground hover:text-foreground hover:border-foreground/40 transition-colors',
              )}
              aria-label="Insert template rule"
            >
              Templates
              <ChevronDown size={11} />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem
                onClick={() =>
                  addChainRuleFromTemplate(tabId, {
                    jsonPath: templatePath,
                    variableKey: 'token',
                    scope: 'env',
                  })
                }
              >
                <span className="flex flex-col gap-0.5">
                  <span className="text-xs font-medium">Extract token from response</span>
                  <span className="text-[10px] text-muted-foreground font-mono">
                    {templatePath} → token (env)
                  </span>
                </span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <button
            onClick={() => addChainRule(tabId)}
            className={cn(
              'h-7 px-3 flex items-center gap-1 text-xs font-medium rounded border border-border',
              'text-muted-foreground hover:text-foreground hover:border-foreground/40 transition-colors',
            )}
            aria-label="Add extraction rule"
          >
            <Plus size={11} />
            Add Rule
          </button>
        </div>
      </div>

      {showLoginPointer && (
        <p className="text-[11px] text-muted-foreground">
          {loggedInHere && governingLogin ? (
            <>
              <span className="font-medium">{governingLogin.name}</span> already logs in for{' '}
              <code className="font-mono">{`{{${unwrapVariableKey(governingLogin.token_variable_key) || 'token'}}}`}</code> here. Change it in{' '}
            </>
          ) : (
            <>Capturing a login token? To have Postboy log in again by itself when it&apos;s empty or rejected, use{' '}</>
          )}
          <button
            type="button"
            className="underline underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
            onClick={openLoginTokenAutomation}
          >
            Login Token Automation
          </button>{' '}
          in Project Settings → Auth.
        </p>
      )}

      {rules.length === 0 ? (
        <div
          className="flex flex-col items-center gap-2 py-4 text-center"
          title="No extraction rules. Add a rule to capture a response value into a variable after each request."
        >
          <p className="text-xs text-muted-foreground">No rules</p>
          <button
            type="button"
            onClick={() => addChainRule(tabId)}
            className={cn(
              'h-7 px-3 flex items-center gap-1 text-xs font-medium rounded border border-border',
              'text-muted-foreground hover:text-foreground hover:border-foreground/40 transition-colors',
            )}
          >
            <Plus size={11} />
            Add Rule
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-1" role="list" aria-label="Extraction rules">
          {rules.map((rule) => {
              const result = ruleResult(rule)
              return (
                <div
                  key={rule.id}
                  role="listitem"
                  className="flex flex-col gap-0.5"
                  aria-label="Extraction rule"
                >
                  <div className="flex items-center gap-2">
                    <JsonPathInput
                      value={rule.jsonPath}
                      onChange={(jsonPath) => updateChainRule(tabId, rule.id, { jsonPath })}
                      suggestions={pathSuggestions}
                      placeholder="JSON path  (e.g. data.token)"
                      aria-label="JSON path"
                      className={cn(
                        'h-7 min-w-0 flex-1 rounded border border-border bg-muted/40 px-2',
                        'font-mono text-xs text-foreground placeholder:text-muted-foreground',
                        'focus:outline-none focus:ring-1 focus:ring-ring',
                      )}
                    />

                    <span className="shrink-0 text-xs text-muted-foreground" aria-hidden>
                      →
                    </span>

                    <input
                      type="text"
                      value={rule.variableKey}
                      onChange={(e) => updateChainRule(tabId, rule.id, { variableKey: e.target.value })}
                      placeholder="Variable key"
                      aria-label="Variable key"
                      className={cn(
                        'h-7 min-w-0 flex-1 rounded border border-border bg-muted/40 px-2',
                        'font-mono text-xs text-foreground placeholder:text-muted-foreground',
                        'focus:outline-none focus:ring-1 focus:ring-ring',
                      )}
                    />

                    {rule.scope !== 'global' && isReservedBaseUrlKey(rule.variableKey) && (
                      <span
                        className="shrink-0 text-muted-foreground"
                        title="Updates the project's Base URL field directly — it's not a separate variable."
                      >
                        <Info className="w-3 h-3" />
                      </span>
                    )}

                    <Select
                      value={rule.scope}
                      onValueChange={(v) =>
                        updateChainRule(tabId, rule.id, { scope: v as ChainRuleScope })
                      }
                    >
                      <SelectTrigger
                        className="h-7 w-24 shrink-0 text-xs"
                        aria-label="Variable scope"
                      >
                        <SelectValue>{SCOPE_LABELS[rule.scope]}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="env">Env</SelectItem>
                        <SelectItem value="project">Project</SelectItem>
                        <SelectItem value="global">Global</SelectItem>
                      </SelectContent>
                    </Select>

                    <button
                      onClick={() => removeChainRule(tabId, rule.id)}
                      aria-label="Remove rule"
                      className={cn(
                        'h-7 w-7 shrink-0 rounded text-xs text-muted-foreground',
                        'hover:text-destructive hover:bg-destructive/10 transition-colors',
                      )}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                  {result && (
                    <p
                      className={cn(
                        'text-[11px] pl-2',
                        result.tone === 'ok'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : result.tone === 'pending'
                            ? 'text-muted-foreground'
                            : 'text-amber-700 dark:text-amber-400',
                      )}
                    >
                      <span className="flex items-center gap-1">
                        {result.tone === 'ok' ? (
                          <Check className="h-[11px] w-[11px] shrink-0" aria-hidden data-testid="check-icon" />
                        ) : result.tone === 'pending' ? (
                          <Info className="h-[11px] w-[11px] shrink-0" aria-hidden data-testid="info-icon" />
                        ) : (
                          <TriangleAlert className="h-[11px] w-[11px] shrink-0" aria-hidden data-testid="alert-icon" />
                        )}
                        {result.text}
                      </span>
                    </p>
                  )}
                </div>
              )
            })}
        </div>
      )}

      {rules.length > 0 && (
        <p className="text-[10px] text-muted-foreground">
          Values are extracted after each request and written to the selected variable scope.
        </p>
      )}
    </div>
  )
}
