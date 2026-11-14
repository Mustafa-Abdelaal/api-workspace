import { describe, it, expect } from 'vitest'
import { stepRunVerdict, isRunFailure, summarizeRun, formatRunDuration } from './stepRunVerdict'
import type { ScenarioStepRun } from '@/types/scenario'

function makeStep(overrides: Partial<ScenarioStepRun> = {}): ScenarioStepRun {
  return {
    stepId: 'step-1',
    label: 'Redeem Coupon',
    blocking: true,
    threads: [{ threadIndex: 0, status: 'success', responseStatus: 201, durationMs: 42, responseBody: null, firedAtMs: 100 }],
    ...overrides,
  }
}

describe('stepRunVerdict', () => {
  it('returns passed for a step whose rules all pass', () => {
    const step = makeStep({
      assertionResults: { perThread: [[{ pass: true, label: 'status eq 201' }]], batch: [] },
    })
    expect(stepRunVerdict(step)).toBe('passed')
  })

  it('returns failed when a rule fails', () => {
    const step = makeStep({
      assertionResults: { perThread: [[{ pass: false, label: 'status eq 201' }]], batch: [] },
    })
    expect(stepRunVerdict(step)).toBe('failed')
  })

  it('returns error when a thread has responseStatus 0, outranking a failed rule', () => {
    const step = makeStep({
      threads: [{ threadIndex: 0, status: 'error', responseStatus: 0, durationMs: 12, responseBody: null, firedAtMs: 100 }],
      assertionResults: { perThread: [[{ pass: false, label: 'status eq 201' }]], batch: [] },
    })
    expect(stepRunVerdict(step)).toBe('error')
  })

  it('returns unchecked when there are no rules', () => {
    const step = makeStep()
    expect(stepRunVerdict(step)).toBe('unchecked')
  })

  it('returns running while a thread is pending', () => {
    const step = makeStep({
      threads: [{ threadIndex: 0, status: 'pending', responseStatus: null, durationMs: null, responseBody: null, firedAtMs: null }],
    })
    expect(stepRunVerdict(step)).toBe('running')
  })

  it('returns running while a thread is running', () => {
    const step = makeStep({
      threads: [{ threadIndex: 0, status: 'running', responseStatus: null, durationMs: null, responseBody: null, firedAtMs: 100 }],
    })
    expect(stepRunVerdict(step)).toBe('running')
  })
})

describe('isRunFailure', () => {
  it('is true for a failed step', () => {
    const step = makeStep({
      assertionResults: { perThread: [[{ pass: false, label: 'status eq 201' }]], batch: [] },
    })
    expect(isRunFailure(step)).toBe(true)
  })

  it('is true for an error step', () => {
    const step = makeStep({
      threads: [{ threadIndex: 0, status: 'error', responseStatus: 0, durationMs: 12, responseBody: null, firedAtMs: 100 }],
    })
    expect(isRunFailure(step)).toBe(true)
  })

  it('is false for a non-blocking failed step', () => {
    const step = makeStep({
      blocking: false,
      assertionResults: { perThread: [[{ pass: false, label: 'status eq 201' }]], batch: [] },
    })
    expect(isRunFailure(step)).toBe(false)
  })

  it('is false for a passing step', () => {
    const step = makeStep({
      assertionResults: { perThread: [[{ pass: true, label: 'status eq 201' }]], batch: [] },
    })
    expect(isRunFailure(step)).toBe(false)
  })
})

describe('summarizeRun', () => {
  it('counts run failures and sums each step slowest thread', () => {
    const steps = [
      makeStep({
        stepId: 'a',
        threads: [
          { threadIndex: 0, status: 'success', responseStatus: 201, durationMs: 40, responseBody: null, firedAtMs: 100 },
          { threadIndex: 1, status: 'success', responseStatus: 201, durationMs: 80, responseBody: null, firedAtMs: 100 },
        ],
        assertionResults: { perThread: [[{ pass: true, label: 'ok' }], [{ pass: true, label: 'ok' }]], batch: [] },
      }),
      makeStep({
        stepId: 'b',
        threads: [{ threadIndex: 0, status: 'error', responseStatus: 0, durationMs: 12, responseBody: null, firedAtMs: 100 }],
      }),
      makeStep({
        stepId: 'c',
        blocking: false,
        threads: [{ threadIndex: 0, status: 'success', responseStatus: 200, durationMs: 5, responseBody: null, firedAtMs: 100 }],
        assertionResults: { perThread: [[{ pass: false, label: 'x' }]], batch: [] },
      }),
    ]
    const summary = summarizeRun(steps)
    expect(summary.total).toBe(3)
    expect(summary.failed).toBe(1)
    expect(summary.durationMs).toBe(80 + 12 + 5)
  })
})

describe('formatRunDuration', () => {
  it('formats under 1000 ms as ms', () => {
    expect(formatRunDuration(820)).toBe('820 ms')
  })
  it('formats 1000+ ms as seconds with one decimal', () => {
    expect(formatRunDuration(1400)).toBe('1.4 s')
  })
})