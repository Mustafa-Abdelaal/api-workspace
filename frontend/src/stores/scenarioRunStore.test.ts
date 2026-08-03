import { beforeEach, describe, expect, it } from 'vitest'
import { useScenarioRunStore, resetScenarioRunStore } from './scenarioRunStore'
import type { ScenarioStepRun } from '@/types/scenario'

const SUITE = 'suite-store-test'

const STEPS: ScenarioStepRun[] = [
  {
    stepId: 'step-1',
    label: 'Step One',
    threads: [
      { threadIndex: 0, status: 'pending', responseStatus: null, durationMs: null },
      { threadIndex: 1, status: 'pending', responseStatus: null, durationMs: null },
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

  it('startRun seeds the run with pending threads and status running', () => {
    useScenarioRunStore.getState().startRun(SUITE, STEPS)
    const run = useScenarioRunStore.getState().runs[SUITE]
    expect(run.status).toBe('running')
    expect(run.steps[0].threads.every((t) => t.status === 'pending')).toBe(true)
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
    useScenarioRunStore.getState().recordThreadResult(SUITE, 'step-1', 0, 201, 42)

    const thread = useScenarioRunStore.getState().runs[SUITE].steps[0].threads[0]
    expect(thread).toEqual({ threadIndex: 0, status: 'success', responseStatus: 201, durationMs: 42 })
  })

  it('recordThreadResult marks a non-2xx response as error', () => {
    useScenarioRunStore.getState().startRun(SUITE, STEPS)
    useScenarioRunStore.getState().recordThreadResult(SUITE, 'step-1', 1, 409, 12)

    const thread = useScenarioRunStore.getState().runs[SUITE].steps[0].threads[1]
    expect(thread.status).toBe('error')
    expect(thread.responseStatus).toBe(409)
  })

  it('recording one thread does not affect a sibling thread (multi-state isolation)', () => {
    useScenarioRunStore.getState().startRun(SUITE, STEPS)
    useScenarioRunStore.getState().recordThreadResult(SUITE, 'step-1', 0, 200, 10)

    const threads = useScenarioRunStore.getState().runs[SUITE].steps[0].threads
    expect(threads[0].status).toBe('success')
    expect(threads[1].status).toBe('pending')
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
