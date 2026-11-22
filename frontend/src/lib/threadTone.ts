import type { ScenarioStepRun, StepAssertionConfig } from '@/types/scenario'

export type ThreadTone = 'ok' | 'bad' | 'warn'

export function threadTones(step: ScenarioStepRun): Record<number, ThreadTone> | null {
  const ar = step.assertionResults
  const hasPerThread = !!ar?.perThread?.some((results) => Array.isArray(results) && results.length > 0)
  const hasBatch = Array.isArray(ar?.batch) && (ar?.batch?.length ?? 0) > 0
  if (!hasPerThread && !hasBatch) return null

  const batchFailed = !!ar?.batch?.some((r) => !r.pass)

  const tones: Record<number, ThreadTone> = {}
  for (const thread of step.threads) {
    if (thread.status === 'pending' || thread.status === 'running') continue

    const perThread = ar?.perThread?.[thread.threadIndex]
    const threadFailed = Array.isArray(perThread) && perThread.some((r) => !r.pass)
    const tone: ThreadTone =
      thread.responseStatus === 0 ? 'bad' : threadFailed ? 'bad' : batchFailed ? 'warn' : 'ok'
    tones[thread.threadIndex] = tone
  }
  return tones
}

export function toneClass(tone: ThreadTone): string {
  if (tone === 'bad') return 'bg-red-500'
  if (tone === 'warn') return 'bg-orange-500'
  return 'bg-green-500'
}

/**
 * The colour of a settled thread of a step with no rules, shared by its chip dot and its timeline bar
 * so one answer never reads two ways (UX-run-colour-vocabulary): a 2xx answer is green, anything else
 * (a 3xx, a 4xx, a 5xx, no response) is red.
 */
export function unjudgedStatusClass(responseStatus: number | null): string {
  return responseStatus !== null && responseStatus >= 200 && responseStatus < 300 ? 'bg-green-500' : 'bg-red-500'
}

/** Whether a step's assertion config contains any rule at all (per-thread or whole-batch). */
export function stepHasRules(assertions: StepAssertionConfig | null | undefined): boolean {
  if (!assertions) return false
  return (assertions.perThread?.length ?? 0) > 0 || (assertions.batch?.length ?? 0) > 0
}
