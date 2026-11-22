import { describe, it, expect } from 'vitest'
import { computeFlakyAssertions } from './scenarioFlakiness'
import type { ScenarioRun } from '@/types/scenario'

function makeRun(overrides: Partial<ScenarioRun> = {}): ScenarioRun {
  return {
    id: 'run-1',
    scenario_suite_id: 'suite-1',
    created_by: 'user-1',
    created_by_name: null,
    environment_name: null,
    passed: true,
    started_at: '2026-08-04T10:00:00.000000Z',
    finished_at: '2026-08-04T10:00:01.000000Z',
    steps: [],
    thread_variables: {},
    created_at: '2026-08-04T10:00:01.000000Z',
    ...overrides,
  }
}

describe('computeFlakyAssertions', () => {
  it('returns nothing with fewer than two runs', () => {
    const run = makeRun({
      steps: [
        {
          stepId: 'step-1',
          label: 'Redeem Coupon',
          blocking: true,
          threads: [{ threadIndex: 0, status: 'success', responseStatus: 201, durationMs: 42, responseBody: null, firedAtMs: 100 }],
          assertionResults: { perThread: [[{ pass: true, label: 'Expected status to be 201 — got 201' }]], batch: [] },
        },
      ],
    })
    expect(computeFlakyAssertions([run])).toEqual([])
    expect(computeFlakyAssertions([])).toEqual([])
  })

  it('returns nothing when a perThread rule passes consistently across runs', () => {
    const stepA = {
      stepId: 'step-1',
      label: 'Redeem Coupon',
      blocking: true,
      threads: [{ threadIndex: 0, status: 'success' as const, responseStatus: 201, durationMs: 42, responseBody: null, firedAtMs: 100 }],
      assertionResults: { perThread: [[{ pass: true, label: 'Expected status to be 201 — got 201' }]], batch: [] },
    }
    const runA = makeRun({ id: 'run-1', created_at: '2026-08-04T10:00:00.000000Z', steps: [stepA] })
    const runB = makeRun({ id: 'run-2', created_at: '2026-08-05T10:00:00.000000Z', steps: [stepA] })
    expect(computeFlakyAssertions([runA, runB])).toEqual([])
  })

  it('flags a perThread rule whose pass outcome flips across runs', () => {
    const passingStep = {
      stepId: 'step-1',
      label: 'Redeem Coupon',
      blocking: true,
      threads: [{ threadIndex: 0, status: 'success' as const, responseStatus: 201, durationMs: 42, responseBody: null, firedAtMs: 100 }],
      assertionResults: { perThread: [[{ pass: true, label: 'Expected status to be 201 — got 201' }]], batch: [] },
    }
    const failingStep = {
      ...passingStep,
      assertionResults: { perThread: [[{ pass: false, label: 'Expected status to be 201 — got 409' }]], batch: [] },
    }
    const runA = makeRun({ id: 'run-1', created_at: '2026-08-04T10:00:00.000000Z', steps: [passingStep] })
    const runB = makeRun({ id: 'run-2', created_at: '2026-08-05T10:00:00.000000Z', steps: [failingStep] })
    const runC = makeRun({ id: 'run-3', created_at: '2026-08-06T10:00:00.000000Z', steps: [passingStep] })

    // One flip across two runs is not enough to call a rule flaky (UX-workflow-flaky-banner).
    expect(computeFlakyAssertions([runA, runB])).toEqual([])

    const flaky = computeFlakyAssertions([runA, runB, runC])
    expect(flaky).toHaveLength(1)
    expect(flaky[0]).toMatchObject({
      stepId: 'step-1',
      stepLabel: 'Redeem Coupon',
      kind: 'perThread',
      ruleIndex: 0,
      passHistory: [true, false, true],
    })
    // Display label comes from the most recent failing result.
    expect(flaky[0].label).toBe('Expected status to be 201 — got 409')
  })

  it('aggregates a perThread rule across threads within one run — flaky only if the aggregate flips', () => {
    const allPassRun = makeRun({
      id: 'run-1',
      created_at: '2026-08-04T10:00:00.000000Z',
      steps: [
        {
          stepId: 'step-1',
          label: 'Race',
          blocking: true,
          threads: [
            { threadIndex: 0, status: 'success', responseStatus: 201, durationMs: 10, responseBody: null, firedAtMs: 0 },
            { threadIndex: 1, status: 'success', responseStatus: 201, durationMs: 10, responseBody: null, firedAtMs: 0 },
          ],
          assertionResults: {
            perThread: [
              [{ pass: true, label: 'a' }],
              [{ pass: true, label: 'a' }],
            ],
            batch: [],
          },
        },
      ],
    })
    const oneFailRun = makeRun({
      id: 'run-2',
      created_at: '2026-08-05T10:00:00.000000Z',
      steps: [
        {
          stepId: 'step-1',
          label: 'Race',
          blocking: true,
          threads: [
            { threadIndex: 0, status: 'success', responseStatus: 201, durationMs: 10, responseBody: null, firedAtMs: 0 },
            { threadIndex: 1, status: 'error', responseStatus: 409, durationMs: 10, responseBody: null, firedAtMs: 0 },
          ],
          assertionResults: {
            perThread: [
              [{ pass: true, label: 'a' }],
              [{ pass: false, label: 'b' }],
            ],
            batch: [],
          },
        },
      ],
    })
    const flaky = computeFlakyAssertions([allPassRun, oneFailRun, { ...allPassRun, id: 'run-3', created_at: '2026-08-06T10:00:00.000000Z' }])
    expect(flaky).toHaveLength(1)
    expect(flaky[0].passHistory).toEqual([true, false, true])
  })

  it('flags a batch rule whose pass outcome flips across runs', () => {
    const stepPassing = {
      stepId: 'step-1',
      label: 'Race',
      blocking: true,
      threads: [{ threadIndex: 0, status: 'success' as const, responseStatus: 201, durationMs: 10, responseBody: null, firedAtMs: 0 }],
      assertionResults: { perThread: [], batch: [{ pass: true, label: 'Expected exactly 1 response with status 201 — got 1' }] },
    }
    const stepFailing = {
      ...stepPassing,
      assertionResults: { perThread: [], batch: [{ pass: false, label: 'Expected exactly 1 response with status 201 — got 2' }] },
    }
    const runA = makeRun({ id: 'run-1', created_at: '2026-08-04T10:00:00.000000Z', steps: [stepPassing] })
    const runB = makeRun({ id: 'run-2', created_at: '2026-08-05T10:00:00.000000Z', steps: [stepFailing] })

    const runC = makeRun({ id: 'run-3', created_at: '2026-08-06T10:00:00.000000Z', steps: [stepPassing] })

    const flaky = computeFlakyAssertions([runA, runB, runC])
    expect(flaky).toHaveLength(1)
    expect(flaky[0].kind).toBe('batch')
  })

  it('quotes the most recent failing result even when the newest run passes', () => {
    const step = (pass: boolean, label: string, batchLabel: string) => ({
      stepId: 'step-1',
      label: 'Redeem Coupon',
      blocking: true,
      threads: [{ threadIndex: 0, status: 'success' as const, responseStatus: 200, durationMs: 10, responseBody: null, firedAtMs: 0 }],
      assertionResults: { perThread: [[{ pass, label }]], batch: [{ pass, label: batchLabel }] },
    })
    const runs = [
      makeRun({ id: 'run-1', created_at: '2026-08-04T10:00:00.000000Z', steps: [step(false, 'Expected status to be 200 — got 500', 'Expected 1 response — got 0')] }),
      makeRun({ id: 'run-2', created_at: '2026-08-05T10:00:00.000000Z', steps: [step(false, 'Expected status to be 200 — got 409', 'Expected 1 response — got 2')] }),
      makeRun({ id: 'run-3', created_at: '2026-08-06T10:00:00.000000Z', steps: [step(true, 'Expected status to be 200 — got 200', 'Expected 1 response — got 1')] }),
    ]

    const flaky = computeFlakyAssertions(runs)
    expect(flaky).toHaveLength(2)
    expect(flaky.find((f) => f.kind === 'perThread')?.label).toBe('Expected status to be 200 — got 409')
    expect(flaky.find((f) => f.kind === 'batch')?.label).toBe('Expected 1 response — got 2')
  })

  it('ignores a rule that only appears in one of the runs (suite edited between runs)', () => {
    const runA = makeRun({
      id: 'run-1',
      created_at: '2026-08-04T10:00:00.000000Z',
      steps: [
        {
          stepId: 'step-1',
          label: 'Redeem Coupon',
          blocking: true,
          threads: [{ threadIndex: 0, status: 'success', responseStatus: 201, durationMs: 42, responseBody: null, firedAtMs: 100 }],
          assertionResults: { perThread: [[{ pass: true, label: 'a' }]], batch: [] },
        },
      ],
    })
    const runB = makeRun({
      id: 'run-2',
      created_at: '2026-08-05T10:00:00.000000Z',
      steps: [
        {
          stepId: 'step-2-new',
          label: 'New Step',
          blocking: true,
          threads: [{ threadIndex: 0, status: 'success', responseStatus: 201, durationMs: 42, responseBody: null, firedAtMs: 100 }],
          assertionResults: { perThread: [[{ pass: false, label: 'b' }]], batch: [] },
        },
      ],
    })
    expect(computeFlakyAssertions([runA, runB])).toEqual([])
  })

  it('is order-independent — sorts by created_at internally regardless of input order', () => {
    const passingStep = {
      stepId: 'step-1',
      label: 'Redeem Coupon',
      blocking: true,
      threads: [{ threadIndex: 0, status: 'success' as const, responseStatus: 201, durationMs: 42, responseBody: null, firedAtMs: 100 }],
      assertionResults: { perThread: [[{ pass: true, label: 'passing-label' }]], batch: [] },
    }
    const failingStep = {
      ...passingStep,
      assertionResults: { perThread: [[{ pass: false, label: 'failing-label' }]], batch: [] },
    }
    const older = makeRun({ id: 'run-old', created_at: '2026-08-04T10:00:00.000000Z', steps: [failingStep] })
    const newer = makeRun({ id: 'run-new', created_at: '2026-08-05T10:00:00.000000Z', steps: [passingStep] })

    const oldest = makeRun({ id: 'run-oldest', created_at: '2026-08-03T10:00:00.000000Z', steps: [failingStep] })

    // Pass them in reverse-chronological order, matching the API's typical listing order.
    const flaky = computeFlakyAssertions([newer, older, oldest])
    expect(flaky[0].passHistory).toEqual([false, false, true])
    // The newest run passes, so the label comes from the (older) failing run.
    expect(flaky[0].label).toBe('failing-label')
  })

  it('compares runs only with runs from the same environment (ADR 037 §6.2)', () => {
    const step = (pass: boolean) => ({
      stepId: 'step-1',
      label: 'Redeem Coupon',
      blocking: true,
      threads: [{ threadIndex: 0, status: 'success' as const, responseStatus: 201, durationMs: 42, responseBody: null, firedAtMs: 100 }],
      assertionResults: { perThread: [[{ pass, label: pass ? 'ok' : 'failed here' }]], batch: [] },
    })
    // Always passes on staging, always fails on local: not flaky anywhere.
    const steady = [
      makeRun({ id: 'a', environment_name: 'staging', steps: [step(true)], created_at: '2026-08-04T10:00:01Z' }),
      makeRun({ id: 'b', environment_name: 'local', steps: [step(false)], created_at: '2026-08-04T10:00:02Z' }),
      makeRun({ id: 'c', environment_name: 'staging', steps: [step(true)], created_at: '2026-08-04T10:00:03Z' }),
      makeRun({ id: 'd', environment_name: 'local', steps: [step(false)], created_at: '2026-08-04T10:00:04Z' }),
    ]
    expect(computeFlakyAssertions(steady)).toEqual([])

    // Flipping within local is flaky, and says where.
    const flipping = [...steady, makeRun({ id: 'e', environment_name: 'local', steps: [step(true)], created_at: '2026-08-04T10:00:05Z' })]
    const flaky = computeFlakyAssertions(flipping)
    expect(flaky).toHaveLength(1)
    expect(flaky[0].environmentName).toBe('local')
    expect(flaky[0].passHistory).toEqual([false, false, true])
  })
})
