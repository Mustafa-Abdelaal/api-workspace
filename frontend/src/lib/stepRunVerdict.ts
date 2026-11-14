import type { ScenarioStepRun } from '@/types/scenario'

export type StepRunVerdict = 'passed' | 'failed' | 'error' | 'unchecked' | 'running'

export function stepRunVerdict(step: ScenarioStepRun): StepRunVerdict {
  if (step.threads.some((t) => t.status === 'pending' || t.status === 'running')) return 'running'

  if (step.threads.some((t) => t.responseStatus === 0)) return 'error'

  const results = [
    ...(step.assertionResults?.perThread.flat() ?? []),
    ...(step.assertionResults?.batch ?? []),
  ]
  if (results.length === 0) return 'unchecked'
  return results.every((result) => result.pass) ? 'passed' : 'failed'
}

export function isRunFailure(step: ScenarioStepRun): boolean {
  if (step.blocking === false) return false
  const verdict = stepRunVerdict(step)
  return verdict === 'failed' || verdict === 'error'
}

export function summarizeRun(steps: ScenarioStepRun[]): { total: number; failed: number; durationMs: number } {
  let failed = 0
  let durationMs = 0
  for (const step of steps) {
    const slowest = step.threads.reduce((max, thread) => Math.max(max, thread.durationMs ?? 0), 0)
    durationMs += slowest
    if (isRunFailure(step)) failed += 1
  }
  return { total: steps.length, failed, durationMs }
}

export function formatRunDuration(ms: number): string {
  if (ms < 1000) return `${ms} ms`
  return `${(ms / 1000).toFixed(1)} s`
}