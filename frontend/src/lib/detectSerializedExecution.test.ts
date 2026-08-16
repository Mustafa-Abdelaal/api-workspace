import { describe, expect, it } from 'vitest'
import { detectLikelySerializedExecution } from './detectSerializedExecution'
import type { ScenarioThreadResult } from '@/types/scenario'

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

describe('detectLikelySerializedExecution', () => {
  it('flags a run whose durations increase near-linearly with threadIndex (the CLAUDE.md §9 tell)', () => {
    // Mirrors the documented live repro: 434ms -> 1671ms across a sequential-processing run.
    const durations = [434, 621, 803, 990, 1180, 1362, 1540, 1671]
    const threads = durations.map((durationMs, threadIndex) => thread({ threadIndex, durationMs }))
    expect(detectLikelySerializedExecution(threads)).toBe(true)
  })

  it('does not flag a run whose durations cluster regardless of dispatch order (genuine concurrency)', () => {
    const durations = [312, 289, 305, 298, 320, 301, 295, 310]
    const threads = durations.map((durationMs, threadIndex) => thread({ threadIndex, durationMs }))
    expect(detectLikelySerializedExecution(threads)).toBe(false)
  })

  it('does not flag below the minimum sample size, even with a perfect linear trend', () => {
    const threads = [
      thread({ threadIndex: 0, durationMs: 100 }),
      thread({ threadIndex: 1, durationMs: 200 }),
      thread({ threadIndex: 2, durationMs: 300 }),
      thread({ threadIndex: 3, durationMs: 400 }),
    ]
    expect(detectLikelySerializedExecution(threads)).toBe(false)
  })

  it('excludes threads with a null duration (pending/error) from the sample', () => {
    const settledLinear = [434, 621, 803, 990, 1180, 1362, 1540, 1671]
    const threads: ScenarioThreadResult[] = [
      ...settledLinear.map((durationMs, threadIndex) => thread({ threadIndex, durationMs })),
      thread({ threadIndex: 8, status: 'pending', responseStatus: null, durationMs: null, firedAtMs: null }),
    ]
    expect(detectLikelySerializedExecution(threads)).toBe(true)
  })

  it('does not flag a single-thread step', () => {
    const threads = [thread({ threadIndex: 0, durationMs: 42 })]
    expect(detectLikelySerializedExecution(threads)).toBe(false)
  })
})
