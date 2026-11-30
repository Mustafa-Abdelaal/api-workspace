import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, screen } from '@testing-library/react'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { resetUIStore } from '@/lib/store'
import { resetScenarioRunStore, useScenarioRunStore } from '@/stores/scenarioRunStore'
import { mockUser, mockScenarioSuites } from '@/test/handlers'
import { playEffect } from '@/lib/sakuga'
import type {
  ScenarioRunStatus,
  ScenarioStepRun,
  ScenarioThreadResult,
  ScenarioThreadStatus,
  StepAssertionResults,
} from '@/types/scenario'
import { ScenarioRunView } from './ScenarioRunView'

vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(() => Promise.resolve()) }))

// A two-step suite, so a run has more than one step to finish (and charge for).
const suite = {
  ...mockScenarioSuites[0],
  thread_count: 1,
  steps: [
    { ...mockScenarioSuites[0].steps[0], id: 'step-1', label: 'Step one' },
    { ...mockScenarioSuites[0].steps[0], id: 'step-2', label: 'Step two' },
  ],
}

function thread(
  threadIndex: number,
  status: ScenarioThreadStatus,
  responseStatus: number | null,
): ScenarioThreadResult {
  return { threadIndex, status, responseStatus, durationMs: 10, responseBody: null, firedAtMs: 100 }
}

function step(
  stepId: string,
  threads: ScenarioThreadResult[],
  assertionResults?: StepAssertionResults,
  blocking = true,
): ScenarioStepRun {
  return { stepId, label: stepId, blocking, threads, ...(assertionResults ? { assertionResults } : {}) }
}

const pend = (i: number) => thread(i, 'pending', null)
const ok = (i: number) => thread(i, 'success', 201)

const PASSING: ScenarioStepRun[] = [
  step('step-1', [ok(0)], { perThread: [[{ pass: true, label: 'status eq 201' }]], batch: [] }),
  step('step-2', [ok(0)], { perThread: [[{ pass: true, label: 'status eq 201' }]], batch: [] }),
]

const FAILING: ScenarioStepRun[] = [
  step('step-1', [ok(0)], { perThread: [[{ pass: true, label: 'status eq 201' }]], batch: [] }),
  step('step-2', [ok(0)], { perThread: [[{ pass: false, label: 'status eq 201' }]], batch: [] }),
]

/** Replace this suite's run with a fresh object/array reference so memoised steps redraw. */
function setRun(status: ScenarioRunStatus, steps: ScenarioStepRun[]) {
  act(() => {
    useScenarioRunStore.setState({ runs: { [suite.id]: { status, steps, threadVariables: {} } } })
  })
}

describe('ScenarioRunView anime effects', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetScenarioRunStore()
    vi.mocked(playEffect).mockClear()
  })

  afterEach(() => {
    vi.mocked(playEffect).mockClear()
  })

  it('a run that passes plays one pass burst on the verdict bar', () => {
    setRun('running', PASSING)
    renderWithProviders(<ScenarioRunView suite={suite} />)

    setRun('done', PASSING)

    expect(vi.mocked(playEffect)).toHaveBeenCalledOnce()
    const [el, kind] = vi.mocked(playEffect).mock.calls[0]
    expect(kind).toBe('run-pass')
    // The effect is aimed at the verdict bar, which carries the outcome badge's "passed" text.
    expect((el as Element | null)?.textContent).toContain('passed')
    expect(vi.mocked(playEffect)).not.toHaveBeenCalledWith(expect.anything(), 'run-fail')
  })

  it('a run whose assertions fail plays one fail crack', () => {
    setRun('running', FAILING)
    renderWithProviders(<ScenarioRunView suite={suite} />)

    setRun('done', FAILING)

    expect(vi.mocked(playEffect)).toHaveBeenCalledOnce()
    expect(vi.mocked(playEffect).mock.calls[0][1]).toBe('run-fail')
    expect(vi.mocked(playEffect)).not.toHaveBeenCalledWith(expect.anything(), 'run-pass')
  })

  it('a run with no assertions passes when every blocking thread got 2xx and cracks when one got 4xx/5xx', () => {
    const all2xx = [step('step-1', [ok(0)]), step('step-2', [thread(0, 'success', 200)])]
    setRun('running', all2xx)
    const first = renderWithProviders(<ScenarioRunView suite={suite} />)
    setRun('done', all2xx)
    expect(vi.mocked(playEffect)).toHaveBeenCalledOnce()
    expect(vi.mocked(playEffect).mock.calls[0][1]).toBe('run-pass')
    first.unmount()

    vi.mocked(playEffect).mockClear()
    // A blocking step answered 409: no assertions, but a non-2xx answer cracks the run.
    const one4xx = [step('step-1', [ok(0)]), step('step-2', [thread(0, 'error', 409)])]
    setRun('running', one4xx)
    const second = renderWithProviders(<ScenarioRunView suite={suite} />)
    setRun('done', one4xx)
    expect(vi.mocked(playEffect)).toHaveBeenCalledOnce()
    expect(vi.mocked(playEffect).mock.calls[0][1]).toBe('run-fail')
    second.unmount()

    vi.mocked(playEffect).mockClear()
    // A non-blocking step ("allowed to fail") that answered 409 must still pass the run.
    const nonBlocking4xx = [
      step('step-1', [ok(0)]),
      step('step-2', [thread(0, 'error', 409)], undefined, false),
    ]
    setRun('running', nonBlocking4xx)
    renderWithProviders(<ScenarioRunView suite={suite} />)
    setRun('done', nonBlocking4xx)
    expect(vi.mocked(playEffect)).toHaveBeenCalledOnce()
    expect(vi.mocked(playEffect).mock.calls[0][1]).toBe('run-pass')
    expect(vi.mocked(playEffect)).not.toHaveBeenCalledWith(expect.anything(), 'run-fail')
  })

  it('each finished step charges once at Stop, however many threads it has', () => {
    const three = (fn: (i: number) => ScenarioThreadResult) => [fn(0), fn(1), fn(2)]
    const steps = (s1: ScenarioThreadResult[], s2: ScenarioThreadResult[]) => [
      step('step-1', s1),
      step('step-2', s2),
    ]

    setRun('running', steps(three(pend), three(pend)))
    renderWithProviders(<ScenarioRunView suite={suite} />)
    const stop = screen.getByRole('button', { name: 'Stop run' })

    setRun('running', steps([ok(0), pend(1), pend(2)], three(pend)))
    setRun('running', steps([ok(0), ok(1), pend(2)], three(pend)))
    setRun('running', steps([ok(0), ok(1), ok(2)], three(pend))) // step 1's last thread lands
    setRun('running', steps([ok(0), ok(1), ok(2)], [ok(0), pend(1), pend(2)]))
    setRun('running', steps([ok(0), ok(1), ok(2)], [ok(0), ok(1), pend(2)]))
    setRun('running', steps([ok(0), ok(1), ok(2)], [ok(0), ok(1), ok(2)])) // step 2's last thread lands

    // Once per finished step, never per thread, each aimed at the Stop button.
    expect(vi.mocked(playEffect).mock.calls).toEqual([
      [stop, 'run-charge'],
      [stop, 'run-charge'],
    ])
  })

  it('a stopped run charges for its finished step and plays no finish', () => {
    const running2 = [thread(0, 'running', null)]
    const cancelled = [thread(0, 'error', 0)]

    setRun('running', [step('step-1', [pend(0)]), step('step-2', running2)])
    renderWithProviders(<ScenarioRunView suite={suite} />)

    setRun('running', [step('step-1', [ok(0)]), step('step-2', running2)]) // step 1 lands → charge
    setRun('running', [step('step-1', [ok(0)]), step('step-2', cancelled)]) // Stop: status 0, no charge
    setRun('done', [step('step-1', [ok(0)]), step('step-2', cancelled)])

    expect(vi.mocked(playEffect)).toHaveBeenCalledTimes(1)
    expect(vi.mocked(playEffect).mock.calls[0][1]).toBe('run-charge')
    expect(vi.mocked(playEffect)).not.toHaveBeenCalledWith(expect.anything(), 'run-pass')
    expect(vi.mocked(playEffect)).not.toHaveBeenCalledWith(expect.anything(), 'run-fail')
  })

  it('a step that got no response plays no charge and its run no finish', () => {
    const running2 = [thread(0, 'running', null)]
    const networkError = [thread(0, 'error', 0)]

    setRun('running', [step('step-1', [pend(0)]), step('step-2', running2)])
    renderWithProviders(<ScenarioRunView suite={suite} />)

    setRun('running', [step('step-1', [ok(0)]), step('step-2', running2)]) // step 1 lands → charge
    setRun('running', [step('step-1', [ok(0)]), step('step-2', networkError)]) // status 0, no charge
    setRun('done', [step('step-1', [ok(0)]), step('step-2', networkError)])

    expect(vi.mocked(playEffect)).toHaveBeenCalledTimes(1)
    expect(vi.mocked(playEffect).mock.calls[0][1]).toBe('run-charge')
    expect(vi.mocked(playEffect)).not.toHaveBeenCalledWith(expect.anything(), 'run-pass')
    expect(vi.mocked(playEffect)).not.toHaveBeenCalledWith(expect.anything(), 'run-fail')
  })

  it('a run with a still-pending step (a run error) plays no finish', () => {
    // A run stopped during a pre-step delay leaves later threads pending with a null status and no
    // status-0 thread, so the earlier status-0 guard never fires — the run_error guard must.
    const pending2 = [thread(0, 'pending', null)]
    setRun('running', [step('step-1', [ok(0)]), step('step-2', pending2)])
    renderWithProviders(<ScenarioRunView suite={suite} />)

    setRun('done', [step('step-1', [ok(0)]), step('step-2', pending2)])

    expect(vi.mocked(playEffect)).not.toHaveBeenCalled()
  })

  it('a blocked run plays nothing, the next passing run plays its burst', () => {
    setRun('blocked', [])
    renderWithProviders(<ScenarioRunView suite={suite} />)
    expect(vi.mocked(playEffect)).not.toHaveBeenCalled()

    setRun('running', PASSING)
    setRun('done', PASSING)

    expect(vi.mocked(playEffect)).toHaveBeenCalledOnce()
    expect(vi.mocked(playEffect).mock.calls[0][1]).toBe('run-pass')
  })

  it('reopening a finished run plays nothing until a new run finishes', () => {
    setRun('done', PASSING)
    const { rerender } = renderWithProviders(<ScenarioRunView suite={suite} />)
    expect(vi.mocked(playEffect)).not.toHaveBeenCalled()

    rerender(<ScenarioRunView suite={suite} />)
    expect(vi.mocked(playEffect)).not.toHaveBeenCalled()

    setRun('running', PASSING)
    setRun('done', PASSING)

    expect(vi.mocked(playEffect)).toHaveBeenCalledOnce()
    expect(vi.mocked(playEffect).mock.calls[0][1]).toBe('run-pass')
  })

  it('switching to a different suite does not replay the previous suite\'s finish', () => {
    // WorkspacePage renders the active tab's view with no per-tab key, so switching workflow tabs
    // reuses this instance with a different suite prop — A's running must not finish B's done run.
    const suiteB = { ...suite, id: 'suite-b', name: 'Suite B' }
    act(() => {
      useScenarioRunStore.setState({
        runs: {
          [suite.id]: { status: 'running', steps: PASSING, threadVariables: {} },
          [suiteB.id]: { status: 'done', steps: PASSING, threadVariables: {} },
        },
      })
    })

    const { rerender } = renderWithProviders(<ScenarioRunView suite={suite} />)
    expect(vi.mocked(playEffect)).not.toHaveBeenCalled()

    rerender(<ScenarioRunView suite={suiteB} />)
    expect(vi.mocked(playEffect)).not.toHaveBeenCalled()
  })
})