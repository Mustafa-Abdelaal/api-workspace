import type { ScenarioStep } from '@/types/scenario'

/**
 * The steps a chained re-run sends: every failed step, plus every enabled step before the
 * last failed step that has `extract` rules — so a failed step reading {{token}} gets the
 * shared-variable pool rebuilt once from the earlier extractors. Passed steps that extract
 * nothing are not repeated.
 */
export function stepIdsToReplay(
  enabledSteps: Pick<ScenarioStep, 'id' | 'extract'>[],
  failedStepIds: string[],
): string[] {
  const failed = new Set(failedStepIds)
  let lastFailedIndex = -1
  for (let i = enabledSteps.length - 1; i >= 0; i--) {
    if (failed.has(enabledSteps[i].id)) {
      lastFailedIndex = i
      break
    }
  }
  if (lastFailedIndex === -1) return []
  const replay: string[] = []
  for (let i = 0; i <= lastFailedIndex; i++) {
    const step = enabledSteps[i]
    if (failed.has(step.id) || (step.extract?.length ?? 0) > 0) replay.push(step.id)
  }
  return replay
}

/**
 * Re-run from a chosen step onward: earlier enabled steps with `extract` rules (so variables
 * are rebuilt), then the chosen step and every enabled step after it, all in suite order.
 */
export function stepIdsFromStep(
  enabledSteps: Pick<ScenarioStep, 'id' | 'extract'>[],
  startStepId: string,
): string[] {
  const startIndex = enabledSteps.findIndex((step) => step.id === startStepId)
  if (startIndex === -1) return []
  const result: string[] = []
  for (let i = 0; i < startIndex; i++) {
    const step = enabledSteps[i]
    if ((step.extract?.length ?? 0) > 0) result.push(step.id)
  }
  for (let i = startIndex; i < enabledSteps.length; i++) {
    result.push(enabledSteps[i].id)
  }
  return result
}