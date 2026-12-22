import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { screen, waitFor, fireEvent, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { mockUser, mockScenarioSuites } from '@/test/handlers'
import { ScenarioRunHistorySection } from './ScenarioRunHistorySection'
import type { ScenarioRun } from '@/types/scenario'

const API = 'http://localhost:8000/api'
const suiteId = mockScenarioSuites[0].id

function makeRun(overrides: Partial<ScenarioRun> = {}): ScenarioRun {
  return {
    id: 'run-1',
    scenario_suite_id: suiteId,
    created_by: mockUser.id,
    created_by_name: null,
    environment_name: null,
    passed: true,
    started_at: '2026-08-04T10:00:00.000000Z',
    finished_at: '2026-08-04T10:00:01.000000Z',
    steps: [
      {
        stepId: 'step-1',
        label: 'Redeem Coupon',
        blocking: true,
        threads: [
          { threadIndex: 0, status: 'success', responseStatus: 201, durationMs: 42, responseBody: null, firedAtMs: 100 },
        ],
        assertionResults: { perThread: [[{ pass: true, label: 'status eq 201' }]], batch: [] },
      },
    ],
    thread_variables: {},
    created_at: '2026-08-04T10:00:01.000000Z',
    ...overrides,
  }
}

describe('ScenarioRunHistorySection', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('renders the History section header', async () => {
    server.use(http.get(`${API}/scenario-suites/:suiteId/runs`, () => HttpResponse.json({ data: [] })))
    renderWithProviders(<ScenarioRunHistorySection suiteId={suiteId} />)
    expect(screen.getByText('History')).toBeInTheDocument()
  })

  it('shows loading skeletons while fetching', () => {
    server.use(
      http.get(`${API}/scenario-suites/:suiteId/runs`, async () => {
        await new Promise(() => { /* never resolves */ })
      }),
    )
    renderWithProviders(<ScenarioRunHistorySection suiteId={suiteId} />)
    expect(screen.queryByText(/no past runs/i)).not.toBeInTheDocument()
  })

  it('shows empty state when there are no past runs', async () => {
    server.use(http.get(`${API}/scenario-suites/:suiteId/runs`, () => HttpResponse.json({ data: [] })))
    renderWithProviders(<ScenarioRunHistorySection suiteId={suiteId} />)
    await waitFor(() => expect(screen.getByText(/no past runs recorded yet/i)).toBeInTheDocument())
  })

  it('error state shown when fetch fails', async () => {
    server.use(
      http.get(`${API}/scenario-suites/:suiteId/runs`, () =>
        HttpResponse.json({ message: 'Server Error' }, { status: 500 }),
      ),
    )
    renderWithProviders(<ScenarioRunHistorySection suiteId={suiteId} />)
    await waitFor(() => expect(screen.getByText(/failed to load run history/i)).toBeInTheDocument())
  })

  it('renders a collapsed row per run with a passed badge', async () => {
    server.use(
      http.get(`${API}/scenario-suites/:suiteId/runs`, () => HttpResponse.json({ data: [makeRun()] })),
    )
    renderWithProviders(<ScenarioRunHistorySection suiteId={suiteId} />)
    await waitFor(() => expect(screen.getByText('passed')).toBeInTheDocument())
    expect(screen.queryByText('Redeem Coupon', { exact: false })).not.toBeInTheDocument()
  })

  it('shows each run\'s environment and runner (ADR 037 §6.2)', async () => {
    server.use(
      http.get(`${API}/scenario-suites/:suiteId/runs`, () =>
        HttpResponse.json({
          data: [
            makeRun({ environment_name: 'staging', created_by_name: 'Alice' }),
            makeRun({ id: 'run-2', environment_name: null, created_by_name: 'Bob' }),
          ],
        }),
      ),
    )
    renderWithProviders(<ScenarioRunHistorySection suiteId={suiteId} />)
    await waitFor(() => expect(screen.getByText('staging')).toBeInTheDocument())
    expect(screen.getByText('Alice')).toBeInTheDocument()
    expect(screen.getByText('Bob')).toBeInTheDocument()
    expect(screen.getByText('No environment recorded')).toBeInTheDocument()
  })

  it("copies a thread's bug report with the Workflow and environment names (UX-workflow-step-bug-report)", async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/scenario-suites/:suiteId/runs`, () =>
        HttpResponse.json({ data: [makeRun({ environment_name: 'staging' })] }),
      ),
    )
    renderWithProviders(<ScenarioRunHistorySection suiteId={suiteId} suiteName="Coupon Race" />)

    await screen.findByText('passed')
    await user.click(screen.getByRole('button', { expanded: false }))
    // A passed step in History starts collapsed.
    await user.click(screen.getByRole('button', { name: 'Expand step 1' }))
    await user.click(await screen.findByRole('button', { name: /^Thread 1: 201/ }))
    await user.click(screen.getByRole('button', { name: 'Copy bug report' }))

    const report = await navigator.clipboard.readText()
    expect(report).toContain('**Workflow:** Coupon Race')
    expect(report).toContain('**Environment:** staging')
  })

  it('shows an assertions-failed badge for a run with a failing assertion', async () => {
    const run = makeRun({
      steps: [
        {
          stepId: 'step-1',
          label: 'Redeem Coupon',
          blocking: true,
          threads: [
            { threadIndex: 0, status: 'success', responseStatus: 409, durationMs: 42, responseBody: null, firedAtMs: 100 },
          ],
          assertionResults: { perThread: [[{ pass: false, label: 'status eq 201' }]], batch: [] },
        },
      ],
    })
    server.use(http.get(`${API}/scenario-suites/:suiteId/runs`, () => HttpResponse.json({ data: [run] })))
    renderWithProviders(<ScenarioRunHistorySection suiteId={suiteId} />)
    await waitFor(() => expect(screen.getByText('assertions failed')).toBeInTheDocument())
  })

  it('shows a neutral "no assertions" label when the run had nothing to assert', async () => {
    const run = makeRun({
      steps: [
        {
          stepId: 'step-1',
          label: 'Redeem Coupon',
          blocking: true,
          threads: [
            { threadIndex: 0, status: 'success', responseStatus: 201, durationMs: 42, responseBody: null, firedAtMs: 100 },
          ],
        },
      ],
    })
    server.use(http.get(`${API}/scenario-suites/:suiteId/runs`, () => HttpResponse.json({ data: [run] })))
    renderWithProviders(<ScenarioRunHistorySection suiteId={suiteId} />)
    await waitFor(() => expect(screen.getByText('no assertions')).toBeInTheDocument())
  })

  it('shows a run-error badge when a thread never reached a real response (responseStatus 0)', async () => {
    const run = makeRun({
      steps: [
        {
          stepId: 'step-1',
          label: 'Redeem Coupon',
          blocking: true,
          threads: [
            { threadIndex: 0, status: 'error', responseStatus: 0, durationMs: null, responseBody: null, firedAtMs: 100 },
          ],
        },
      ],
    })
    server.use(http.get(`${API}/scenario-suites/:suiteId/runs`, () => HttpResponse.json({ data: [run] })))
    renderWithProviders(<ScenarioRunHistorySection suiteId={suiteId} />)
    await waitFor(() => expect(screen.getByText('run error')).toBeInTheDocument())
  })

  it('excludes a non-blocking step\'s failure from the run-level badge', async () => {
    const run = makeRun({
      steps: [
        {
          stepId: 'step-setup',
          label: 'Register',
          blocking: false,
          threads: [
            { threadIndex: 0, status: 'error', responseStatus: 422, durationMs: 10, responseBody: null, firedAtMs: 0 },
          ],
          assertionResults: { perThread: [[{ pass: false, label: 'status eq 201' }]], batch: [] },
        },
        {
          stepId: 'step-1',
          label: 'Redeem Coupon',
          blocking: true,
          threads: [
            { threadIndex: 0, status: 'success', responseStatus: 201, durationMs: 42, responseBody: null, firedAtMs: 100 },
          ],
          assertionResults: { perThread: [[{ pass: true, label: 'status eq 201' }]], batch: [] },
        },
      ],
    })
    server.use(http.get(`${API}/scenario-suites/:suiteId/runs`, () => HttpResponse.json({ data: [run] })))
    renderWithProviders(<ScenarioRunHistorySection suiteId={suiteId} />)
    await waitFor(() => expect(screen.getByText('passed')).toBeInTheDocument())
  })

  it('expands a row on click to reveal its step run details', async () => {
    server.use(
      http.get(`${API}/scenario-suites/:suiteId/runs`, () => HttpResponse.json({ data: [makeRun()] })),
    )
    renderWithProviders(<ScenarioRunHistorySection suiteId={suiteId} />)
    await waitFor(() => expect(screen.getByText('passed')).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { expanded: false }))
    expect(screen.getByText(/1\. Redeem Coupon/)).toBeInTheDocument()
  })

  it('starts the store-linked run expanded, and leaves another row collapsed', async () => {
    useUIStore.getState().setScenarioLinkedRun(suiteId, 'run-1')
    server.use(
      http.get(`${API}/scenario-suites/:suiteId/runs`, () => HttpResponse.json({ data: [makeRun(), makeRun({ id: 'run-2' })] })),
    )
    renderWithProviders(<ScenarioRunHistorySection suiteId={suiteId} />)

    // the linked run's row starts expanded: its step details are visible
    await waitFor(() => expect(screen.getByText(/1\. Redeem Coupon/)).toBeInTheDocument())
    // the other row stays collapsed: its step details are not rendered
    expect(screen.queryAllByText(/1\. Redeem Coupon/)).toHaveLength(1)
    expect(useUIStore.getState().scenarioLinkedRunId[suiteId]).toBe('run-1')
  })

  it('opening a collapsed row makes it the linked run; collapsing clears the link', async () => {
    const runB = makeRun({ id: 'run-2', created_at: '2026-08-05T11:00:00.000000Z' })
    server.use(
      http.get(`${API}/scenario-suites/:suiteId/runs`, () => HttpResponse.json({ data: [makeRun(), runB] })),
    )
    renderWithProviders(<ScenarioRunHistorySection suiteId={suiteId} />)
    await waitFor(() => expect(screen.getByText(new Date(runB.created_at).toLocaleString())).toBeInTheDocument())

    expect(useUIStore.getState().scenarioLinkedRunId[suiteId]).toBeUndefined()

    // open the second row → it becomes the linked run
    fireEvent.click(screen.getAllByRole('button', { expanded: false })[1])
    expect(useUIStore.getState().scenarioLinkedRunId[suiteId]).toBe('run-2')

    // collapse it again → the link is cleared
    fireEvent.click(screen.getAllByRole('button', { expanded: true })[0])
    expect(useUIStore.getState().scenarioLinkedRunId[suiteId]).toBeUndefined()
  })

  it('re-runs only failed steps that still run, and says when every failed step is now skipped', async () => {
    const failed = (stepId: string, label: string) => ({
      stepId,
      label,
      blocking: true,
      threads: [{ threadIndex: 0, status: 'error' as const, responseStatus: 500, durationMs: 5, responseBody: null, firedAtMs: 1 }],
      assertionResults: { perThread: [[{ pass: false, label: 'status eq 200' }]], batch: [] },
    })
    server.use(
      http.get(`${API}/scenario-suites/:suiteId/runs`, () =>
        HttpResponse.json({ data: [makeRun({ passed: false, steps: [failed('step-1', 'Seed'), failed('step-2', 'Pay')] })] }),
      ),
    )
    const reRuns: string[][] = []
    const { unmount } = renderWithProviders(
      <ScenarioRunHistorySection suiteId={suiteId} skippedStepIds={new Set(['step-1'])} onReRunFailedSteps={(ids) => reRuns.push(ids)} />,
    )
    await waitFor(() => expect(screen.getByRole('button', { expanded: false })).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { expanded: false }))
    const button = screen.getByRole('button', { name: /Re-run failed step$/ })
    expect(button).toHaveAttribute('title', 'Re-run 1 failed step as a new run')
    expect(screen.getByText('1 skipped failed step is left out.')).toBeInTheDocument()
    fireEvent.click(button)
    expect(reRuns).toEqual([['step-2']])
    unmount()

    // nothing clears the link when a Workflow tab closes — closeTab doesn't touch
    // scenarioLinkedRunId — so reopening the same Workflow re-expands its linked run
    // and puts &run= back in the address bar. Clear it here to model a session that
    // never opened this run, so the second render starts collapsed.
    useUIStore.getState().setScenarioLinkedRun(suiteId, null)
    renderWithProviders(<ScenarioRunHistorySection suiteId={suiteId} skippedStepIds={new Set(['step-1', 'step-2'])} />)
    await waitFor(() => expect(screen.getByRole('button', { expanded: false })).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { expanded: false }))
    expect(screen.getByRole('button', { name: /Re-run failed steps/ })).toBeDisabled()
    expect(screen.getByText('Every failed step is now skipped in runs. Turn one back on in Edit to re-run it.')).toBeInTheDocument()
  })

  describe('export (UX-workflow-postman-runner-parity)', () => {
    let saved: Array<{ name: string; text: Promise<string> }> = []
    beforeEach(() => {
      saved = []
      let pending: Blob | null = null
      vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
        pending = blob as Blob
        return 'blob:run'
      })
      vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
        if (pending) saved.push({ name: this.download, text: pending.text() })
      })
    })
    afterEach(() => vi.restoreAllMocks())

    it('downloads an expanded run as masked JSON and as a JUnit report', async () => {
      server.use(
        http.get(`${API}/scenario-suites/:suiteId/runs`, () =>
          HttpResponse.json({ data: [makeRun({ thread_variables: { authToken: 'secret-token-value-1' } })] }),
        ),
      )
      renderWithProviders(<ScenarioRunHistorySection suiteId={suiteId} suiteName="Coupon Race" />)
      await waitFor(() => expect(screen.getByText('passed')).toBeInTheDocument())
      fireEvent.click(screen.getByRole('button', { expanded: false }))

      fireEvent.click(screen.getByRole('button', { name: 'Export JSON' }))
      fireEvent.click(screen.getByRole('button', { name: 'Export JUnit' }))

      expect(saved.map((file) => file.name)).toEqual([
        'coupon-race-run-2026-08-04T10-00-00.json',
        'coupon-race-run-2026-08-04T10-00-00.xml',
      ])
      const json = await saved[0].text
      expect(json).not.toContain('secret-token-value-1')
      expect(JSON.parse(json).thread_variables).toEqual({ authToken: '[redacted]' })
      expect(await saved[1].text).toContain('<testcase name="1. Redeem Coupon" classname="Coupon Race"')
    })
  })

  it('shows the shared thread variable pool for an expanded run that has one', async () => {
    server.use(
      http.get(`${API}/scenario-suites/:suiteId/runs`, () =>
        HttpResponse.json({ data: [makeRun({ thread_variables: { couponToken: 'abc123' } })] }),
      ),
    )
    renderWithProviders(<ScenarioRunHistorySection suiteId={suiteId} />)
    await waitFor(() => expect(screen.getByText('passed')).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { expanded: false }))
    // An older run's credential-like value is masked on screen, with a reveal.
    expect(screen.getByText('couponToken=••••••••')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Show couponToken' }))
    expect(screen.getByText('couponToken=abc123')).toBeInTheDocument()
  })

  it('shows a value History stored redacted as [redacted], with nothing to reveal', async () => {
    server.use(
      http.get(`${API}/scenario-suites/:suiteId/runs`, () =>
        HttpResponse.json({ data: [makeRun({ thread_variables: { authToken: '[redacted]', cartId: 'cart-1' } })] }),
      ),
    )
    renderWithProviders(<ScenarioRunHistorySection suiteId={suiteId} />)
    await waitFor(() => expect(screen.getByText('passed')).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { expanded: false }))
    expect(screen.getByText('authToken=[redacted]')).toBeInTheDocument()
    expect(screen.getByText('cartId=cart-1')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Show / })).not.toBeInTheDocument()
  })

  // ── Re-run Failed Steps Only (2026-08-21 UX audit) ─────────────────────────

  function makeFailedRun(): ScenarioRun {
    return makeRun({
      passed: false,
      steps: [
        {
          stepId: 'step-1',
          label: 'Redeem Coupon',
          blocking: true,
          threads: [
            { threadIndex: 0, status: 'success', responseStatus: 409, durationMs: 42, responseBody: null, firedAtMs: 100 },
          ],
          assertionResults: { perThread: [[{ pass: false, label: 'status eq 201' }]], batch: [] },
        },
      ],
    })
  }

  it('shows an enabled "Re-run failed step" button for a failed run when re-run is available', async () => {
    server.use(http.get(`${API}/scenario-suites/:suiteId/runs`, () => HttpResponse.json({ data: [makeFailedRun()] })))
    renderWithProviders(<ScenarioRunHistorySection suiteId={suiteId} canReRunFailedSteps />)
    await waitFor(() => expect(screen.getByText('assertions failed')).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { expanded: false }))
    const rerunButton = screen.getByRole('button', { name: /re-run failed step/i })
    expect(rerunButton).toBeEnabled()
  })

  it('calls onReRunFailedSteps with the failed step ids on click', async () => {
    server.use(http.get(`${API}/scenario-suites/:suiteId/runs`, () => HttpResponse.json({ data: [makeFailedRun()] })))
    let received: string[] | undefined
    renderWithProviders(
      <ScenarioRunHistorySection
        suiteId={suiteId}
        canReRunFailedSteps
        onReRunFailedSteps={(stepIds) => {
          received = stepIds
        }}
      />,
    )
    await waitFor(() => expect(screen.getByText('assertions failed')).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { expanded: false }))
    fireEvent.click(screen.getByRole('button', { name: /re-run failed step/i }))
    expect(received).toEqual(['step-1'])
  })

  it('disables the re-run button with a reason when the suite has extract rules', async () => {
    server.use(http.get(`${API}/scenario-suites/:suiteId/runs`, () => HttpResponse.json({ data: [makeFailedRun()] })))
    renderWithProviders(<ScenarioRunHistorySection suiteId={suiteId} canReRunFailedSteps={false} />)
    await waitFor(() => expect(screen.getByText('assertions failed')).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { expanded: false }))
    const rerunButton = screen.getByRole('button', { name: /re-run failed step/i })
    expect(rerunButton).toBeDisabled()
    expect(rerunButton).toHaveAttribute('title', expect.stringContaining('extracts variables'))
  })

  it('does not show a re-run button for a run with no failed steps', async () => {
    server.use(http.get(`${API}/scenario-suites/:suiteId/runs`, () => HttpResponse.json({ data: [makeRun()] })))
    renderWithProviders(<ScenarioRunHistorySection suiteId={suiteId} canReRunFailedSteps />)
    await waitFor(() => expect(screen.getByText('passed')).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { expanded: false }))
    expect(screen.queryByRole('button', { name: /re-run failed step/i })).not.toBeInTheDocument()
  })

  it('shows a "Run from step N onward" button for a passed step when planFromStep is passed', async () => {
    server.use(http.get(`${API}/scenario-suites/:suiteId/runs`, () => HttpResponse.json({ data: [makeRun()] })))
    const received: string[][] = []
    renderWithProviders(
      <ScenarioRunHistorySection
        suiteId={suiteId}
        planFromStep={(id) => (id === 'step-1' ? ['step-0', 'step-1'] : [])}
        onReRunFailedSteps={(ids) => received.push(ids)}
      />,
    )
    await waitFor(() => expect(screen.getByText('passed')).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { expanded: false }))
    const btn = screen.getByRole('button', { name: 'Run from step 1 onward' })
    expect(btn).toBeInTheDocument()
    // old failed-step button is absent
    expect(screen.queryByRole('button', { name: /re-run failed step/i })).not.toBeInTheDocument()
    fireEvent.click(btn)
    expect(received).toEqual([['step-0', 'step-1']])
  })

  it('renders no "Run from step N onward" button when planFromStep returns [] or is omitted', async () => {
    server.use(http.get(`${API}/scenario-suites/:suiteId/runs`, () => HttpResponse.json({ data: [makeRun()] })))
    const { unmount } = renderWithProviders(
      <ScenarioRunHistorySection
        suiteId={suiteId}
        planFromStep={() => []}
      />,
    )
    await waitFor(() => expect(screen.getByText('passed')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { expanded: false }))
    expect(screen.queryByRole('button', { name: /Run from step .* onward/ })).not.toBeInTheDocument()
    unmount()

    useUIStore.getState().setScenarioLinkedRun(suiteId, null)
    server.use(http.get(`${API}/scenario-suites/:suiteId/runs`, () => HttpResponse.json({ data: [makeRun()] })))
    renderWithProviders(<ScenarioRunHistorySection suiteId={suiteId} />)
    await waitFor(() => expect(screen.getByText('passed')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { expanded: false }))
    expect(screen.queryByRole('button', { name: /Run from step .* onward/ })).not.toBeInTheDocument()
  })

  it('shows the "Runs from step N onward" tooltip when nothing earlier is replayed', async () => {
    server.use(http.get(`${API}/scenario-suites/:suiteId/runs`, () => HttpResponse.json({ data: [makeRun()] })))
    renderWithProviders(
      <ScenarioRunHistorySection
        suiteId={suiteId}
        planFromStep={(id) => (id === 'step-1' ? ['step-1'] : [])}
      />,
    )
    await waitFor(() => expect(screen.getByText('passed')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { expanded: false }))
    const btn = screen.getByRole('button', { name: 'Run from step 1 onward' })
    expect(btn).toHaveAttribute('title', expect.stringMatching(/^Runs from step 1 onward/))
  })

  it('disables the "Run from step N onward" button while running and shows the replay title', async () => {
    server.use(http.get(`${API}/scenario-suites/:suiteId/runs`, () => HttpResponse.json({ data: [makeRun()] })))
    renderWithProviders(
      <ScenarioRunHistorySection
        suiteId={suiteId}
        isRunning
        planFromStep={(id) => (id === 'step-1' ? ['step-0', 'step-1'] : [])}
      />,
    )
    await waitFor(() => expect(screen.getByText('passed')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { expanded: false }))
    const btn = screen.getByRole('button', { name: 'Run from step 1 onward' })
    expect(btn).toBeDisabled()
    expect(btn).toHaveAttribute('title', expect.stringMatching(/^Replays 1 earlier step/))
  })

  it('keeps the failed-step "Re-run from step N" button working when planFromStep is also passed', async () => {
    const run = makeRun({
      passed: false,
      steps: [
        {
          stepId: 'step-1',
          label: 'Redeem Coupon',
          blocking: true,
          threads: [{ threadIndex: 0, status: 'success', responseStatus: 409, durationMs: 42, responseBody: null, firedAtMs: 100 }],
          assertionResults: { perThread: [[{ pass: false, label: 'status eq 201' }]], batch: [] },
        },
      ],
    })
    server.use(http.get(`${API}/scenario-suites/:suiteId/runs`, () => HttpResponse.json({ data: [run] })))
    const received: string[][] = []
    renderWithProviders(
      <ScenarioRunHistorySection
        suiteId={suiteId}
        canReRunFailedSteps={false}
        planReRun={(ids) => ['step-0', ...ids]}
        planFromStep={(id) => (id === 'step-1' ? ['step-0', 'step-1'] : [])}
        onReRunFailedSteps={(ids) => received.push(ids)}
      />,
    )
    await waitFor(() => expect(screen.getByText('assertions failed')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { expanded: false }))
    const btn = screen.getByRole('button', { name: 'Re-run from step 1' })
    fireEvent.click(btn)
    expect(received).toContainEqual(['step-0', 'step-1'])
  })

  it('offers an enabled "Re-run from step N" for an extracting suite and sends the planned ids', async () => {
    server.use(http.get(`${API}/scenario-suites/:suiteId/runs`, () => HttpResponse.json({ data: [makeFailedRun()] })))
    const received: string[][] = []
    renderWithProviders(
      <ScenarioRunHistorySection
        suiteId={suiteId}
        canReRunFailedSteps={false}
        planReRun={(ids) => ['step-0', ...ids]}
        onReRunFailedSteps={(stepIds) => received.push(stepIds)}
      />,
    )
    await waitFor(() => expect(screen.getByText('assertions failed')).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { expanded: false }))
    const rerunButton = screen.getByRole('button', { name: 'Re-run from step 1' })
    expect(rerunButton).toBeEnabled()
    expect(rerunButton).toHaveAttribute('title', expect.stringContaining('Replays 1 earlier step'))
    fireEvent.click(rerunButton)
    expect(received).toEqual([['step-0', 'step-1']])
  })

  it('numbers the step by its position in the run', async () => {
    const failed = (stepId: string, label: string) => ({
      stepId,
      label,
      blocking: true,
      threads: [{ threadIndex: 0, status: 'error' as const, responseStatus: 500, durationMs: 5, responseBody: null, firedAtMs: 1 }],
      assertionResults: { perThread: [[{ pass: false, label: 'status eq 200' }]], batch: [] },
    })
    const passed = (stepId: string, label: string) => ({
      stepId,
      label,
      blocking: true,
      threads: [{ threadIndex: 0, status: 'success' as const, responseStatus: 200, durationMs: 5, responseBody: null, firedAtMs: 1 }],
      assertionResults: { perThread: [[{ pass: true, label: 'status eq 200' }]], batch: [] },
    })
    server.use(
      http.get(`${API}/scenario-suites/:suiteId/runs`, () =>
        HttpResponse.json({ data: [makeRun({ passed: false, steps: [passed('step-1', 'First'), failed('step-2', 'Pay')] })] }),
      ),
    )
    renderWithProviders(
      <ScenarioRunHistorySection
        suiteId={suiteId}
        canReRunFailedSteps={false}
        planReRun={(ids) => ids}
      />,
    )
    await waitFor(() => expect(screen.getByText('assertions failed')).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { expanded: false }))
    expect(screen.getByRole('button', { name: 'Re-run from step 2' })).toBeEnabled()
  })

  it('shows an "N/M steps passed" fraction counting only steps that configured assertions', async () => {
    const run = makeRun({
      passed: false,
      steps: [
        {
          stepId: 'step-setup',
          label: 'Register',
          blocking: true,
          threads: [
            { threadIndex: 0, status: 'success', responseStatus: 201, durationMs: 10, responseBody: null, firedAtMs: 0 },
          ],
          // no assertionResults — this step configured no assertions, so it's excluded from the fraction
        },
        {
          stepId: 'step-race',
          label: 'Redeem Coupon',
          blocking: true,
          threads: [
            { threadIndex: 0, status: 'success', responseStatus: 201, durationMs: 42, responseBody: null, firedAtMs: 100 },
            { threadIndex: 1, status: 'error', responseStatus: 409, durationMs: 30, responseBody: null, firedAtMs: 100 },
          ],
          assertionResults: {
            perThread: [[{ pass: true, label: 'status eq 201' }], [{ pass: true, label: 'status eq 409' }]],
            batch: [{ pass: false, label: '409 count' }],
          },
        },
      ],
    })
    server.use(http.get(`${API}/scenario-suites/:suiteId/runs`, () => HttpResponse.json({ data: [run] })))
    renderWithProviders(<ScenarioRunHistorySection suiteId={suiteId} />)

    await waitFor(() => expect(screen.getByText('0/1 steps passed')).toBeInTheDocument())
  })

  it('shows one result mark per step in a collapsed row', async () => {
    const run = makeRun({
      steps: [
        {
          stepId: 'step-pass',
          label: 'Pass',
          blocking: true,
          threads: [{ threadIndex: 0, status: 'success', responseStatus: 200, durationMs: 5, responseBody: null, firedAtMs: 1 }],
          assertionResults: { perThread: [[{ pass: true, label: 'status eq 200' }]], batch: [] },
        },
        {
          stepId: 'step-fail',
          label: 'Fail',
          blocking: true,
          threads: [{ threadIndex: 0, status: 'success', responseStatus: 200, durationMs: 5, responseBody: null, firedAtMs: 1 }],
          assertionResults: { perThread: [[]], batch: [{ pass: false, label: 'count eq 1' }] },
        },
        {
          stepId: 'step-error',
          label: 'Error',
          blocking: true,
          threads: [{ threadIndex: 0, status: 'error', responseStatus: 0, durationMs: null, responseBody: null, firedAtMs: 1 }],
        },
      ],
    })
    server.use(http.get(`${API}/scenario-suites/:suiteId/runs`, () => HttpResponse.json({ data: [run] })))
    renderWithProviders(<ScenarioRunHistorySection suiteId={suiteId} />)

    await waitFor(() => expect(screen.getByRole('img', { name: 'Steps: passed, failed, error' })).toBeInTheDocument())
    // Collapsed — none of the step details are rendered.
    expect(screen.queryByText(/1\. Pass/)).not.toBeInTheDocument()
  })

  it('lists every verdict word once per step, including repeats', async () => {
    const run = makeRun({
      steps: [
        {
          stepId: 'step-pass-1',
          label: 'First',
          blocking: true,
          threads: [{ threadIndex: 0, status: 'success', responseStatus: 200, durationMs: 5, responseBody: null, firedAtMs: 1 }],
          assertionResults: { perThread: [[{ pass: true, label: 'ok' }]], batch: [] },
        },
        {
          stepId: 'step-fail',
          label: 'Fail',
          blocking: true,
          threads: [{ threadIndex: 0, status: 'success', responseStatus: 200, durationMs: 5, responseBody: null, firedAtMs: 1 }],
          assertionResults: { perThread: [[]], batch: [{ pass: false, label: 'count eq 1' }] },
        },
        {
          stepId: 'step-pass-2',
          label: 'Third',
          blocking: true,
          threads: [{ threadIndex: 0, status: 'success', responseStatus: 200, durationMs: 5, responseBody: null, firedAtMs: 1 }],
          assertionResults: { perThread: [[{ pass: true, label: 'ok' }]], batch: [] },
        },
      ],
    })
    server.use(http.get(`${API}/scenario-suites/:suiteId/runs`, () => HttpResponse.json({ data: [run] })))
    renderWithProviders(<ScenarioRunHistorySection suiteId={suiteId} />)

    await waitFor(() => expect(screen.getByRole('img', { name: 'Steps: passed, failed, passed' })).toBeInTheDocument())
  })

  it("explains in the fraction's tooltip which steps are not counted", async () => {
    const run = makeRun({
      steps: [
        {
          stepId: 'step-pass',
          label: 'Pass',
          blocking: true,
          threads: [{ threadIndex: 0, status: 'success', responseStatus: 200, durationMs: 5, responseBody: null, firedAtMs: 1 }],
          assertionResults: { perThread: [[{ pass: true, label: 'ok' }]], batch: [] },
        },
        {
          stepId: 'step-continue',
          label: 'Continue',
          blocking: false,
          threads: [{ threadIndex: 0, status: 'error', responseStatus: 500, durationMs: 5, responseBody: null, firedAtMs: 1 }],
          assertionResults: { perThread: [[{ pass: false, label: 'ok' }]], batch: [] },
        },
        {
          stepId: 'step-no-checks',
          label: 'No checks',
          blocking: true,
          threads: [{ threadIndex: 0, status: 'success', responseStatus: 200, durationMs: 5, responseBody: null, firedAtMs: 1 }],
        },
      ],
    })
    server.use(http.get(`${API}/scenario-suites/:suiteId/runs`, () => HttpResponse.json({ data: [run] })))
    renderWithProviders(<ScenarioRunHistorySection suiteId={suiteId} />)

    await waitFor(() => expect(screen.getByText('1/1 steps passed')).toBeInTheDocument())
    // Scope to this run's row so the assertion can't match another run's identical fraction text.
    const marks = screen.getByRole('img', { name: /Steps:/ })
    const rowHeader = marks.closest('button')
    expect(rowHeader).not.toBeNull()
    const fraction = within(rowHeader!).getByText('1/1 steps passed')
    expect(fraction).toHaveAttribute('title', '1 of 1 checked steps passed · 1 not counted (continue on failure), 1 not counted (no checks)')
  })

  it('with only one past run, shows a disabled checkbox and says why Compare is unavailable', async () => {
    server.use(http.get(`${API}/scenario-suites/:suiteId/runs`, () => HttpResponse.json({ data: [makeRun()] })))
    renderWithProviders(<ScenarioRunHistorySection suiteId={suiteId} />)
    await waitFor(() => expect(screen.getByText('passed')).toBeInTheDocument())
    expect(screen.getByRole('checkbox')).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByText(/compare needs 2 runs/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /compare selected/i })).toBeDisabled()
  })

  it('keeps Compare visible but disabled until exactly two runs are selected, with a hint at each step, then opens a comparison dialog', async () => {
    const runA = makeRun({ id: 'run-1', created_at: '2026-08-04T10:00:01.000000Z' })
    const runB = makeRun({ id: 'run-2', created_at: '2026-08-05T11:00:01.000000Z' })
    server.use(http.get(`${API}/scenario-suites/:suiteId/runs`, () => HttpResponse.json({ data: [runA, runB] })))
    renderWithProviders(<ScenarioRunHistorySection suiteId={suiteId} />)

    const checkboxes = await waitFor(() => screen.getAllByRole('checkbox'))
    expect(checkboxes).toHaveLength(2)
    const compareButton = screen.getByRole('button', { name: /compare selected/i })
    expect(compareButton).toBeDisabled()
    expect(compareButton).toHaveAccessibleDescription('Select 2 runs to compare')

    fireEvent.click(checkboxes[0])
    expect(compareButton).toBeDisabled()
    expect(compareButton).toHaveAccessibleDescription('Select 1 more run to compare')

    fireEvent.click(checkboxes[1])
    expect(compareButton).toBeEnabled()
    expect(screen.getByText(/2 selected — unselect one/i)).toBeInTheDocument()

    fireEvent.click(compareButton)
    expect(screen.getByText('Compare runs')).toBeInTheDocument()
    // Each timestamp now appears twice — once in its collapsed history row, once as a
    // comparison-dialog column header — so assert presence via count rather than getByText.
    expect(screen.getAllByText(new Date(runA.created_at).toLocaleString())).toHaveLength(2)
    expect(screen.getAllByText(new Date(runB.created_at).toLocaleString())).toHaveLength(2)
  })

  it('does not wrap the selection checkbox in a label, so it never shares a click target with the row toggle', async () => {
    const runs = [makeRun({ id: 'run-1' }), makeRun({ id: 'run-2' })]
    server.use(http.get(`${API}/scenario-suites/:suiteId/runs`, () => HttpResponse.json({ data: runs })))
    renderWithProviders(<ScenarioRunHistorySection suiteId={suiteId} />)

    const checkboxes = await waitFor(() => screen.getAllByRole('checkbox'))
    expect(checkboxes[0].closest('label')).toBeNull()
    fireEvent.click(checkboxes[0])
    expect(checkboxes[0]).toHaveAttribute('aria-checked', 'true')
    expect(screen.queryAllByRole('button', { expanded: true })).toHaveLength(0)
  })

  it('opens the comparison dialog already maximized to fill the viewport', async () => {
    const runA = makeRun({ id: 'run-1', created_at: '2026-08-04T10:00:01.000000Z' })
    const runB = makeRun({ id: 'run-2', created_at: '2026-08-05T11:00:01.000000Z' })
    server.use(http.get(`${API}/scenario-suites/:suiteId/runs`, () => HttpResponse.json({ data: [runA, runB] })))
    renderWithProviders(<ScenarioRunHistorySection suiteId={suiteId} />)

    const checkboxes = await waitFor(() => screen.getAllByRole('checkbox'))
    fireEvent.click(checkboxes[0])
    fireEvent.click(checkboxes[1])
    fireEvent.click(screen.getByRole('button', { name: /compare selected/i }))

    expect(screen.getByRole('dialog').className).toMatch(/\btop-4\b/)
    expect(screen.getByRole('button', { name: /^restore$/i })).toBeInTheDocument()
  })

  it('does not show a flaky-assertions banner with only one past run', async () => {
    server.use(http.get(`${API}/scenario-suites/:suiteId/runs`, () => HttpResponse.json({ data: [makeRun()] })))
    renderWithProviders(<ScenarioRunHistorySection suiteId={suiteId} />)
    await waitFor(() => expect(screen.getByText('passed')).toBeInTheDocument())
    expect(screen.queryByText(/flaky assertion/i)).not.toBeInTheDocument()
  })

  it('does not show a flaky-assertions banner when a rule passes consistently across runs', async () => {
    const runA = makeRun({ id: 'run-1', created_at: '2026-08-04T10:00:00.000000Z' })
    const runB = makeRun({ id: 'run-2', created_at: '2026-08-05T10:00:00.000000Z' })
    server.use(http.get(`${API}/scenario-suites/:suiteId/runs`, () => HttpResponse.json({ data: [runA, runB] })))
    renderWithProviders(<ScenarioRunHistorySection suiteId={suiteId} />)
    await waitFor(() => expect(screen.getAllByText('passed')).toHaveLength(2))
    expect(screen.queryByText(/flaky assertion/i)).not.toBeInTheDocument()
  })

  it('shows a flaky-assertions banner naming the step and rule when a rule\'s outcome flips across runs', async () => {
    const runA = makeRun({ id: 'run-1', created_at: '2026-08-04T10:00:00.000000Z' })
    const runB = makeRun({
      id: 'run-2',
      created_at: '2026-08-05T10:00:00.000000Z',
      passed: false,
      steps: [
        {
          stepId: 'step-1',
          label: 'Redeem Coupon',
          blocking: true,
          threads: [
            { threadIndex: 0, status: 'error', responseStatus: 409, durationMs: 42, responseBody: null, firedAtMs: 100 },
          ],
          assertionResults: { perThread: [[{ pass: false, label: 'status eq 201 — got 409' }]], batch: [] },
        },
      ],
    })
    const runC = makeRun({ id: 'run-3', created_at: '2026-08-06T10:00:00.000000Z' })

    // Two runs that differ are not yet called flaky (UX-workflow-flaky-banner).
    server.use(http.get(`${API}/scenario-suites/:suiteId/runs`, () => HttpResponse.json({ data: [runA, runB] })))
    const first = renderWithProviders(<ScenarioRunHistorySection suiteId={suiteId} />)
    await waitFor(() => expect(screen.getAllByText('passed').length).toBeGreaterThan(0))
    expect(screen.queryByText(/flaky assertion/i)).not.toBeInTheDocument()
    first.unmount()

    server.use(http.get(`${API}/scenario-suites/:suiteId/runs`, () => HttpResponse.json({ data: [runA, runB, runC] })))
    renderWithProviders(<ScenarioRunHistorySection suiteId={suiteId} />)

    await waitFor(() => expect(screen.getByText(/flaky assertion/i)).toBeInTheDocument())
    expect(screen.getByText(/status eq 201 — got 409/)).toBeInTheDocument()
    // The pass/fail dots carry their counts as text, not only in a hover title.
    expect(screen.getByRole('img', { name: /passed 2 of 3 runs, oldest first: pass, fail, pass/i })).toBeInTheDocument()
  })

  it('quotes the failing result, not the passing one, when the newest run passes', async () => {
    const stepRun = (pass: boolean, label: string) => ({
      stepId: 'step-1',
      label: 'Redeem Coupon',
      blocking: true,
      threads: [{ threadIndex: 0, status: 'success' as const, responseStatus: 200, durationMs: 42, responseBody: null, firedAtMs: 100 }],
      assertionResults: { perThread: [[{ pass, label }]], batch: [] },
    })
    const runA = makeRun({ id: 'run-1', created_at: '2026-08-04T10:00:00.000000Z', passed: false, steps: [stepRun(false, 'status eq 200 — got 409')] })
    const runB = makeRun({ id: 'run-2', created_at: '2026-08-05T10:00:00.000000Z', steps: [stepRun(true, 'status eq 200 — got 200')] })
    const runC = makeRun({ id: 'run-3', created_at: '2026-08-06T10:00:00.000000Z', steps: [stepRun(true, 'status eq 200 — got 200')] })
    server.use(http.get(`${API}/scenario-suites/:suiteId/runs`, () => HttpResponse.json({ data: [runA, runB, runC] })))
    renderWithProviders(<ScenarioRunHistorySection suiteId={suiteId} />)

    await waitFor(() => expect(screen.getByText(/flaky assertion/i)).toBeInTheDocument())
    expect(screen.getByText(/status eq 200 — got 409/)).toBeInTheDocument()
    expect(screen.queryByText(/got 200/)).not.toBeInTheDocument()
  })

  it('disables the third checkbox once two runs are already selected', async () => {
    const runs = [
      makeRun({ id: 'run-1' }),
      makeRun({ id: 'run-2' }),
      makeRun({ id: 'run-3' }),
    ]
    server.use(http.get(`${API}/scenario-suites/:suiteId/runs`, () => HttpResponse.json({ data: runs })))
    renderWithProviders(<ScenarioRunHistorySection suiteId={suiteId} />)

    const checkboxes = await waitFor(() => screen.getAllByRole('checkbox'))
    fireEvent.click(checkboxes[0])
    fireEvent.click(checkboxes[1])
    // Base UI's Checkbox renders a `role="checkbox"` span, not a native `<input>`, so it
    // signals disabled state via `aria-disabled` rather than the DOM `disabled` property
    // jest-dom's `toBeDisabled()` checks for.
    expect(checkboxes[2]).toHaveAttribute('aria-disabled', 'true')
    expect(checkboxes[2].parentElement).toHaveAttribute('title', expect.stringMatching(/unselect one first/i))
  })
})
