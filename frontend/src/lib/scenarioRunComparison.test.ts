import { describe, it, expect } from 'vitest'
import { summarizeRules, statusDistribution, realStepOutcome } from './scenarioRunComparison'
import type { ScenarioStepRun } from '@/types/scenario'

function makeStep(overrides: Partial<ScenarioStepRun> = {}): ScenarioStepRun {
  return {
    stepId: 'step-1',
    label: 'Redeem Coupon',
    blocking: true,
    threads: [{ threadIndex: 0, status: 'success', responseStatus: 201, durationMs: 40, responseBody: null, firedAtMs: 100 }],
    assertionResults: { perThread: [[{ pass: true, label: 'status eq 201' }]], batch: [] },
    ...overrides,
  }
}

describe('summarizeRules', () => {
  it('aggregates a per-thread rule over every thread', () => {
    const step = makeStep({
      threads: Array.from({ length: 5 }, (_, i) => ({
        threadIndex: i,
        status: 'success' as const,
        responseStatus: 201,
        durationMs: 40,
        responseBody: null,
        firedAtMs: 100,
      })),
      assertionResults: {
        perThread: [
          [{ pass: true, label: 'rule0-thread0' }],
          [{ pass: false, label: 'rule0-thread1' }],
          [{ pass: false, label: 'rule0-thread2' }],
          [{ pass: true, label: 'rule0-thread3' }],
          [{ pass: true, label: 'rule0-thread4' }],
        ],
        batch: [],
      },
    })
    const summary = summarizeRules(step)
    expect(summary).toHaveLength(1)
    expect(summary[0]).toMatchObject({
      kind: 'perThread',
      index: 0,
      passed: 3,
      total: 5,
      failingLabel: 'rule0-thread1',
    })
  })

  it('matches batch rules by index although labels embed the observed value', () => {
    const stepA = makeStep({
      assertionResults: { perThread: [], batch: [{ pass: false, label: 'Expected exactly 1 response with status 201 — got 5' }] },
    })
    const stepB = makeStep({
      assertionResults: { perThread: [], batch: [{ pass: false, label: 'Expected exactly 1 response with status 201 — got 1' }] },
    })
    const a = summarizeRules(stepA)
    const b = summarizeRules(stepB)
    expect(a[0].kind).toBe('batch')
    expect(a[0].index).toBe(b[0].index)
    expect(a[0].kind).toBe(b[0].kind)
  })

  it('returns [] without a step or assertion results', () => {
    expect(summarizeRules(undefined)).toEqual([])
    expect(summarizeRules(makeStep({ assertionResults: undefined }))).toEqual([])
  })
})

describe('statusDistribution', () => {
  it('counts threads per status', () => {
    const step = makeStep({
      threads: [
        { threadIndex: 0, status: 'success', responseStatus: 201, durationMs: 10, responseBody: null, firedAtMs: 0 },
        { threadIndex: 1, status: 'error', responseStatus: 422, durationMs: 10, responseBody: null, firedAtMs: 0 },
        { threadIndex: 2, status: 'error', responseStatus: 422, durationMs: 10, responseBody: null, firedAtMs: 0 },
      ],
    })
    expect(statusDistribution(step)).toBe('201×1 · 422×2')
  })

  it('maps status 0 and null to no response', () => {
    const step = makeStep({
      threads: [
        { threadIndex: 0, status: 'error', responseStatus: 0, durationMs: 10, responseBody: null, firedAtMs: 0 },
        { threadIndex: 1, status: 'error', responseStatus: null, durationMs: 10, responseBody: null, firedAtMs: 0 },
      ],
    })
    expect(statusDistribution(step)).toBe('no response×2')
  })

  it('returns null for a single thread', () => {
    const step = makeStep()
    expect(statusDistribution(step)).toBeNull()
  })
})

describe('realStepOutcome', () => {
  it('ignores the blocking flag', () => {
    const passing = makeStep({ blocking: false })
    expect(realStepOutcome(passing)).toBe('passed')
    const failing = makeStep({
      blocking: false,
      threads: [{ threadIndex: 0, status: 'error', responseStatus: 409, durationMs: 10, responseBody: null, firedAtMs: 0 }],
      assertionResults: { perThread: [[{ pass: false, label: 'status eq 201' }]], batch: [] },
    })
    expect(realStepOutcome(failing)).toBe('assertions_failed')
  })
})