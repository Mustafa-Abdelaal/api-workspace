import { beforeEach, describe, it, expect, vi } from 'vitest'
import { screen, waitFor, fireEvent } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { resetScenarioRunStore } from '@/stores/scenarioRunStore'
import { mockUser, mockScenarioSuites } from '@/test/handlers'
import { ScenarioRunResultsPanel } from './ScenarioRunResultsPanel'

const API = 'http://localhost:8000/api'
const STEP_URL = 'https://api.example.com/coupons/redeem'
const SUITE_PROJECT_ID = mockScenarioSuites[0].project_id

describe('ScenarioRunResultsPanel', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetScenarioRunStore()
  })

  it('renders the suite name and step/thread/delay summary', () => {
    renderWithProviders(
      <ScenarioRunResultsPanel suite={mockScenarioSuites[0]} open onOpenChange={vi.fn()} />,
    )
    expect(screen.getByText('Coupon Race')).toBeInTheDocument()
    expect(screen.getByText('1 step · 5 threads · 0ms delay')).toBeInTheDocument()
  })

  it('does not show a per-step override line when no step overrides thread_count/delay_ms', () => {
    renderWithProviders(
      <ScenarioRunResultsPanel suite={mockScenarioSuites[0]} open onOpenChange={vi.fn()} />,
    )
    expect(screen.queryByText(/redeem coupon:/i)).not.toBeInTheDocument()
  })

  it('shows a per-step override line with the step\'s own thread/delay values, not the suite default', () => {
    const suite = {
      ...mockScenarioSuites[0],
      thread_count: 1,
      delay_ms: 100,
      steps: [{ ...mockScenarioSuites[0].steps[0], thread_count: 50, delay_ms: 0 }],
    }
    renderWithProviders(<ScenarioRunResultsPanel suite={suite} open onOpenChange={vi.fn()} />)
    expect(screen.getByText('1. Redeem Coupon: 50 threads · 0ms delay')).toBeInTheDocument()
  })

  it('prompts to run before the suite has been run in this session, without a false "no runs yet" claim the History section below could contradict', () => {
    renderWithProviders(
      <ScenarioRunResultsPanel suite={mockScenarioSuites[0]} open onOpenChange={vi.fn()} />,
    )
    expect(screen.getByText(/click run to fire this workflow's steps in order/i)).toBeInTheDocument()
    expect(screen.queryByText(/no runs yet/i)).not.toBeInTheDocument()
  })

  it('Run button is disabled for a suite with no steps', () => {
    renderWithProviders(
      <ScenarioRunResultsPanel
        suite={{ ...mockScenarioSuites[0], steps: [] }}
        open
        onOpenChange={vi.fn()}
      />,
    )
    expect(screen.getByRole('button', { name: /^run$/i })).toBeDisabled()
  })

  it('clicking Run fires one request per thread and reports success results', async () => {
    let callCount = 0
    server.use(
      http.post(STEP_URL, () => {
        callCount++
        return HttpResponse.json({ ok: true }, { status: 201 })
      }),
    )

    renderWithProviders(
      <ScenarioRunResultsPanel suite={mockScenarioSuites[0]} open onOpenChange={vi.fn()} />,
    )
    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))

    await waitFor(() => expect(callCount).toBe(5))
    await waitFor(() => expect(screen.getAllByText(/^201 ·/)).toHaveLength(5))
  })

  it('shows a fire-spread badge once every thread in a step has dispatched', async () => {
    server.use(http.post(STEP_URL, () => HttpResponse.json({ ok: true }, { status: 201 })))

    renderWithProviders(
      <ScenarioRunResultsPanel suite={mockScenarioSuites[0]} open onOpenChange={vi.fn()} />,
    )
    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))

    await waitFor(() => expect(screen.getByText(/ms spread/)).toBeInTheDocument())
  })

  it('does not show a fire-spread badge for a single-thread step', async () => {
    server.use(http.post(STEP_URL, () => HttpResponse.json({ ok: true }, { status: 201 })))

    const singleThreadSuite = { ...mockScenarioSuites[0], thread_count: 1 }
    renderWithProviders(
      <ScenarioRunResultsPanel suite={singleThreadSuite} open onOpenChange={vi.fn()} />,
    )
    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))

    await waitFor(() => expect(screen.getAllByText(/^201 ·/)).toHaveLength(1))
    expect(screen.queryByText(/ms spread/)).not.toBeInTheDocument()
  })

  it('renders a concurrency timeline row per thread once the run completes', async () => {
    server.use(http.post(STEP_URL, () => HttpResponse.json({ ok: true }, { status: 201 })))

    renderWithProviders(
      <ScenarioRunResultsPanel suite={mockScenarioSuites[0]} open onOpenChange={vi.fn()} />,
    )
    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))

    await waitFor(() => expect(screen.getAllByText(/^201 ·/)).toHaveLength(5))
    expect(document.body.querySelectorAll('[data-testid^="concurrency-bar-"]')).toHaveLength(5)
  })

  it('reports error results for non-2xx responses', async () => {
    server.use(http.post(STEP_URL, () => HttpResponse.json({ message: 'Conflict' }, { status: 409 })))

    renderWithProviders(
      <ScenarioRunResultsPanel suite={mockScenarioSuites[0]} open onOpenChange={vi.fn()} />,
    )
    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))

    await waitFor(() => expect(screen.getAllByText(/^409 ·/)).toHaveLength(5))
  })

  it('Run button is disabled while a run is in flight', async () => {
    const resolveCalls: Array<() => void> = []
    server.use(
      http.post(STEP_URL, () =>
        new Promise<Response>((res) => {
          resolveCalls.push(() => res(HttpResponse.json({ ok: true }, { status: 201 }) as unknown as Response))
        }),
      ),
    )

    renderWithProviders(
      <ScenarioRunResultsPanel suite={mockScenarioSuites[0]} open onOpenChange={vi.fn()} />,
    )
    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))

    await waitFor(() => expect(screen.getByRole('button', { name: /running/i })).toBeDisabled())
    await waitFor(() => expect(resolveCalls).toHaveLength(5))

    resolveCalls.forEach((resolve) => resolve())
    await waitFor(() => expect(screen.getAllByText(/^201 ·/)).toHaveLength(5))
  })

  it('shows a batch assertion pass summary line when the suite step has assertions configured', async () => {
    server.use(http.post(STEP_URL, () => HttpResponse.json({ ok: true }, { status: 201 })))

    const suiteWithAssertions = {
      ...mockScenarioSuites[0],
      thread_count: 2,
      steps: [
        {
          ...mockScenarioSuites[0].steps[0],
          assertions: {
            batch: [
              {
                type: 'statusDistribution' as const,
                rules: [{ status: 201, count: { operator: 'eq' as const, expected: 2 } }],
              },
            ],
          },
        },
      ],
    }

    renderWithProviders(
      <ScenarioRunResultsPanel suite={suiteWithAssertions} open onOpenChange={vi.fn()} />,
    )
    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))

    await waitFor(() => expect(screen.getByText(/Expected exactly 2 responses with status 201/)).toBeInTheDocument())
  })

  it('shows the Shared Thread Variables pool once a step extracts a value', async () => {
    server.use(http.post(STEP_URL, () => HttpResponse.json({ data: { token: 'abc123' } }, { status: 201 })))

    const suiteWithExtract = {
      ...mockScenarioSuites[0],
      thread_count: 1,
      steps: [
        {
          ...mockScenarioSuites[0].steps[0],
          extract: [{ jsonPath: 'data.token', variableKey: 'couponToken' }],
        },
      ],
    }

    renderWithProviders(
      <ScenarioRunResultsPanel suite={suiteWithExtract} open onOpenChange={vi.fn()} />,
    )
    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))

    await waitFor(() => expect(screen.getByText('couponToken=abc123')).toBeInTheDocument())
  })

  it('does not show the Shared Thread Variables section when no step extracts anything', async () => {
    server.use(http.post(STEP_URL, () => HttpResponse.json({ ok: true }, { status: 201 })))

    renderWithProviders(
      <ScenarioRunResultsPanel suite={mockScenarioSuites[0]} open onOpenChange={vi.fn()} />,
    )
    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))

    await waitFor(() => expect(screen.getAllByText(/^201 ·/)).toHaveLength(5))
    expect(screen.queryByText(/shared thread variables/i)).not.toBeInTheDocument()
  })

  it('Clear button resets the run back to the empty state', async () => {
    server.use(http.post(STEP_URL, () => HttpResponse.json({ ok: true }, { status: 201 })))

    renderWithProviders(
      <ScenarioRunResultsPanel suite={mockScenarioSuites[0]} open onOpenChange={vi.fn()} />,
    )
    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))
    await waitFor(() => expect(screen.getAllByText(/^201 ·/)).toHaveLength(5))

    fireEvent.click(screen.getByRole('button', { name: /clear/i }))
    expect(screen.getByText(/click run to fire this workflow's steps in order/i)).toBeInTheDocument()
  })

  it('opens already maximized to fill the viewport', () => {
    renderWithProviders(
      <ScenarioRunResultsPanel suite={mockScenarioSuites[0]} open onOpenChange={vi.fn()} />,
    )
    expect(screen.getByRole('dialog').className).toMatch(/\btop-4\b/)
    expect(screen.getByRole('button', { name: /^restore$/i })).toBeInTheDocument()
  })

  it('can be restored back to its default size', () => {
    renderWithProviders(
      <ScenarioRunResultsPanel suite={mockScenarioSuites[0]} open onOpenChange={vi.fn()} />,
    )
    fireEvent.click(screen.getByRole('button', { name: /^restore$/i }))
    expect(screen.getByRole('dialog').className).not.toMatch(/\btop-4\b/)
    expect(screen.getByRole('button', { name: /^maximize$/i })).toBeInTheDocument()
  })

  it('a defined autoRunSignal fires a run without clicking Run (Finding 14)', async () => {
    server.use(http.post(STEP_URL, () => HttpResponse.json({ ok: true }, { status: 201 })))

    renderWithProviders(
      <ScenarioRunResultsPanel suite={mockScenarioSuites[0]} open onOpenChange={vi.fn()} autoRunSignal={1} />,
    )

    await waitFor(() => expect(screen.getAllByText(/^201 ·/)).toHaveLength(5))
  })

  it('undefined autoRunSignal does not fire a run on mount (Finding 14)', () => {
    server.use(http.post(STEP_URL, () => HttpResponse.json({ ok: true }, { status: 201 })))

    renderWithProviders(
      <ScenarioRunResultsPanel suite={mockScenarioSuites[0]} open onOpenChange={vi.fn()} />,
    )

    expect(screen.getByText(/click run to fire this workflow's steps in order/i)).toBeInTheDocument()
  })

  it('a repeated autoRunSignal value does not re-fire, a new value does (Finding 14)', async () => {
    let callCount = 0
    server.use(
      http.post(STEP_URL, () => {
        callCount++
        return HttpResponse.json({ ok: true }, { status: 201 })
      }),
    )

    const { rerender } = renderWithProviders(
      <ScenarioRunResultsPanel suite={mockScenarioSuites[0]} open onOpenChange={vi.fn()} autoRunSignal={1} />,
    )
    await waitFor(() => expect(callCount).toBe(5))

    rerender(
      <ScenarioRunResultsPanel suite={mockScenarioSuites[0]} open onOpenChange={vi.fn()} autoRunSignal={1} />,
    )
    await new Promise((r) => setTimeout(r, 0))
    expect(callCount).toBe(5)

    rerender(
      <ScenarioRunResultsPanel suite={mockScenarioSuites[0]} open onOpenChange={vi.fn()} autoRunSignal={2} />,
    )
    await waitFor(() => expect(callCount).toBe(10))
  })

  // ── Governing Environment (Phase 6.2 P0-6) ──────────────────────────────────

  it('shows "No environment active" in the header when no environment governs the suite\'s project', async () => {
    server.use(http.get(`${API}/projects/${SUITE_PROJECT_ID}/environments`, () => HttpResponse.json({ data: [] })))

    renderWithProviders(
      <ScenarioRunResultsPanel suite={mockScenarioSuites[0]} open onOpenChange={vi.fn()} />,
    )
    await waitFor(() => expect(screen.getByText(/no environment active/i)).toBeInTheDocument())
  })

  it("shows the governing environment's name in the header when one is active for the suite's project", async () => {
    server.use(
      http.get(`${API}/projects/${SUITE_PROJECT_ID}/environments`, () =>
        HttpResponse.json({ data: [{ id: 'env-1', project_id: SUITE_PROJECT_ID, name: 'Storefront Dev', is_active: true, created_at: '', updated_at: '' }] }),
      ),
    )
    useUIStore.setState({ activeEnvironmentId: 'env-1' })

    renderWithProviders(
      <ScenarioRunResultsPanel suite={mockScenarioSuites[0]} open onOpenChange={vi.fn()} />,
    )
    await waitFor(() => expect(screen.getByText(/environment: storefront dev/i)).toBeInTheDocument())
  })

  // ── Run Outcome Badge (Phase 6.2 P1-10) ─────────────────────────────────────

  it('shows a passed badge once a completed run with a passing assertion finishes', async () => {
    server.use(http.post(STEP_URL, () => HttpResponse.json({ ok: true }, { status: 201 })))

    const suiteWithAssertions = {
      ...mockScenarioSuites[0],
      thread_count: 1,
      steps: [
        {
          ...mockScenarioSuites[0].steps[0],
          assertions: { perThread: [{ type: 'status' as const, operator: 'eq' as const, expected: 201 }] },
        },
      ],
    }

    renderWithProviders(<ScenarioRunResultsPanel suite={suiteWithAssertions} open onOpenChange={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))

    await waitFor(() => expect(screen.getByText('passed')).toBeInTheDocument())
  })

  it('shows an assertions-failed badge once a completed run with a failing assertion finishes', async () => {
    server.use(http.post(STEP_URL, () => HttpResponse.json({ ok: true }, { status: 201 })))

    const suiteWithAssertions = {
      ...mockScenarioSuites[0],
      thread_count: 1,
      steps: [
        {
          ...mockScenarioSuites[0].steps[0],
          assertions: { perThread: [{ type: 'status' as const, operator: 'eq' as const, expected: 999 }] },
        },
      ],
    }

    renderWithProviders(<ScenarioRunResultsPanel suite={suiteWithAssertions} open onOpenChange={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))

    await waitFor(() => expect(screen.getByText('assertions failed')).toBeInTheDocument())
  })

  it('shows a run-error badge when a thread never reaches a real response', async () => {
    server.use(http.post(STEP_URL, () => HttpResponse.error()))

    const singleThreadSuite = { ...mockScenarioSuites[0], thread_count: 1 }
    renderWithProviders(<ScenarioRunResultsPanel suite={singleThreadSuite} open onOpenChange={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))

    await waitFor(() => expect(screen.getByText('run error')).toBeInTheDocument())
  })

  // Phase 6.2 impeccable critique: a run that both dispatch-errors on one step AND fails
  // assertions on a different step used to show only "run error," silently suppressing
  // the more valuable "a real defect was caught" signal.
  it('annotates the run-error badge with additional assertion failures from other steps, instead of suppressing them', async () => {
    const VERIFY_URL = 'https://api.example.com/coupons/verify'
    server.use(
      http.post(STEP_URL, () => HttpResponse.error()),
      http.post(VERIFY_URL, () => HttpResponse.json({ ok: true }, { status: 200 })),
    )

    const suite = {
      ...mockScenarioSuites[0],
      thread_count: 1,
      steps: [
        mockScenarioSuites[0].steps[0],
        {
          ...mockScenarioSuites[0].steps[0],
          id: 'step-verify',
          label: 'Verify',
          url: VERIFY_URL,
          assertions: { perThread: [{ type: 'status' as const, operator: 'eq' as const, expected: 999 }] },
        },
      ],
    }

    renderWithProviders(<ScenarioRunResultsPanel suite={suite} open onOpenChange={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))

    // The count/pluralization render as separate JSX text nodes within the same badge
    // <span> — match on its aggregate textContent rather than a single node's own text.
    await waitFor(() => {
      const badge = document.querySelector('span.text-amber-700')
      expect(badge?.textContent).toBe('run error · 1 step assertions also failed')
    })
  })

  // ── Pre-flight Blocking (Phase 6.2 P0-5) ────────────────────────────────────

  it('shows a blocking banner naming the unresolved variable and fires zero requests, instead of running', async () => {
    let dispatchCount = 0
    server.use(
      http.post(STEP_URL, () => {
        dispatchCount++
        return HttpResponse.json({ ok: true }, { status: 201 })
      }),
    )

    const unresolvedSuite = {
      ...mockScenarioSuites[0],
      steps: [{ ...mockScenarioSuites[0].steps[0], url: `${STEP_URL}?base={{raceBaseUrl}}` }],
    }

    renderWithProviders(<ScenarioRunResultsPanel suite={unresolvedSuite} open onOpenChange={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))

    await waitFor(() => expect(screen.getByText(/run blocked/i)).toBeInTheDocument())
    expect(screen.getByText('raceBaseUrl')).toBeInTheDocument()
    expect(dispatchCount).toBe(0)
    expect(screen.queryByText(/^201 ·/)).not.toBeInTheDocument()
  })

  it('clears the blocked banner reactively once the variable resolves, without requiring another Run click (Phase 6.2 stale-banner regression)', async () => {
    const unresolvedSuite = {
      ...mockScenarioSuites[0],
      steps: [{ ...mockScenarioSuites[0].steps[0], url: `${STEP_URL}?base={{raceBaseUrl}}` }],
    }

    renderWithProviders(<ScenarioRunResultsPanel suite={unresolvedSuite} open onOpenChange={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))
    await waitFor(() => expect(screen.getByText(/run blocked/i)).toBeInTheDocument())

    useUIStore.setState({ globalVariables: [{ id: 'g1', key: 'raceBaseUrl', value: 'https://api.example.com' }] })

    // No second Run click needed — the stale-banner bug this regression guards against
    // required re-clicking Run to see the fix reflected at all.
    await waitFor(() => expect(screen.queryByText(/run blocked/i)).not.toBeInTheDocument())
  })

  it('clicking an unresolved variable in the blocking banner closes the dialog and opens the Variables panel focused on that key, scoped to the suite\'s own project (Phase 6.2 impeccable critique)', async () => {
    const unresolvedSuite = {
      ...mockScenarioSuites[0],
      steps: [{ ...mockScenarioSuites[0].steps[0], url: `${STEP_URL}?base={{raceBaseUrl}}` }],
    }
    const onOpenChange = vi.fn()
    // The sidebar's currently-selected project is deliberately a *different* project here —
    // live-found during an /impeccable polish pass: without passing the suite's own
    // project_id through, the panel opened wherever the sidebar happened to be pointed,
    // not necessarily where this suite's variables actually live.
    useUIStore.setState({ selectedProjectId: 'some-unrelated-project' })

    renderWithProviders(<ScenarioRunResultsPanel suite={unresolvedSuite} open onOpenChange={onOpenChange} />)
    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))
    await waitFor(() => expect(screen.getByText(/run blocked/i)).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { name: 'raceBaseUrl' }))

    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(useUIStore.getState().globalVariablesPanelOpen).toBe(true)
    expect(useUIStore.getState().globalVariablesPanelTab).toBe('project')
    expect(useUIStore.getState().pendingVariableKeyToFocus).toBe('raceBaseUrl')
    expect(useUIStore.getState().selectedProjectId).toBe(unresolvedSuite.project_id)
  })

  it('Clear button dismisses the blocked banner back to the empty state', async () => {
    const unresolvedSuite = {
      ...mockScenarioSuites[0],
      steps: [{ ...mockScenarioSuites[0].steps[0], url: `${STEP_URL}?base={{raceBaseUrl}}` }],
    }

    renderWithProviders(<ScenarioRunResultsPanel suite={unresolvedSuite} open onOpenChange={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))
    await waitFor(() => expect(screen.getByText(/run blocked/i)).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { name: /clear/i }))
    expect(screen.getByText(/click run to fire this workflow's steps in order/i)).toBeInTheDocument()
  })
})
