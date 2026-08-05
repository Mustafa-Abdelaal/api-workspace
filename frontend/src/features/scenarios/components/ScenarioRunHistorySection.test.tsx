import { beforeEach, describe, it, expect } from 'vitest'
import { screen, waitFor, fireEvent } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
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
    passed: true,
    started_at: '2026-08-04T10:00:00.000000Z',
    finished_at: '2026-08-04T10:00:01.000000Z',
    steps: [
      {
        stepId: 'step-1',
        label: 'Redeem Coupon',
        threads: [
          { threadIndex: 0, status: 'success', responseStatus: 201, durationMs: 42, responseBody: null, firedAtMs: 100 },
        ],
      },
    ],
    thread_variables: {},
    created_at: '2026-08-04T10:00:01.000000Z',
    ...overrides,
  }
}

describe('ScenarioRunHistorySection', () => {
  beforeEach(() => {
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

  it('shows a failed badge for a run with failing assertions', async () => {
    server.use(
      http.get(`${API}/scenario-suites/:suiteId/runs`, () =>
        HttpResponse.json({ data: [makeRun({ passed: false })] }),
      ),
    )
    renderWithProviders(<ScenarioRunHistorySection suiteId={suiteId} />)
    await waitFor(() => expect(screen.getByText('failed')).toBeInTheDocument())
  })

  it('shows a neutral "no assertions" label when the run had nothing to assert', async () => {
    server.use(
      http.get(`${API}/scenario-suites/:suiteId/runs`, () =>
        HttpResponse.json({ data: [makeRun({ passed: null })] }),
      ),
    )
    renderWithProviders(<ScenarioRunHistorySection suiteId={suiteId} />)
    await waitFor(() => expect(screen.getByText('no assertions')).toBeInTheDocument())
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

  it('shows the shared thread variable pool for an expanded run that has one', async () => {
    server.use(
      http.get(`${API}/scenario-suites/:suiteId/runs`, () =>
        HttpResponse.json({ data: [makeRun({ thread_variables: { couponToken: 'abc123' } })] }),
      ),
    )
    renderWithProviders(<ScenarioRunHistorySection suiteId={suiteId} />)
    await waitFor(() => expect(screen.getByText('passed')).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { expanded: false }))
    expect(screen.getByText('couponToken=abc123')).toBeInTheDocument()
  })

  it('shows an "N/M steps passed" fraction counting only steps that configured assertions', async () => {
    const run = makeRun({
      passed: false,
      steps: [
        {
          stepId: 'step-setup',
          label: 'Register',
          threads: [
            { threadIndex: 0, status: 'success', responseStatus: 201, durationMs: 10, responseBody: null, firedAtMs: 0 },
          ],
          // no assertionResults — this step configured no assertions, so it's excluded from the fraction
        },
        {
          stepId: 'step-race',
          label: 'Redeem Coupon',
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
})
