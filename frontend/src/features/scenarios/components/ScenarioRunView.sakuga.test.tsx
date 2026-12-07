import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { resetUIStore, useUIStore } from '@/lib/store'
import { resetScenarioRunStore, useScenarioRunStore } from '@/stores/scenarioRunStore'
import { mockUser, mockScenarioSuites } from '@/test/handlers'
import { playEffect } from '@/lib/sakuga'
import { countGreenStreak } from '@/lib/scenarioFinishEffect'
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
    const wasRunning = useScenarioRunStore.getState().runs[suite.id]?.status === 'running'
    useScenarioRunStore.setState({ runs: { [suite.id]: { status, steps, threadVariables: {} } } })
    // The run hook counts the streak right after a running run finishes, with or without the view;
    // a run that is simply there already when the view opens was counted earlier (or never).
    if (status === 'done' && wasRunning) countGreenStreak(suite.id)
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

// The step combo and the green streak (docs/plans/SAKUGA-FX-2.md §3.2).
describe('ScenarioRunView step combo and green streak', () => {
  const five = {
    ...suite,
    steps: [1, 2, 3, 4, 5].map((i) => ({ ...suite.steps[0], id: `s${i}`, label: `Call ${i}`, assertions: null })),
  }
  const waiting = () => five.steps.map((s) => step(s.id, [pend(0)]))
  /** The five steps with these answers; a step without one is still waiting. */
  const answered = (...statuses: number[]) =>
    five.steps.map((s, i) =>
      step(s.id, [i < statuses.length ? thread(0, statuses[i] >= 200 && statuses[i] < 300 ? 'success' : 'error', statuses[i]) : pend(0)]),
    )
  const calls = (...kinds: string[]) => vi.mocked(playEffect).mock.calls.filter(([, kind]) => kinds.includes(kind))
  const cardText = (options: unknown) => (options as { step: Element }).step.textContent

  function runOnce(...statuses: number[]) {
    setRun('running', waiting())
    setRun('done', answered(...statuses))
  }

  function renderRunning() {
    setRun('running', waiting())
    return renderWithProviders(<ScenarioRunView suite={five} />)
  }

  beforeEach(() => {
    resetUIStore()
    useUIStore.getState().setAnimeLevel('bold')
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetScenarioRunStore()
    vi.mocked(playEffect).mockClear()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.mocked(playEffect).mockClear()
  })

  it('five passing steps ask for step-combo with n = 1 to 5, each with its own step card', () => {
    renderRunning()

    setRun('running', answered(200, 200))
    setRun('done', answered(200, 200, 200, 200, 200))

    const combos = calls('step-combo')
    expect(combos.map(([, , options]) => options?.n)).toEqual([1, 2, 3, 4, 5])
    combos.forEach(([, , options], i) => expect(cardText(options)).toContain(`s${i + 1}`))
    const badge = screen.getByText('STEP COMBO ×5')
    // Aimed at the badge's live region, so the number is announced.
    expect(combos[4][0]).toBe(badge.parentElement)
    expect(badge.parentElement).toHaveAttribute('aria-live', 'polite')
  })

  it('a failure at step 4 breaks the combo once, on that step, and the count restarts', () => {
    renderRunning()

    setRun('done', answered(200, 200, 200, 409, 200))

    const breaks = calls('step-combo-break')
    expect(breaks).toHaveLength(1)
    expect(cardText(breaks[0][2])).toContain('s4')
    expect(calls('step-combo').map(([, , options]) => options?.n)).toEqual([1, 2, 3, 1])
  })

  it('a failure after a single pass breaks nothing', () => {
    renderRunning()

    setRun('done', answered(200, 500))

    expect(calls('step-combo-break')).toHaveLength(0)
    expect(screen.queryByText(/STEP COMBO/)).not.toBeInTheDocument()
  })

  it('only the first failing step of a run can break the combo', () => {
    renderRunning()

    setRun('done', answered(200, 500, 200, 200, 409))

    expect(calls('step-combo').map(([, , options]) => options?.n)).toEqual([1, 1, 2])
    expect(calls('step-combo-break')).toHaveLength(0)
  })

  it('a step with rules adds to the combo once its rules pass, and a rule failure after that one pass breaks nothing', () => {
    const assertions = { perThread: [{ type: 'status' as const, equals: 200 }] }
    const ruled = { ...five, steps: five.steps.slice(0, 2).map((s) => ({ ...s, assertions })) }
    const results = (pass: boolean) => ({ perThread: [[{ pass, label: 'status eq 200' }]], batch: [] })
    setRun('running', [step('s1', [pend(0)]), step('s2', [pend(0)])])
    renderWithProviders(<ScenarioRunView suite={ruled as unknown as typeof five} />)

    setRun('running', [step('s1', [ok(0)]), step('s2', [pend(0)])])
    expect(calls('step-combo')).toHaveLength(0)

    setRun('running', [step('s1', [ok(0)], results(true)), step('s2', [pend(0)])])
    expect(calls('step-combo').map(([, , options]) => options?.n)).toEqual([1])
    expect(cardText(calls('step-combo')[0][2])).toContain('s1')

    setRun('done', [step('s1', [ok(0)], results(true)), step('s2', [ok(0)], results(false))])
    expect(calls('step-combo')).toHaveLength(1)
    expect(calls('step-combo-break')).toHaveLength(0)
  })

  it('a step with rules is judged only once its results are in', () => {
    const ruled = { ...five, steps: [{ ...five.steps[0], assertions: { perThread: [{ type: 'status' as const, equals: 200 }] } }] }
    setRun('running', [step('s1', [pend(0)])])
    renderWithProviders(<ScenarioRunView suite={ruled as unknown as typeof five} />)

    setRun('running', [step('s1', [ok(0)])])
    expect(calls('step-combo')).toHaveLength(0)

    setRun('running', [step('s1', [ok(0)], { perThread: [[{ pass: false, label: 'status eq 200' }]], batch: [] })])
    expect(calls('step-combo')).toHaveLength(0)
  })

  it('a stopped run breaks nothing and leaves the streak as it was', () => {
    useUIStore.getState().setGreenStreak(five.id, 2)
    renderRunning()

    setRun('done', answered(200, 200, 0, 0, 0))

    expect(calls('step-combo').map(([, , options]) => options?.n)).toEqual([1, 2])
    expect(calls('step-combo-break', 'streak-up', 'streak-break')).toHaveLength(0)
    expect(useUIStore.getState().greenStreaks[five.id]).toBe(2)
    expect(screen.getByText('Green streak 2')).toBeInTheDocument()
  })

  it('two passing runs then a failing one give streak 1, 2, then break it', () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    renderRunning()

    runOnce(200, 200, 200, 200, 200)
    expect(screen.getByText('Green streak 1')).toBeInTheDocument()
    runOnce(200, 200, 200, 200, 200)
    expect(screen.getByText('Green streak 2')).toBeInTheDocument()
    runOnce(500, 500, 500, 500, 500)

    expect(calls('streak-up', 'streak-break').map(([, kind, options]) => [kind, options?.n])).toEqual([
      ['streak-up', 1],
      ['streak-up', 2],
      ['streak-break', undefined],
    ])
    // The old number fades out, then goes.
    expect(screen.getByText('Green streak 2')).toHaveClass('opacity-0')
    act(() => vi.advanceTimersByTime(700))
    expect(screen.queryByText(/Green streak/)).not.toBeInTheDocument()
  })

  it('the combo badge holds after a passing run, then fades away', () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    renderRunning()

    setRun('done', answered(200, 200, 200, 200, 200))
    act(() => vi.advanceTimersByTime(2000))
    expect(screen.getByText('STEP COMBO ×5')).not.toHaveClass('opacity-0')
    act(() => vi.advanceTimersByTime(600))
    expect(screen.getByText('STEP COMBO ×5')).toHaveClass('opacity-0')
    act(() => vi.advanceTimersByTime(400))
    expect(screen.queryByText(/STEP COMBO/)).not.toBeInTheDocument()
  })

  it.each([
    ['stepCombo', ['step-combo', 'step-combo-break'], /STEP COMBO/, /Green streak 1/],
    ['greenStreak', ['streak-up', 'streak-break'], /Green streak/, /STEP COMBO ×5/],
  ] as const)('with %s off in Tune its badge never renders and its effects are never asked for', (key, kinds, gone, kept) => {
    useUIStore.getState().setAnimeTune({ effects: {}, sounds: {}, stepCombo: true, greenStreak: true, [key]: false })
    renderRunning()

    setRun('done', answered(200, 200, 200, 200, 200))

    expect(calls(...kinds)).toHaveLength(0)
    expect(screen.queryByText(gone)).not.toBeInTheDocument()
    expect(screen.getByText(kept)).toBeInTheDocument()
  })

  it('below Bold neither badge shows nor is asked for', () => {
    useUIStore.getState().setAnimeLevel('subtle')
    renderRunning()

    setRun('done', answered(200, 200, 200, 200, 200))

    expect(calls('step-combo', 'streak-up')).toHaveLength(0)
    expect(screen.queryByText(/STEP COMBO|Green streak/)).not.toBeInTheDocument()
    expect(calls('run-pass')).toHaveLength(1)
  })

  it('reopening a finished run counts nothing', () => {
    setRun('done', answered(200, 200, 200, 200, 200))

    renderWithProviders(<ScenarioRunView suite={five} />)

    expect(vi.mocked(playEffect)).not.toHaveBeenCalled()
    expect(useUIStore.getState().greenStreaks[five.id]).toBeUndefined()
    expect(screen.queryByText(/STEP COMBO/)).not.toBeInTheDocument()
  })

  it('Stop asks for run-stop on the step being stopped', () => {
    renderRunning()
    setRun('running', answered(200))
    vi.mocked(playEffect).mockClear()

    fireEvent.click(screen.getByRole('button', { name: 'Stop run' }))

    const [[target, kind]] = vi.mocked(playEffect).mock.calls
    expect(kind).toBe('run-stop')
    expect((target as Element).textContent).toContain('s2')
  })

  it('Run asks for run-start on the Run button', async () => {
    server.use(http.all('https://api.example.test/*', () => HttpResponse.json({})))
    const quick = { ...five, steps: [{ ...five.steps[0], url: 'https://api.example.test/ping', headers: {}, body: null, auth_type: 'none' as const }] }
    renderWithProviders(<ScenarioRunView suite={quick} />)
    // Read the label when the effect is asked for: the same button reads "Stop" while the run is going.
    let askedOn: string | null = null
    vi.mocked(playEffect).mockImplementationOnce((el) => {
      askedOn = (el as Element).textContent
      return Promise.resolve()
    })

    fireEvent.click(screen.getByRole('button', { name: 'Run' }))

    await waitFor(() => expect(calls('run-start')).toHaveLength(1))
    expect(askedOn).toContain('Run')
    await waitFor(() => expect(useScenarioRunStore.getState().runs[quick.id]?.status).toBe('done'))
  })
})