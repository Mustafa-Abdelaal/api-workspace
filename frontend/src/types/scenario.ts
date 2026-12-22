import type { EndpointAuthType, HttpMethod } from '@/types/endpoint'
import type { AuthConfig } from '@/lib/authInjector'

export interface StatusAssertion {
  type: 'status'
  operator: 'eq' | 'neq'
  expected: number
}

export interface FieldAssertion {
  type: 'field'
  path: string
  operator: 'eq' | 'neq' | 'exists'
  expected?: unknown
}

export interface ArrayLengthAssertion {
  type: 'arrayLength'
  path: string
  operator: 'eq' | 'lte' | 'gte'
  expected: number
}

export interface SchemaAssertion {
  type: 'schema'
  resourceId: string
}

export type PerThreadAssertion = StatusAssertion | FieldAssertion | ArrayLengthAssertion | SchemaAssertion

export interface StatusDistributionRule {
  status: number
  count: { operator: 'eq' | 'lte' | 'gte'; expected: number }
}

export interface StatusDistributionAssertion {
  type: 'statusDistribution'
  rules: StatusDistributionRule[]
}

export type BatchAssertion = StatusDistributionAssertion

export interface StepAssertionConfig {
  perThread?: PerThreadAssertion[]
  batch?: BatchAssertion[]
}

/** A step body is either a flat JSON object (the common case, and the only shape the Form
 * row-editor can represent) or a JSON array — needed for bulk endpoints taking `[{…},{…}]`
 * (2026-08-17 audit F-O4). Array bodies are authored in Raw mode only. */
export type ScenarioStepBody = Record<string, unknown> | unknown[]

/** How a step's `body` is read. Absent, `null`, `form` and `raw` are the JSON body above; `multipart` is a list
 * of Form-data parts (`{key, type: 'text' | 'file', value | file_name, enabled}`) and `binary` is
 * `{file_name}`. The server keeps a file's name only, never the file (UX-workflow-file-upload). */
export type ScenarioStepBodyMode = 'form' | 'raw' | 'multipart' | 'binary'

/** `'workflow'` (WF-06, the default for new rules) keeps the value inside its Workflow: later
 * steps read it, nothing else does, and it never reaches the Variables panel. `'env'`,
 * `'project'` and `'global'` write the value to that real variable store too — what every rule
 * did before WF-06, and what a rule gets when its name is picked from an existing variable. */
export type VariableExtractionScope = 'workflow' | 'env' | 'project' | 'global'

export interface VariableExtractionRule {
  jsonPath: string
  variableKey: string
  /** Where the extracted value lives. Missing/undefined is `'env'` (rules saved before WF-06). */
  scope?: VariableExtractionScope
}

export interface ScenarioStep {
  id: string
  scenario_suite_id: string
  /** Optional reference to the Project Endpoint this step was authored from — a snapshot at
   * authoring time, not a live join. `null` for freeform/custom steps with no saved Endpoint. */
  endpoint_id: string | null
  sort_order: number
  label: string
  method: HttpMethod
  url: string
  headers: Record<string, string> | null
  /** Values for the url's Postman-style `:name` segments, keyed by name — snapshotted from the
   * Endpoint at selection time like `headers`, and may reference `{{variables}}` (e.g. an earlier
   * step's extracted id). */
  path_params: Record<string, string> | null
  body: ScenarioStepBody | null
  /** How `body` is read; absent on a step saved before File rows existed. */
  body_mode?: ScenarioStepBodyMode | null
  assertions: StepAssertionConfig | null
  extract: VariableExtractionRule[] | null
  /** Overrides the suite-level `thread_count`/`delay_ms` for this step only. `null` inherits the suite value. */
  thread_count: number | null
  delay_ms: number | null
  /** Snapshot of the referenced Endpoint's own `auth_type`/`auth_config` at selection time (or a manual
   * override for custom-mode steps) — `null`/`'none'` sends no auth headers. Not a live join: re-selecting
   * the Endpoint refreshes it, matching `method`/`url`/`headers`/`body`'s existing snapshot behavior. */
  auth_type: EndpointAuthType | null
  auth_config: AuthConfig | null
  /** When `false`, this step's failure (a dispatch error or a failed assertion) does not mark the
   * overall run as failed and is excluded from the run's aggregate outcome. Defaults to `true`. */
  blocking: boolean
  /** `false`: runs skip this step — greyed in the Run plan, never sent (UX-workflow-postman-runner-parity).
   * Defaults to `true`. */
  enabled: boolean
  /** "Run as" (ADR 039 §7): the login this step's `Inherit` sends, picked on the step. `null` follows the
   *  runner's active login in the step's area; it also becomes `null` when that login is deleted. */
  auth_login_id: string | null
  /** The name of the member whose local-only endpoint this step is bound to (ADR 037 §6.3), shown to
   *  everyone, including members who can't open that endpoint; `null` for a shared or no endpoint. */
  endpoint_private_to: string | null
  /** `METHOD /path` of the endpoint sync deleted while this step was bound to it (ADR 037 §5,
   *  §6.4); stays until the step is bound again. */
  detached_from: string | null
  /** Who dismissed the editor's note about it, and when; `null` until someone does. */
  detached_dismissed_by_name: string | null
  detached_dismissed_at: string | null
  created_at: string
  updated_at: string
}

export interface ScenarioSuite {
  id: string
  project_id: string
  created_by: string
  name: string
  description: string | null
  thread_count: number
  delay_ms: number
  steps: ScenarioStep[]
  created_at: string
  updated_at: string
}

export interface ScenarioStepPayload {
  /** The saved step this one was edited from, so a detached step keeps its marker (ADR 037 §6.4). */
  id?: string
  endpoint_id?: string | null
  label: string
  method: HttpMethod
  url: string
  headers?: Record<string, string> | null
  path_params?: Record<string, string> | null
  body?: ScenarioStepBody | null
  body_mode?: ScenarioStepBodyMode | null
  assertions?: StepAssertionConfig | null
  extract?: VariableExtractionRule[] | null
  thread_count?: number | null
  delay_ms?: number | null
  auth_type?: EndpointAuthType | null
  auth_config?: AuthConfig | null
  blocking?: boolean
  enabled?: boolean
  /** "Run as" (ADR 039 §7); `null` follows the runner's active login. */
  auth_login_id?: string | null
  sort_order?: number
}

export interface CreateScenarioSuitePayload {
  name: string
  description?: string | null
  thread_count?: number
  delay_ms?: number
  steps?: ScenarioStepPayload[]
}

export interface UpdateScenarioSuitePayload {
  name?: string
  description?: string | null
  thread_count?: number
  delay_ms?: number
  steps?: ScenarioStepPayload[]
}

export type ScenarioThreadStatus = 'pending' | 'running' | 'success' | 'error'

export interface ScenarioThreadResult {
  threadIndex: number
  status: ScenarioThreadStatus
  responseStatus: number | null
  durationMs: number | null
  responseBody: string | null
  /** Why a status-0 thread has no response ("Request cancelled", "Timed out after 120s…"). Kept for the
   * live run view only: the persisted history snapshot shows such a thread as a dispatch error. */
  statusText?: string | null
  /** `performance.now()` captured the instant this thread's dispatch call fired — proves simultaneity. */
  firedAtMs: number | null
  /** Absolute wall-clock epoch ms for the same instant as `firedAtMs`, derived once at capture time
   * from the run's own `started_at` anchor — NOT `performance.timeOrigin` at render time, which is
   * re-evaluated fresh on every page load and produces a plausible but fabricated time for any run
   * viewed in a later session than the one that produced it. Optional so runs persisted before this
   * field existed degrade to the (already-inaccurate) legacy display instead of breaking. */
  firedAtEpochMs?: number | null
}

export interface AssertionResult {
  pass: boolean
  label: string
}

export interface StepAssertionResults {
  /** Indexed by threadIndex — mirrors `ScenarioStepRun.threads`. */
  perThread: AssertionResult[][]
  batch: AssertionResult[]
}

/** The request line a step sent — every thread of a step sends the same request. The URL is the
 * shared copy: its credential query params and the run's secret values are masked
 * (UX-workflow-secrets-in-run-history). Headers and body are not kept. */
export interface ScenarioStepRequest {
  method: HttpMethod
  url: string
}

export interface ScenarioStepRun {
  stepId: string
  label: string
  /** Snapshot of the step's own `blocking` config at run-start — excluded from the run's aggregate
   * outcome (`computeRunOutcome`) when `false`. */
  blocking: boolean
  /** The deleted endpoint the step was detached from when it ran (ADR 037 §6.4); missing when it
   *  wasn't, and on runs recorded before sync deleted. */
  detachedFrom?: string | null
  /** The login this step's `Inherit` sent with (ADR 039 §7), by name, so the run view reads
   *  *Seller → Buyer → Admin* and survives a renamed or deleted login; missing when the step sent no
   *  login's credentials, when the project has one login, and on runs recorded before this. */
  loginName?: string | null
  /** What the step sent, set once it fires; missing before that and on runs recorded before
   *  runs kept it (UX-workflow-failed-step-no-response). */
  request?: ScenarioStepRequest | null
  threads: ScenarioThreadResult[]
  assertionResults?: StepAssertionResults
}

export type ScenarioRunStatus = 'idle' | 'running' | 'done' | 'blocked'

export interface ScenarioRunResult {
  status: ScenarioRunStatus
  steps: ScenarioStepRun[]
  /** Shared variable pool populated by step `extract` rules, read by later steps' interpolation. */
  threadVariables: Record<string, string>
  /** The credential values the run's steps sent (`sentCredentialValues`), kept so the Run view masks
   * them exactly as History saves them (UX-workflow-secrets-in-run-history). Live only, never saved. */
  sentCredentials?: string[]
  /** The environment the run started with, `null` for none. Live only: History has its own field. */
  environmentName?: string | null
  /** Populated only when `status === 'blocked'` — the exact `{{key}}` names that could not be
   * resolved from any scope (env/project/global) or any step's `extract` rules before dispatch. */
  unresolvedVariables?: string[]
  /** Populated only when `status === 'blocked'` for a reason other than unresolved variables —
   * e.g. the OAuth 2.0 token fetch in the run's pre-flight failed (ADR 026 §3). */
  blockReason?: string
  /** `blockReason` is a step short of its file: the banner offers Open Edit, where it is picked. */
  missingFile?: boolean
}

/** A persisted, historical record of a completed run — see `ScenarioRunResult` for the live/ephemeral shape. */
export interface ScenarioRun {
  id: string
  scenario_suite_id: string
  created_by: string
  /** Who ran it (ADR 037 §6.2). */
  created_by_name: string | null
  /** The environment the run used, written by the client; `null` for a run with none selected or
   *  recorded before runs kept it (ADR 037 §6.2). */
  environment_name: string | null
  passed: boolean | null
  started_at: string
  finished_at: string
  steps: ScenarioStepRun[]
  thread_variables: Record<string, string>
  created_at: string
}

export interface CreateScenarioRunPayload {
  steps: ScenarioStepRun[]
  thread_variables: Record<string, string>
  passed: boolean | null
  started_at: string
  finished_at: string
  environment_name: string | null
}
