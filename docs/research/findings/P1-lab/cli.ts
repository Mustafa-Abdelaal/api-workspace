// P1 lab: a minimal headless Workflow runner that reuses Postboy's own pure modules
// (request building, assertions, extraction, outcome, JUnit export) from frontend/src.
// Usage: node dist/postboy-run.mjs --workflow workflow.json --env env.json [--junit out.xml] [--json out.json]
import { readFileSync, writeFileSync } from 'node:fs'
import { buildExecutionRequest } from '@/lib/buildExecutionRequest'
import { evaluatePerThreadAssertions, evaluateBatchAssertions } from '@/lib/scenarioAssertions'
import { mergeThreadVariables } from '@/lib/scenarioVariables'
import { computeRunOutcome, outcomeToLegacyPassed } from '@/lib/scenarioRunOutcome'
import { scenarioRunJUnitXml, scenarioRunExportJson } from '@/lib/scenarioRunExport'
import type { ScenarioRun, ScenarioStepRun, ScenarioSuite, ScenarioThreadResult } from '@/types/scenario'

const args = new Map<string, string>()
for (let i = 2; i < process.argv.length; i += 2) args.set(process.argv[i].replace(/^--/, ''), process.argv[i + 1])
const EXIT = { passed: 0, no_assertions: 0, assertions_failed: 1, usage: 2, run_error: 3 } as const
if (!args.get('workflow') || !args.get('env')) { console.error('usage: --workflow FILE --env FILE'); process.exit(EXIT.usage) }

const suite: ScenarioSuite = JSON.parse(readFileSync(args.get('workflow')!, 'utf8'))
const env: { name: string; baseUrl: string; variables: Record<string, string> } = JSON.parse(readFileSync(args.get('env')!, 'utf8'))
// --env-var key=value overrides, the flag every CLI runner converges on
const overrides: Record<string, string> = {}
for (const [k, v] of args) if (k === 'env-var') { const [key, ...rest] = v.split('='); overrides[key] = rest.join('=') }
for (const [k, v] of Object.entries(process.env)) if (k.startsWith('POSTBOY_VAR_')) overrides[k.slice(12)] = v ?? ''

const startedAt = new Date()
const pool: Record<string, string> = {}
const stepRuns: ScenarioStepRun[] = []
let blocked = false
const t0 = performance.now()

for (const step of suite.steps.filter((s) => s.enabled !== false)) {
  const threads = step.thread_count ?? suite.thread_count
  if ((step.delay_ms ?? suite.delay_ms) > 0) await new Promise((r) => setTimeout(r, step.delay_ms ?? suite.delay_ms))
  const built = buildExecutionRequest({
    method: step.method, url: step.url, pathParams: step.path_params,
    rawBody: step.body == null ? null : JSON.stringify(step.body),
    explicitHeaders: Object.entries(step.headers ?? {}).map(([key, value]) => ({ key, value })),
    scopes: [pool, overrides, env.variables],
    authType: step.auth_type, authConfig: step.auth_config,
    projectDefaultHeaders: [], baseUrl: env.baseUrl,
  })
  if (built.unresolvedKeys.length) {
    console.error(`✗ ${step.label}: unresolved ${built.unresolvedKeys.join(', ')}`)
    blocked = true
    break
  }
  const { request } = built
  // Fire every thread at once. Node's fetch (undici) has no per-origin cap by default.
  const results: ScenarioThreadResult[] = await Promise.all(
    Array.from({ length: threads }, async (_, threadIndex) => {
      const firedAtMs = performance.now() - t0
      try {
        const res = await fetch(request.url, { method: request.method, headers: request.headers, body: request.body ?? undefined, signal: AbortSignal.timeout(30_000) })
        const responseBody = await res.text()
        return { threadIndex, status: 'success', responseStatus: res.status, responseBody, durationMs: Math.round(performance.now() - t0 - firedAtMs), firedAtMs, firedAtEpochMs: startedAt.getTime() + firedAtMs }
      } catch (e) {
        return { threadIndex, status: 'error', responseStatus: 0, responseBody: null, statusText: String(e), durationMs: null, firedAtMs, firedAtEpochMs: startedAt.getTime() + firedAtMs }
      }
    }),
  )
  const perThread = results.map((t) => evaluatePerThreadAssertions(step.assertions?.perThread, t))
  const batch = evaluateBatchAssertions(step.assertions?.batch, results)
  Object.assign(pool, mergeThreadVariables(step.extract ?? undefined, results.map((t) => t.threadIndex), results.map((t) => t.responseBody)))
  const run: ScenarioStepRun = { stepId: step.id, label: step.label, blocking: step.blocking !== false, request: { method: step.method, url: request.url }, threads: results, assertionResults: { perThread, batch } }
  stepRuns.push(run)
  const failed = [...perThread.flat(), ...batch].filter((r) => !r.pass)
  const statuses = Object.entries(results.reduce<Record<string, number>>((m, t) => ({ ...m, [t.responseStatus ?? 0]: (m[t.responseStatus ?? 0] ?? 0) + 1 }), {})).map(([s, n]) => `${n}×${s}`).join(' ')
  const spread = Math.max(...results.map((t) => t.firedAtMs ?? 0)) - Math.min(...results.map((t) => t.firedAtMs ?? 0))
  console.log(`${failed.length ? '✗' : '✓'} ${step.label}  [${threads} thread(s), fired within ${spread.toFixed(1)} ms]  ${statuses}`)
  for (const f of failed.slice(0, 3)) console.log(`    ${f.label}`)
  if (failed.length && step.blocking !== false && args.get('bail') === 'true') break
}

const outcome = computeRunOutcome(stepRuns, blocked)
const finishedAt = new Date()
const record: ScenarioRun = {
  id: 'cli', scenario_suite_id: suite.id, created_by: 'cli', created_by_name: 'CI', environment_name: env.name,
  passed: outcomeToLegacyPassed(outcome), started_at: startedAt.toISOString(), finished_at: finishedAt.toISOString(),
  steps: stepRuns, thread_variables: pool, created_at: finishedAt.toISOString(),
}
if (args.get('junit')) writeFileSync(args.get('junit')!, scenarioRunJUnitXml(record, suite.name))
if (args.get('json')) writeFileSync(args.get('json')!, scenarioRunExportJson(record, suite.name))
console.log(`Outcome: ${outcome}`)
process.exit(EXIT[outcome])
