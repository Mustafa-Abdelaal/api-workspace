import { redactRunForHistory } from '@/lib/scenarioRunRedaction'
import { computeRunOutcome } from '@/lib/scenarioRunOutcome'
import type { ScenarioRun, ScenarioStepRun } from '@/types/scenario'

/**
 * A History run as a file (UX-workflow-postman-runner-parity): the run's own JSON snapshot, or a
 * JUnit XML report a CI system reads. Both are built from the masked copy — credentials, credential
 * fields in responses and credential-like variables come out `[redacted]`, like History shows them
 * (UX-workflow-secrets-in-run-history). Runs saved before masking are masked here too.
 */

function maskedRun(run: ScenarioRun): { steps: ScenarioStepRun[]; threadVariables: Record<string, string> } {
  return redactRunForHistory(run.steps, run.thread_variables, new Set(), [])
}

/** `checkout-flow-run-2026-10-21T09-30-00` — safe on every file system. */
export function scenarioRunFileName(workflowName: string, run: Pick<ScenarioRun, 'started_at'>, extension: 'json' | 'xml'): string {
  const slug =
    workflowName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'workflow'
  const stamp = run.started_at.replace(/\.\d+Z?$|Z$/, '').replace(/[:]/g, '-')
  return `${slug}-run-${stamp}.${extension}`
}

/** The run as Postboy recorded it, masked, with its outcome spelled out. */
export function scenarioRunExportJson(run: ScenarioRun, workflowName: string): string {
  const masked = maskedRun(run)
  return JSON.stringify(
    {
      format: 'postboy-workflow-run',
      version: 1,
      workflow: workflowName,
      run_id: run.id,
      environment: run.environment_name,
      run_by: run.created_by_name,
      started_at: run.started_at,
      finished_at: run.finished_at,
      outcome: computeRunOutcome(run.steps, false),
      thread_variables: masked.threadVariables,
      steps: masked.steps,
    },
    null,
    2,
  )
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
    // Control characters other than tab and newlines, lone surrogates and U+FFFE/U+FFFF aren't allowed in XML 1.0.
    // eslint-disable-next-line no-control-regex -- stripping the characters XML forbids is the point
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '')
}

function seconds(ms: number): string {
  return (ms / 1000).toFixed(3)
}

/** The longest thread: the step's threads fire together, so that's how long the step took. */
function stepDurationMs(step: ScenarioStepRun): number {
  return Math.max(0, ...step.threads.map((thread) => thread.durationMs ?? 0))
}

interface StepVerdict {
  /** `error`: a thread got no response; `failure`: a rule failed; `stopped`: the run stopped first. */
  kind: 'passed' | 'failure' | 'error' | 'stopped'
  messages: string[]
}

function stepVerdict(step: ScenarioStepRun): StepVerdict {
  if (step.threads.some((thread) => thread.status === 'pending' || thread.status === 'running')) {
    return { kind: 'stopped', messages: ['The run stopped before this step finished.'] }
  }
  const unanswered = step.threads.filter((thread) => thread.responseStatus === 0)
  if (unanswered.length > 0) {
    return { kind: 'error', messages: [`${unanswered.length} of ${step.threads.length} threads got no response.`] }
  }
  const counts = new Map<string, number>()
  for (const results of step.assertionResults?.perThread ?? []) {
    for (const result of results) if (!result.pass) counts.set(result.label, (counts.get(result.label) ?? 0) + 1)
  }
  const messages = [...counts].map(([label, count]) => `${label} (${count} of ${step.threads.length} threads)`)
  for (const result of step.assertionResults?.batch ?? []) if (!result.pass) messages.push(result.label)
  return messages.length > 0 ? { kind: 'failure', messages } : { kind: 'passed', messages: [] }
}

/** What the step sent and got back, for the test case's output. */
function stepOutput(step: ScenarioStepRun): string {
  const statuses = new Map<string, number>()
  for (const thread of step.threads) {
    const status = thread.responseStatus === 0 ? 'no response' : String(thread.responseStatus ?? 'pending')
    statuses.set(status, (statuses.get(status) ?? 0) + 1)
  }
  const lines = [
    ...(step.request ? [`${step.request.method} ${step.request.url}`] : []),
    `Responses: ${[...statuses].map(([status, count]) => `${count} × ${status}`).join(', ')}`,
  ]
  if (step.blocking === false) lines.push("Continue on failure is on: this step's failures don't fail the run.")
  return lines.join('\n')
}

/**
 * One `<testcase>` per step that ran, in run order. A failed rule is a `<failure>`, a thread with no
 * response an `<error>`, and a step the run stopped before is `<skipped>`. A step with Continue on
 * failure reports its failed rules in its output only, so the report fails exactly when the run did.
 */
export function scenarioRunJUnitXml(run: ScenarioRun, workflowName: string): string {
  const { steps } = maskedRun(run)
  let failures = 0
  let errors = 0
  let skipped = 0
  const cases = steps.map((step, index) => {
    const verdict = stepVerdict(step)
    const counted = step.blocking !== false || verdict.kind === 'stopped' ? verdict.kind : 'passed'
    const output = [stepOutput(step), ...(counted === 'passed' ? verdict.messages : [])].join('\n')
    let detail = ''
    if (counted === 'failure') {
      failures++
      detail = `      <failure message="${escapeXml(verdict.messages[0])}">${escapeXml(verdict.messages.join('\n'))}</failure>\n`
    } else if (counted === 'error') {
      errors++
      detail = `      <error message="${escapeXml(verdict.messages[0])}">${escapeXml(verdict.messages.join('\n'))}</error>\n`
    } else if (counted === 'stopped') {
      skipped++
      detail = `      <skipped message="${escapeXml(verdict.messages[0])}"/>\n`
    }
    return (
      `    <testcase name="${escapeXml(`${index + 1}. ${step.label}`)}" classname="${escapeXml(workflowName)}" time="${seconds(stepDurationMs(step))}">\n` +
      detail +
      `      <system-out>${escapeXml(output)}</system-out>\n` +
      `    </testcase>`
    )
  })
  // The server keeps run times to the second, so a short run's span can read 0: the steps ran one
  // after another, so their durations together are the floor.
  const stepsMs = steps.reduce((sum, step) => sum + stepDurationMs(step), 0)
  const totalMs = Math.max(stepsMs, Date.parse(run.finished_at) - Date.parse(run.started_at) || 0)
  const environment = run.environment_name ? ` (${run.environment_name})` : ''
  const counts = `tests="${steps.length}" failures="${failures}" errors="${errors}" skipped="${skipped}" time="${seconds(totalMs)}"`
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<testsuites name="${escapeXml(workflowName)}" ${counts}>`,
    `  <testsuite name="${escapeXml(workflowName + environment)}" ${counts} timestamp="${escapeXml(run.started_at)}">`,
    ...cases,
    '  </testsuite>',
    '</testsuites>',
    '',
  ].join('\n')
}

/** Hands the browser a file to save. */
export function saveTextFile(fileName: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  // Revoking synchronously cancels the download in some browsers; give it a second.
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
