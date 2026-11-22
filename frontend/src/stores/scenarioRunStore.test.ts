import { beforeEach, describe, expect, it } from 'vitest'
import { useScenarioRunStore, resetScenarioRunStore } from './scenarioRunStore'
import type { AssertionResult, ScenarioStepRun } from '@/types/scenario'

const SUITE = 'suite-store-test'

const STEPS: ScenarioStepRun[] = [
  {
    stepId: 'step-1',
    label: 'Step One',
    blocking: true,
    threads: [
      { threadIndex: 0, status: 'pending', responseStatus: null, durationMs: null, responseBody: null, firedAtMs: null },
      { threadIndex: 1, status: 'pending', responseStatus: null, durationMs: null, responseBody: null, firedAtMs: null },
    ],
  },
]

describe('scenarioRunStore', () => {
  beforeEach(() => {
    resetScenarioRunStore()
  })

  it('starts with an empty runs map', () => {
    expect(useScenarioRunStore.getState().runs).toEqual({})
  })

  // ── startRun ──────────────────────────────────────────────────────────────

  it('startRun seeds the run with pending threads, status running, and an empty variable pool', () => {
    useScenarioRunStore.getState().startRun(SUITE, STEPS)
    const run = useScenarioRunStore.getState().runs[SUITE]
    expect(run.status).toBe('running')
    expect(run.steps[0].threads.every((t) => t.status === 'pending')).toBe(true)
    expect(run.threadVariables).toEqual({})
  })

  // ── blockRun ──────────────────────────────────────────────────────────────

  it('blockRun sets status to blocked with no threads and records the unresolved keys', () => {
    useScenarioRunStore.getState().blockRun(SUITE, ['raceBaseUrl', 'fixtureId'])
    const run = useScenarioRunStore.getState().runs[SUITE]
    expect(run.status).toBe('blocked')
    expect(run.steps).toEqual([])
    expect(run.threadVariables).toEqual({})
    expect(run.unresolvedVariables).toEqual(['raceBaseUrl', 'fixtureId'])
  })

  it('blockRun overwrites a prior run entry for the same suite (re-run after fixing variables)', () => {
    useScenarioRunStore.getState().startRun(SUITE, STEPS)
    useScenarioRunStore.getState().blockRun(SUITE, ['raceBaseUrl'])
    const run = useScenarioRunStore.getState().runs[SUITE]
    expect(run.status).toBe('blocked')
    expect(run.steps).toEqual([])
  })

  // ── setThreadStatus ───────────────────────────────────────────────────────

  it('setThreadStatus updates only the targeted thread', () => {
    useScenarioRunStore.getState().startRun(SUITE, STEPS)
    useScenarioRunStore.getState().setThreadStatus(SUITE, 'step-1', 0, 'running')

    const threads = useScenarioRunStore.getState().runs[SUITE].steps[0].threads
    expect(threads[0].status).toBe('running')
    expect(threads[1].status).toBe('pending')
  })

  it('setThreadStatus is a no-op when the run does not exist', () => {
    useScenarioRunStore.getState().setThreadStatus(SUITE, 'step-1', 0, 'running')
    expect(useScenarioRunStore.getState().runs[SUITE]).toBeUndefined()
  })

  // ── recordThreadResult ────────────────────────────────────────────────────

  it('recordThreadResult marks a 2xx response as success', () => {
    useScenarioRunStore.getState().startRun(SUITE, STEPS)
    useScenarioRunStore.getState().recordThreadResult(SUITE, 'step-1', 0, 201, 42, '{"ok":true}')

    const thread = useScenarioRunStore.getState().runs[SUITE].steps[0].threads[0]
    expect(thread).toEqual({
      threadIndex: 0,
      status: 'success',
      responseStatus: 201,
      durationMs: 42,
      responseBody: '{"ok":true}',
      firedAtMs: null,
    })
  })

  it('recordThreadResult marks a non-2xx response as error', () => {
    useScenarioRunStore.getState().startRun(SUITE, STEPS)
    useScenarioRunStore.getState().recordThreadResult(SUITE, 'step-1', 1, 409, 12, '{"message":"Conflict"}')

    const thread = useScenarioRunStore.getState().runs[SUITE].steps[0].threads[1]
    expect(thread.status).toBe('error')
    expect(thread.responseStatus).toBe(409)
    expect(thread.responseBody).toBe('{"message":"Conflict"}')
  })

  it('recording one thread does not affect a sibling thread (multi-state isolation)', () => {
    useScenarioRunStore.getState().startRun(SUITE, STEPS)
    useScenarioRunStore.getState().recordThreadResult(SUITE, 'step-1', 0, 200, 10, '{}')

    const threads = useScenarioRunStore.getState().runs[SUITE].steps[0].threads
    expect(threads[0].status).toBe('success')
    expect(threads[1].status).toBe('pending')
  })

  // ── recordThreadFired ─────────────────────────────────────────────────────

  it('recordThreadFired stamps the targeted thread with a dispatch timestamp', () => {
    useScenarioRunStore.getState().startRun(SUITE, STEPS)
    useScenarioRunStore.getState().recordThreadFired(SUITE, 'step-1', 0, 123.45, 1700000000123.45)

    const threads = useScenarioRunStore.getState().runs[SUITE].steps[0].threads
    expect(threads[0].firedAtMs).toBe(123.45)
    expect(threads[0].firedAtEpochMs).toBe(1700000000123.45)
    expect(threads[1].firedAtMs).toBeNull()
  })

  it('recordThreadFired is a no-op when the run does not exist', () => {
    useScenarioRunStore.getState().recordThreadFired(SUITE, 'step-1', 0, 123.45, 1700000000123.45)
    expect(useScenarioRunStore.getState().runs[SUITE]).toBeUndefined()
  })

  // ── recordAssertionResults ───────────────────────────────────────────────────

  it('recordAssertionResults attaches perThread and batch results to the targeted step', () => {
    useScenarioRunStore.getState().startRun(SUITE, STEPS)
    const perThread: AssertionResult[][] = [
      [{ pass: true, label: 'status eq 201' }],
      [{ pass: false, label: 'status eq 201' }],
    ]
    const batch: AssertionResult[] = [{ pass: true, label: '201 × eq 1' }]
    useScenarioRunStore.getState().recordAssertionResults(SUITE, 'step-1', perThread, batch)

    const step = useScenarioRunStore.getState().runs[SUITE].steps[0]
    expect(step.assertionResults).toEqual({ perThread, batch })
  })

  it('recordAssertionResults is a no-op when the run does not exist', () => {
    useScenarioRunStore.getState().recordAssertionResults(SUITE, 'step-1', [], [])
    expect(useScenarioRunStore.getState().runs[SUITE]).toBeUndefined()
  })

  it('recordStepRequest attaches the request line to the targeted step', () => {
    useScenarioRunStore.getState().startRun(SUITE, STEPS)
    useScenarioRunStore.getState().recordStepRequest(SUITE, 'step-1', { method: 'POST', url: 'https://api.test/cart' })

    expect(useScenarioRunStore.getState().runs[SUITE].steps[0].request).toEqual({ method: 'POST', url: 'https://api.test/cart' })
  })

  it('recordSentCredentials keeps each sent credential once', () => {
    useScenarioRunStore.getState().startRun(SUITE, STEPS)
    useScenarioRunStore.getState().recordSentCredentials(SUITE, ['Bearer abc123', 'abc123'])
    useScenarioRunStore.getState().recordSentCredentials(SUITE, ['abc123'])

    expect(useScenarioRunStore.getState().runs[SUITE].sentCredentials).toEqual(['Bearer abc123', 'abc123'])
  })

  it('recordStepRequest is a no-op when the run does not exist', () => {
    useScenarioRunStore.getState().recordStepRequest(SUITE, 'step-1', { method: 'GET', url: '/x' })
    expect(useScenarioRunStore.getState().runs[SUITE]).toBeUndefined()
  })

  // ── mergeThreadVariables ─────────────────────────────────────────────────

  it('mergeThreadVariables adds extracted keys into the run variable pool', () => {
    useScenarioRunStore.getState().startRun(SUITE, STEPS)
    useScenarioRunStore.getState().mergeThreadVariables(SUITE, { couponToken: 'abc123' })

    expect(useScenarioRunStore.getState().runs[SUITE].threadVariables).toEqual({ couponToken: 'abc123' })
  })

  it('mergeThreadVariables overwrites an existing key from a later step', () => {
    useScenarioRunStore.getState().startRun(SUITE, STEPS)
    useScenarioRunStore.getState().mergeThreadVariables(SUITE, { couponToken: 'first' })
    useScenarioRunStore.getState().mergeThreadVariables(SUITE, { couponToken: 'second', sessionId: 'xyz' })

    expect(useScenarioRunStore.getState().runs[SUITE].threadVariables).toEqual({
      couponToken: 'second',
      sessionId: 'xyz',
    })
  })

  it('mergeThreadVariables is a no-op when the run does not exist', () => {
    useScenarioRunStore.getState().mergeThreadVariables(SUITE, { couponToken: 'abc123' })
    expect(useScenarioRunStore.getState().runs[SUITE]).toBeUndefined()
  })

  // ── finishRun ─────────────────────────────────────────────────────────────

  it('finishRun sets status to done', () => {
    useScenarioRunStore.getState().startRun(SUITE, STEPS)
    useScenarioRunStore.getState().finishRun(SUITE)
    expect(useScenarioRunStore.getState().runs[SUITE].status).toBe('done')
  })

  // ── clearRun ──────────────────────────────────────────────────────────────

  it('clearRun removes the run entry entirely', () => {
    useScenarioRunStore.getState().startRun(SUITE, STEPS)
    useScenarioRunStore.getState().clearRun(SUITE)
    expect(useScenarioRunStore.getState().runs[SUITE]).toBeUndefined()
  })

  it('clearRun is a no-op when the run does not exist', () => {
    useScenarioRunStore.getState().clearRun('nonexistent')
    expect(useScenarioRunStore.getState().runs).toEqual({})
  })

  // ── Step identity (UX-workflow-run-render-cost) ───────────────────────────

  it('a thread result, fired time, status and assertion result replace only their own step', () => {
    const stepB: ScenarioStepRun = { ...STEPS[0], stepId: 'step-2', label: 'Step Two' }
    useScenarioRunStore.getState().startRun(SUITE, [STEPS[0], stepB])
    const store = useScenarioRunStore.getState()
    const before = store.runs[SUITE].steps

    store.setThreadStatus(SUITE, 'step-1', 0, 'running')
    store.recordThreadFired(SUITE, 'step-1', 0, 1, 2)
    store.recordThreadResult(SUITE, 'step-1', 0, 200, 12, '{}')
    store.recordAssertionResults(SUITE, 'step-1', [[], []], [])
    store.recordStepRequest(SUITE, 'step-1', { method: 'GET', url: '/x' })

    const after = useScenarioRunStore.getState().runs[SUITE].steps
    expect(after[1]).toBe(before[1])
    expect(after[0]).not.toBe(before[0])
    // The step's other thread keeps its object too.
    expect(after[0].threads[1]).toBe(before[0].threads[1])
  })

  // ── Multi-suite isolation ─────────────────────────────────────────────────

  it('mutations on one suite run do not affect another suite run', () => {
    const SUITE_B = 'suite-b'
    useScenarioRunStore.getState().startRun(SUITE, STEPS)
    useScenarioRunStore.getState().startRun(SUITE_B, STEPS)
    useScenarioRunStore.getState().finishRun(SUITE)

    expect(useScenarioRunStore.getState().runs[SUITE].status).toBe('done')
    expect(useScenarioRunStore.getState().runs[SUITE_B].status).toBe('running')
  })
})
