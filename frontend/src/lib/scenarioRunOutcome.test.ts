import { describe, expect, it } from 'vitest'
import { computeRunOutcome, countStepsWithFailedAssertions, outcomeToLegacyPassed } from './scenarioRunOutcome'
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

  it('returns run_error when a thread never ran (the run was stopped), whatever else passed', () => {
    const steps = [
      step({ stepId: 'a' }),
      step({ stepId: 'b', threads: [thread({ threadIndex: 0, status: 'pending', responseStatus: null })] }),
    ]
    expect(computeRunOutcome(steps, false)).toBe('run_error')
  })

  it('also treats a thread still running at the end as an incomplete run', () => {
    const steps = [step({ stepId: 'a', threads: [thread({ threadIndex: 0, status: 'running', responseStatus: null })] })]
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

describe('countStepsWithFailedAssertions', () => {
  // Phase 6.2 impeccable critique: a run that both dispatch-errors on one step AND fails
  // assertions on another used to suppress the assertions_failed signal entirely — this
  // is the additive count `RunOutcomeBadge` layers on top of `computeRunOutcome`'s single
  // primary outcome so neither finding is silently dropped.

  it('counts a blocking step with at least one failing assertion, even when the run outcome is run_error', () => {
    const steps = [
      step({ stepId: 'errored', threads: [thread({ threadIndex: 0, responseStatus: 0 })] }),
      step({
        stepId: 'raced',
        assertionResults: { perThread: [], batch: [{ pass: false, label: 'expected 49, got 45' }] },
      }),
    ]
    expect(computeRunOutcome(steps, false)).toBe('run_error')
    expect(countStepsWithFailedAssertions(steps)).toBe(1)
  })

  it('returns 0 when no blocking step has a failing assertion', () => {
    const steps = [
      step({ stepId: 'a', assertionResults: { perThread: [[{ pass: true, label: 'ok' }]], batch: [] } }),
    ]
    expect(countStepsWithFailedAssertions(steps)).toBe(0)
  })

  it('excludes a non-blocking step from the count even if its assertions failed', () => {
    const steps = [
      step({
        stepId: 'setup',
        blocking: false,
        assertionResults: { perThread: [[{ pass: false, label: 'expected 422' }]], batch: [] },
      }),
    ]
    expect(countStepsWithFailedAssertions(steps)).toBe(0)
  })

  it('counts multiple failing steps', () => {
    const steps = [
      step({ stepId: 'a', assertionResults: { perThread: [], batch: [{ pass: false, label: 'x' }] } }),
      step({ stepId: 'b', assertionResults: { perThread: [], batch: [{ pass: false, label: 'y' }] } }),
      step({ stepId: 'c', assertionResults: { perThread: [], batch: [{ pass: true, label: 'z' }] } }),
    ]
    expect(countStepsWithFailedAssertions(steps)).toBe(2)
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
