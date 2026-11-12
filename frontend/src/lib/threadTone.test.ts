import { describe, expect, it } from 'vitest'
import { threadTones, stepHasRules } from './threadTone'
import type { ScenarioStepRun } from '@/types/scenario'

function makeStep(overrides: Partial<ScenarioStepRun> = {}): ScenarioStepRun {
  return {
    stepId: 'step-1',
    label: 'Race',
    blocking: true,
    threads: [
      { threadIndex: 0, status: 'success', responseStatus: 201, durationMs: 42, responseBody: null, firedAtMs: 100 },
      { threadIndex: 1, status: 'error', responseStatus: 409, durationMs: 38, responseBody: null, firedAtMs: 100.2 },
      { threadIndex: 2, status: 'error', responseStatus: 409, durationMs: 38, responseBody: null, firedAtMs: 100.2 },
      { threadIndex: 3, status: 'error', responseStatus: 409, durationMs: 38, responseBody: null, firedAtMs: 100.2 },
      { threadIndex: 4, status: 'error', responseStatus: 409, durationMs: 38, responseBody: null, firedAtMs: 100.2 },
    ],
    ...overrides,
  }
}

describe('threadTones', () => {
  it('returns null when there are no assertionResults', () => {
    expect(threadTones(makeStep())).toBeNull()
  })

  it('returns null when perThread and batch are empty', () => {
    const step = makeStep({ assertionResults: { perThread: [[], [], [], [], []], batch: [] } })
    expect(threadTones(step)).toBeNull()
  })

  it('gives all ok for a passing race (batch rule passes, no per-thread rules)', () => {
    const step = makeStep({
      assertionResults: {
        perThread: [[], [], [], [], []],
        batch: [{ pass: true, label: 'exactly 4 responses with status 409' }],
      },
    })
    const tones = threadTones(step)
    expect(tones).not.toBeNull()
    for (let i = 0; i < 5; i++) expect(tones![i]).toBe('ok')
  })

  it('gives warn for every settled thread when a batch rule failed', () => {
    const step = makeStep({
      assertionResults: {
        perThread: [[], [], [], [], []],
        batch: [{ pass: false, label: 'exactly 4 responses with status 409' }],
      },
    })
    const tones = threadTones(step)
    expect(tones).not.toBeNull()
    for (let i = 0; i < 5; i++) expect(tones![i]).toBe('warn')
  })

  it('gives bad for a thread with a failed per-thread rule and ok/warn for others', () => {
    const step = makeStep({
      assertionResults: {
        perThread: [
          [{ pass: true, label: 'status eq 201' }],
          [{ pass: false, label: 'status eq 201' }],
          [],
          [],
          [],
        ],
        batch: [{ pass: true, label: 'exactly 4 responses with status 409' }],
      },
    })
    const tones = threadTones(step)!
    expect(tones[0]).toBe('ok')
    expect(tones[1]).toBe('bad')
    expect(tones[2]).toBe('ok')
  })

  it('gives bad for status 0 even when all rules pass', () => {
    const step = makeStep({
      threads: [
        { threadIndex: 0, status: 'error', responseStatus: 0, durationMs: 12, responseBody: null, firedAtMs: 100 },
      ],
      assertionResults: {
        perThread: [[]],
        batch: [{ pass: true, label: 'exactly 1 responses with status 201' }],
      },
    })
    const tones = threadTones(step)!
    expect(tones[0]).toBe('bad')
  })

  it('omits pending and running threads', () => {
    const step = makeStep({
      threads: [
        { threadIndex: 0, status: 'pending', responseStatus: null, durationMs: null, responseBody: null, firedAtMs: null },
        { threadIndex: 1, status: 'running', responseStatus: null, durationMs: null, responseBody: null, firedAtMs: 100 },
        { threadIndex: 2, status: 'success', responseStatus: 201, durationMs: 10, responseBody: null, firedAtMs: 100 },
      ],
      assertionResults: {
        perThread: [[], [], []],
        batch: [{ pass: false, label: 'batch failed' }],
      },
    })
    const tones = threadTones(step)!
    expect(tones[0]).toBeUndefined()
    expect(tones[1]).toBeUndefined()
    expect(tones[2]).toBe('warn')
  })

  it('treats missing perThread entries as no failed rule', () => {
    const step = makeStep({
      assertionResults: {
        perThread: [],
        batch: [{ pass: true, label: 'ok' }],
      },
    })
    const tones = threadTones(step)!
    for (let i = 0; i < 5; i++) expect(tones[i]).toBe('ok')
  })
})

describe('stepHasRules', () => {
  it('returns false for null/undefined', () => {
    expect(stepHasRules(null)).toBe(false)
    expect(stepHasRules(undefined)).toBe(false)
  })
  it('returns true when perThread has entries', () => {
    expect(stepHasRules({ perThread: [{ type: 'status', operator: 'eq', expected: 200 } as never], batch: [] })).toBe(true)
  })
  it('returns true when batch has entries', () => {
    expect(stepHasRules({ perThread: [], batch: [{ type: 'statusDistribution', rules: [] } as never] })).toBe(true)
  })
  it('returns false when both empty', () => {
    expect(stepHasRules({ perThread: [], batch: [] })).toBe(false)
  })
})
