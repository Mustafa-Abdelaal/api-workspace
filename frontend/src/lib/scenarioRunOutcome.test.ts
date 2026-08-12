import { describe, expect, it } from 'vitest'
import { computeRunOutcome, outcomeToLegacyPassed } from './scenarioRunOutcome'
import type { ScenarioStepRun, ScenarioThreadResult } from '@/types/scenario'

function thread(overrides: Partial<ScenarioThreadResult> & { threadIndex: number }): ScenarioThreadResult {
  return {
    status: 'success',
    responseStatus: 200,
    durationMs: 10,
    responseBody: null,
    firedAtMs: 0,
    ...overrides,
  }
}

function step(overrides: Partial<ScenarioStepRun> & { stepId: string }): ScenarioStepRun {
  return {
    label: overrides.stepId,
    blocking: true,
    threads: [thread({ threadIndex: 0 })],
    ...overrides,
  }
}

describe('computeRunOutcome', () => {
  it('returns run_error when the run was blocked (pre-flight unresolved variable check)', () => {
    expect(computeRunOutcome([], true)).toBe('run_error')
  })

  it('returns run_error when a blocking step has a dispatch-level failure (responseStatus 0)', () => {
    const steps = [step({ stepId: 'a', threads: [thread({ threadIndex: 0, responseStatus: 0 })] })]
    expect(computeRunOutcome(steps, false)).toBe('run_error')
  })

  it('does not return run_error for a dispatch failure on a non-blocking step', () => {
    const steps = [
      step({
        stepId: 'setup',
        blocking: false,
        threads: [thread({ threadIndex: 0, responseStatus: 0 })],
      }),
      step({
        stepId: 'main',
        threads: [thread({ threadIndex: 0, responseStatus: 200 })],
        assertionResults: { perThread: [[{ pass: true, label: 'ok' }]], batch: [] },
      }),
    ]
    expect(computeRunOutcome(steps, false)).toBe('passed')
  })

  it('returns passed when every configured assertion passes', () => {
    const steps = [
      step({
        stepId: 'a',
        assertionResults: { perThread: [[{ pass: true, label: 'ok' }]], batch: [{ pass: true, label: 'batch ok' }] },
      }),
    ]
    expect(computeRunOutcome(steps, false)).toBe('passed')
  })

  it('returns assertions_failed when a blocking step assertion fails', () => {
    const steps = [
      step({
        stepId: 'a',
        assertionResults: { perThread: [[{ pass: false, label: 'nope' }]], batch: [] },
      }),
    ]
    expect(computeRunOutcome(steps, false)).toBe('assertions_failed')
  })

  it('excludes a non-blocking step failing assertion from the aggregate outcome', () => {
    const steps = [
      step({
        stepId: 'setup',
        blocking: false,
        assertionResults: { perThread: [[{ pass: false, label: 'expected 422' }]], batch: [] },
      }),
      step({
        stepId: 'main',
        assertionResults: { perThread: [[{ pass: true, label: 'ok' }]], batch: [] },
      }),
    ]
    expect(computeRunOutcome(steps, false)).toBe('passed')
  })

  it('returns no_assertions when no blocking step configured any assertions', () => {
    const steps = [step({ stepId: 'a' }), step({ stepId: 'b', blocking: false })]
    expect(computeRunOutcome(steps, false)).toBe('no_assertions')
  })
})

describe('outcomeToLegacyPassed', () => {
  it('maps passed to true', () => {
    expect(outcomeToLegacyPassed('passed')).toBe(true)
  })

  it('maps assertions_failed to false', () => {
    expect(outcomeToLegacyPassed('assertions_failed')).toBe(false)
  })

  it('maps run_error to false', () => {
    expect(outcomeToLegacyPassed('run_error')).toBe(false)
  })

  it('maps no_assertions to null', () => {
    expect(outcomeToLegacyPassed('no_assertions')).toBeNull()
  })
})
