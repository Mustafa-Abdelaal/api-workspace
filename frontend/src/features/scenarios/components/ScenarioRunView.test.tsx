import { beforeEach, describe, it, expect } from 'vitest'
import { act, screen, waitFor, fireEvent, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { resetScenarioRunStore, useScenarioRunStore } from '@/stores/scenarioRunStore'
import { mockUser, mockProjects, mockScenarioSuites, setMockGlobalVariables, authAreasHandler, makeAuthArea, makeAuthLogin } from '@/test/handlers'
import { globalVariableQueryKey } from '@/features/variables/queries/usePersonalVariables'
import { environmentListQueryKey, environmentVariableQueryKey } from '@/features/variables/queries/useEnvironments'
import { authAreasQueryKey } from '@/features/projects/queries/useAuthAreas'
import { defaultForm } from '@/lib/stepDraft'
import { ScenarioRunView } from './ScenarioRunView'
import { BASE_URL_VARIABLE_HINT } from '@/features/request/components/variableChips'

const API = 'http://localhost:8000/api'
const STEP_URL = 'https://api.example.com/coupons/redeem'
const SUITE_PROJECT_ID = mockScenarioSuites[0].project_id

describe('ScenarioRunView', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetScenarioRunStore()
  })

  it('warns that Run sends the saved version while the Edit view holds unsaved edits (WF-01)', () => {
    const suite = mockScenarioSuites[0]
    useUIStore.getState().seedScenarioDraft(suite.id, defaultForm(suite))
    const { unmount } = renderWithProviders(<ScenarioRunView suite={suite} />)
    // A draft that matches the saved workflow is not an unsaved edit.
    expect(screen.queryByText(/unsaved edits/)).not.toBeInTheDocument()
    unmount()

    useUIStore.getState().updateScenarioDraft(suite.id, (d) => ({ ...d, form: { ...d.form, thread_count: '9' } }))
    renderWithProviders(<ScenarioRunView suite={suite} />)
    expect(screen.getByText(/This workflow has unsaved edits\. Run sends the saved version/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Open Edit' }))
    expect(useUIStore.getState().activeScenarioTabViewMode[suite.id]).toBe('edit')
  })

  it('renders the suite name and a step/request/peak-thread summary', () => {
    renderWithProviders(<ScenarioRunView suite={mockScenarioSuites[0]} />)
    expect(screen.getByText('Coupon Race')).toBeInTheDocument()
    expect(screen.getByText('1 step · 5 requests · peak 5 threads')).toBeInTheDocument()
  })

  it("totals every step's effective thread count, so an overriding race step isn't understated", () => {
    const suite = {
      ...mockScenarioSuites[0],
      thread_count: 1,
      steps: [
        { ...mockScenarioSuites[0].steps[0], id: 'step-setup' },
        { ...mockScenarioSuites[0].steps[0], id: 'step-race', thread_count: 50 },
      ],
    }
    renderWithProviders(<ScenarioRunView suite={suite} />)
    expect(screen.getByText('2 steps · 51 requests · peak 50 threads')).toBeInTheDocument()
  })

  it('lists every step in the plan before a run, not only the ones that override concurrency', () => {
    const suite = {
      ...mockScenarioSuites[0],
      steps: [
        { ...mockScenarioSuites[0].steps[0], id: 'step-a', label: 'Create cart' },
        { ...mockScenarioSuites[0].steps[0], id: 'step-b', label: 'Add item', thread_count: 50 },
      ],
    }
    renderWithProviders(<ScenarioRunView suite={suite} />)
    const plan = screen.getByRole('list', { name: 'Step plan' })
    expect(within(plan).getAllByRole('listitem')).toHaveLength(2)
    expect(within(plan).getByText('Create cart')).toBeInTheDocument()
    expect(within(plan).getByText('Add item')).toBeInTheDocument()
  })

  it('marks a step sync detached from its deleted endpoint in the plan (ADR 037 §6.4)', () => {
    const suite = {
      ...mockScenarioSuites[0],
      steps: [
        { ...mockScenarioSuites[0].steps[0], id: 'step-a', label: 'Delete reason', detached_from: 'DELETE /v1/reasons/:id' },
        { ...mockScenarioSuites[0].steps[0], id: 'step-b', label: 'List reasons' },
      ],
    }
    renderWithProviders(<ScenarioRunView suite={suite} />)
    const [detached, bound] = within(screen.getByRole('list', { name: 'Step plan' })).getAllByRole('listitem')
    expect(within(detached).getByText('detached')).toHaveAttribute('title', 'Its endpoint DELETE /v1/reasons/:id was deleted by sync; this step sends its own request.')
    expect(within(bound).queryByText('detached')).not.toBeInTheDocument()
  })

  it('names the login a step runs as in the plan (ADR 039 §7)', async () => {
    server.use(authAreasHandler(SUITE_PROJECT_ID, [makeAuthArea(SUITE_PROJECT_ID, {
      logins: [
        makeAuthLogin(SUITE_PROJECT_ID, { id: 'login-seller', name: 'Seller', auth_type: 'bearer' }),
        makeAuthLogin(SUITE_PROJECT_ID, { id: 'login-buyer', name: 'Buyer', position: 1, auth_type: 'bearer' }),
      ],
    })]))
    const suite = {
      ...mockScenarioSuites[0],
      steps: [
        { ...mockScenarioSuites[0].steps[0], id: 'step-a', label: 'Pay', auth_type: 'inherit' as const, auth_login_id: 'login-buyer' },
        { ...mockScenarioSuites[0].steps[0], id: 'step-b', label: 'List', auth_type: 'inherit' as const, auth_login_id: null },
      ],
    }
    renderWithProviders(<ScenarioRunView suite={suite} />)
    const [pinned, plain] = within(screen.getByRole('list', { name: 'Step plan' })).getAllByRole('listitem')
    expect(await within(pinned).findByText('as Buyer')).toBeInTheDocument()
    // No pick: the active login, marked as such (the area's first until someone picks another).
    expect(within(plain).getByText('as Seller (active)')).toBeInTheDocument()
  })

  it('tags no login in the plan on a step with its own auth or Authorization header, or with one login', async () => {
    server.use(authAreasHandler(SUITE_PROJECT_ID, [makeAuthArea(SUITE_PROJECT_ID, {
      logins: [
        makeAuthLogin(SUITE_PROJECT_ID, { id: 'login-seller', name: 'Seller', auth_type: 'bearer' }),
        makeAuthLogin(SUITE_PROJECT_ID, { id: 'login-buyer', name: 'Buyer', position: 1, auth_type: 'bearer' }),
      ],
    })]))
    const suite = {
      ...mockScenarioSuites[0],
      steps: [
        { ...mockScenarioSuites[0].steps[0], id: 'step-a', label: 'Own', auth_type: 'bearer' as const },
        { ...mockScenarioSuites[0].steps[0], id: 'step-b', label: 'Header', auth_type: 'inherit' as const, headers: { Authorization: 'Bearer x' } },
        { ...mockScenarioSuites[0].steps[0], id: 'step-c', label: 'Plain', auth_type: 'inherit' as const, headers: null },
      ],
    }
    renderWithProviders(<ScenarioRunView suite={suite} />)
    const items = within(screen.getByRole('list', { name: 'Step plan' })).getAllByRole('listitem')
    expect(await within(items[2]).findByText('as Seller (active)')).toBeInTheDocument()
    expect(within(items[0]).queryByText(/^as /)).not.toBeInTheDocument()
    expect(within(items[1]).queryByText(/^as /)).not.toBeInTheDocument()
  })

  it("marks a step's own thread/delay override apart from values it inherits from the workflow", () => {
    const suite = {
      ...mockScenarioSuites[0],
      thread_count: 1,
      delay_ms: 100,
      steps: [
        { ...mockScenarioSuites[0].steps[0], id: 'step-a', label: 'Setup' },
        { ...mockScenarioSuites[0].steps[0], id: 'step-b', label: 'Race', thread_count: 50, delay_ms: 0 },
      ],
    }
    renderWithProviders(<ScenarioRunView suite={suite} />)
    // The override reads in words, not only weight or a hover title (A11Y-07).
    expect(screen.getByText('×50 (own)')).toHaveAttribute('title', "This step's own thread count")
    expect(screen.getByText('delay 0ms (own)')).toHaveAttribute('title', "This step's own delay")
    expect(screen.queryByText('1 thread')).not.toBeInTheDocument()
    expect(screen.queryByText('×1')).not.toBeInTheDocument()
    expect(screen.getByText('delay 100ms')).toHaveAttribute('title', 'Inherits the workflow delay')
  })

  it('shows no delay 0ms and no thread text for an all-inherited 1-thread 0-delay plan', () => {
    const suite = {
      ...mockScenarioSuites[0],
      thread_count: 1,
      delay_ms: 0,
      steps: [{ ...mockScenarioSuites[0].steps[0], id: 'step-a', label: 'Setup' }],
    }
    renderWithProviders(<ScenarioRunView suite={suite} />)
    const plan2 = screen.getByRole('list', { name: 'Step plan' })
    expect(within(plan2).queryByText(/delay 0ms/)).not.toBeInTheDocument()
    expect(within(plan2).queryByText('1 thread')).not.toBeInTheDocument()
    expect(within(plan2).queryByText('×1')).not.toBeInTheDocument()
  })

  it("shows the workflow's description under its name (UX-workflow-run-intent-hidden)", () => {
    renderWithProviders(<ScenarioRunView suite={mockScenarioSuites[0]} />)
    expect(screen.getByText('Tests duplicate coupon redemption')).toBeInTheDocument()
  })

  it('says what each step checks in the plan — Each thread and Whole batch rules (WF-05)', () => {
    const suite = {
      ...mockScenarioSuites[0],
      thread_count: 5,
      steps: [
        {
          ...mockScenarioSuites[0].steps[0],
          id: 'step-race',
          assertions: {
            perThread: [{ type: 'status' as const, operator: 'neq' as const, expected: 500 }],
            batch: [
              { type: 'statusDistribution' as const, rules: [{ status: 200, count: { operator: 'eq' as const, expected: 1 } }] },
            ],
          },
        },
      ],
    }
    renderWithProviders(<ScenarioRunView suite={suite} />)
    const plan = screen.getByRole('list', { name: 'Step plan' })
    expect(within(plan).getByText('Each thread must:').parentElement).toHaveTextContent(
      'Each thread must: status is not 500 · Whole batch must: exactly 1 response with status 200',
    )
    expect(screen.queryByText(/nothing checks how many/i)).not.toBeInTheDocument()
  })

  it('warns on a multi-thread step with no Whole batch rule, before and after the run, but not on a single-thread step', async () => {
    server.use(http.post(STEP_URL, () => HttpResponse.json({ ok: true }, { status: 201 })))
    const suite = {
      ...mockScenarioSuites[0],
      thread_count: 1,
      steps: [
        { ...mockScenarioSuites[0].steps[0], id: 'step-setup', label: 'Setup' },
        {
          ...mockScenarioSuites[0].steps[0],
          id: 'step-race',
          label: 'Race',
          thread_count: 3,
          assertions: { perThread: [{ type: 'status' as const, operator: 'eq' as const, expected: 201 }] },
        },
      ],
    }
    renderWithProviders(<ScenarioRunView suite={suite} />)
    expect(screen.getAllByText(/nothing checks how many of the 3 threads may succeed/i)).toHaveLength(1)

    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))
    // The passed Race step collapses to its heading once the run is done; opening it shows its plan again.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Expand step 2' })).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'Expand step 2' }))
    await waitFor(() => expect(screen.getAllByText(/^201 ·/)).toHaveLength(4))
    expect(screen.queryByRole('list', { name: 'Step plan' })).not.toBeInTheDocument()
    expect(screen.getAllByText(/nothing checks how many of the 3 threads may succeed/i)).toHaveLength(1)
    expect(screen.getAllByText('Each thread must:')).toHaveLength(2)
  })

  it('warns before running when a variable or path param is already unresolved, and fires nothing yet', () => {
    const suite = {
      ...mockScenarioSuites[0],
      steps: [{ ...mockScenarioSuites[0].steps[0], url: `${STEP_URL}/:couponId?base={{raceBaseUrl}}` }],
    }
    renderWithProviders(<ScenarioRunView suite={suite} />)
    expect(screen.getByText(/run will be blocked until these resolve/i)).toBeInTheDocument()
    expect(screen.getByText(':couponId, {{raceBaseUrl}}')).toBeInTheDocument()
    expect(screen.queryByText(/click run to fire/i)).not.toBeInTheDocument()
  })

  it('explains an unresolved baseUrl in the pre-flight warning', () => {
    const suite = {
      ...mockScenarioSuites[0],
      steps: [{ ...mockScenarioSuites[0].steps[0], url: '{{baseUrl}}/users' }],
    }
    renderWithProviders(<ScenarioRunView suite={suite} />)
    expect(screen.getByText('{{baseUrl}}')).toHaveAttribute('title', BASE_URL_VARIABLE_HINT)
  })

  it('prompts to run before the suite has been run in this session, without a false "no runs yet" claim the History section below could contradict', () => {
    renderWithProviders(<ScenarioRunView suite={mockScenarioSuites[0]} />)
    expect(screen.getByText(/click run to fire this workflow's steps in order/i)).toBeInTheDocument()
    expect(screen.queryByText(/no runs yet/i)).not.toBeInTheDocument()
  })

  it('Run button is disabled for a suite with no steps', () => {
    renderWithProviders(<ScenarioRunView suite={{ ...mockScenarioSuites[0], steps: [] }} />)
    expect(screen.getByRole('button', { name: /^run$/i })).toBeDisabled()
  })

  // Every member may edit a Workflow (ADR 025), so there is no read-only variant of this hint.
  it('points the member at Edit, not at the disabled Run, when the suite has no steps', () => {
    const suite = { ...mockScenarioSuites[0], steps: [] }
    renderWithProviders(<ScenarioRunView suite={suite} />)

    expect(screen.getByText('No steps yet. Add endpoints as steps in Edit.')).toBeInTheDocument()
    expect(screen.queryByText(/click run to fire/i)).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Edit steps' }))
    expect(useUIStore.getState().activeScenarioTabViewMode[suite.id]).toBe('edit')
  })

  it('pauses a Run whose step still holds [redacted] and names the field; Run anyway sends it (UX-workflow-redacted-placeholder)', async () => {
    let callCount = 0
    server.use(
      http.post(STEP_URL, () => {
        callCount++
        return HttpResponse.json({ ok: true }, { status: 201 })
      }),
    )
    const suite = {
      ...mockScenarioSuites[0],
      steps: [{ ...mockScenarioSuites[0].steps[0], body: { email: 'a@b.co', password: '[redacted]' } }],
    }
    renderWithProviders(<ScenarioRunView suite={suite} />)
    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))

    const note = await screen.findByRole('alert')
    expect(within(note).getByRole('button', { name: /1\. password/ })).toBeInTheDocument()
    expect(callCount).toBe(0)

    fireEvent.click(within(note).getByRole('button', { name: /1\. password/ }))
    expect(useUIStore.getState().activeScenarioTabViewMode[suite.id]).toBe('edit')

    fireEvent.click(screen.getByRole('button', { name: 'Run anyway' }))
    await waitFor(() => expect(callCount).toBe(5))
    expect(screen.queryByRole('button', { name: 'Run anyway' })).not.toBeInTheDocument()
  })

  describe('Re-run failed steps and [redacted] (UX-workflow-rerun-failed-redacted-check)', () => {
    function failedRunFor(suite: (typeof mockScenarioSuites)[number]) {
      return {
        id: 'run-failed',
        scenario_suite_id: suite.id,
        created_by: mockUser.id,
        created_by_name: null,
        environment_name: null,
        passed: false,
        started_at: '2026-08-04T10:00:00.000000Z',
        finished_at: '2026-08-04T10:00:01.000000Z',
        steps: [
          {
            stepId: suite.steps[0].id,
            label: suite.steps[0].label,
            blocking: true,
            threads: [{ threadIndex: 0, status: 'error', responseStatus: 500, durationMs: 5, responseBody: null, firedAtMs: 1 }],
            assertionResults: { perThread: [[{ pass: false, label: 'status eq 201' }]], batch: [] },
          },
        ],
        thread_variables: {},
        created_at: '2026-08-04T10:00:01.000000Z',
      }
    }

    async function openFailedRun(suite: (typeof mockScenarioSuites)[number], onSend: () => void) {
      server.use(
        http.get(`${API}/scenario-suites/:suiteId/runs`, () => HttpResponse.json({ data: [failedRunFor(suite)] })),
        http.post(STEP_URL, () => {
          onSend()
          return HttpResponse.json({ ok: true }, { status: 201 })
        }),
      )
      renderWithProviders(<ScenarioRunView suite={suite} />)
      await waitFor(() => expect(screen.getByRole('button', { expanded: false })).toBeInTheDocument())
      fireEvent.click(screen.getByRole('button', { expanded: false }))
      return screen.getByRole('button', { name: /Re-run failed step$/ })
    }

    it('pauses a re-run whose failed step still holds [redacted], names the field, and Run anyway sends it', async () => {
      let sent = 0
      const first = mockScenarioSuites[0].steps[0]
      // A second, passed step with no [redacted]: Run anyway must re-run only the paused (failed) step.
      const suite = {
        ...mockScenarioSuites[0],
        steps: [{ ...first, body: { email: 'a@b.co', password: '[redacted]' } }, { ...first, id: 'step-ok', label: 'Ok' }],
      }
      fireEvent.click(await openFailedRun(suite, () => sent++))

      const note = await screen.findByRole('alert')
      expect(within(note).getByRole('button', { name: /1\. password/ })).toBeInTheDocument()
      expect(sent).toBe(0)

      fireEvent.click(within(note).getByRole('button', { name: /1\. password/ }))
      expect(useUIStore.getState().activeScenarioTabViewMode[suite.id]).toBe('edit')

      fireEvent.click(screen.getByRole('button', { name: 'Run anyway' }))
      await waitFor(() => expect(screen.getAllByText(/^201 ·/)).toHaveLength(5))
      expect(screen.queryByRole('button', { name: 'Run anyway' })).not.toBeInTheDocument()
      // Let a regressed whole-Workflow run reach its second step before asserting it never did.
      await new Promise((resolve) => setTimeout(resolve, 300))
      expect(sent).toBe(5)
    })

    it('re-runs straight away when no failed step holds [redacted]', async () => {
      let sent = 0
      fireEvent.click(await openFailedRun(mockScenarioSuites[0], () => sent++))
      await waitFor(() => expect(sent).toBe(5))
      expect(screen.queryByRole('button', { name: 'Run anyway' })).not.toBeInTheDocument()
    })

    it('ignores a [redacted] field in a step the re-run does not send', async () => {
      let sent = 0
      const first = mockScenarioSuites[0].steps[0]
      const suite = {
        ...mockScenarioSuites[0],
        steps: [first, { ...first, id: 'step-other', label: 'Other', body: { password: '[redacted]' } }],
      }
      fireEvent.click(await openFailedRun(suite, () => sent++))
      await waitFor(() => expect(sent).toBe(5))
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })
  })

  it('clicking Run fires one request per thread and reports success results', async () => {
    let callCount = 0
    server.use(
      http.post(STEP_URL, () => {
        callCount++
        return HttpResponse.json({ ok: true }, { status: 201 })
      }),
    )

    renderWithProviders(<ScenarioRunView suite={mockScenarioSuites[0]} />)
    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))

    await waitFor(() => expect(callCount).toBe(5))
    await waitFor(() => expect(screen.getAllByText(/^201 ·/)).toHaveLength(5))
  })

  it('shows a fire-spread badge once every thread in a step has dispatched', async () => {
    server.use(http.post(STEP_URL, () => HttpResponse.json({ ok: true }, { status: 201 })))

    renderWithProviders(<ScenarioRunView suite={mockScenarioSuites[0]} />)
    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))

    await waitFor(() => expect(screen.getByText(/ms spread/)).toBeInTheDocument())
  })

  it('does not show a fire-spread badge for a single-thread step', async () => {
    server.use(http.post(STEP_URL, () => HttpResponse.json({ ok: true }, { status: 201 })))

    const singleThreadSuite = { ...mockScenarioSuites[0], thread_count: 1 }
    renderWithProviders(<ScenarioRunView suite={singleThreadSuite} />)
    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))

    await waitFor(() => expect(screen.getAllByText(/^201 ·/)).toHaveLength(1))
    expect(screen.queryByText(/ms spread/)).not.toBeInTheDocument()
  })

  it('renders a concurrency timeline row per thread once the run completes', async () => {
    server.use(http.post(STEP_URL, () => HttpResponse.json({ ok: true }, { status: 201 })))

    renderWithProviders(<ScenarioRunView suite={mockScenarioSuites[0]} />)
    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))

    await waitFor(() => expect(screen.getAllByText(/^201 ·/)).toHaveLength(5))
    expect(document.body.querySelectorAll('[data-testid^="concurrency-bar-"]')).toHaveLength(5)
  })

  it('reports error results for non-2xx responses', async () => {
    server.use(http.post(STEP_URL, () => HttpResponse.json({ message: 'Conflict' }, { status: 409 })))

    renderWithProviders(<ScenarioRunView suite={mockScenarioSuites[0]} />)
    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))

    await waitFor(() => expect(screen.getAllByText(/^409 ·/)).toHaveLength(5))
  })

  it('offers Stop instead of Run while a run is in flight, so it cannot be started twice', async () => {
    const resolveCalls: Array<() => void> = []
    server.use(
      http.post(STEP_URL, () =>
        new Promise<Response>((res) => {
          resolveCalls.push(() => res(HttpResponse.json({ ok: true }, { status: 201 }) as unknown as Response))
        }),
      ),
    )

    renderWithProviders(<ScenarioRunView suite={mockScenarioSuites[0]} />)
    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))

    await waitFor(() => expect(screen.getByRole('button', { name: 'Stop run' })).toBeEnabled())
    expect(screen.queryByRole('button', { name: /^run$/i })).not.toBeInTheDocument()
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

    renderWithProviders(<ScenarioRunView suite={suiteWithAssertions} />)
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

    renderWithProviders(<ScenarioRunView suite={suiteWithExtract} />)
    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))

    // A credential-like name is masked, with a reveal for that value (UX-workflow-secrets-in-run-history).
    await waitFor(() => expect(screen.getByText('couponToken=••••••••')).toBeInTheDocument())
    expect(screen.queryByText('couponToken=abc123')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Show couponToken' }))
    expect(screen.getByText('couponToken=abc123')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Hide couponToken' })).toBeInTheDocument()
  })

  it('masks a variable a later step sends as its Bearer token, whatever its name', async () => {
    server.use(http.post(STEP_URL, () => HttpResponse.json({ data: { id: 'sess-123456' } }, { status: 201 })))

    const suiteWithLogin = {
      ...mockScenarioSuites[0],
      thread_count: 1,
      steps: [
        { ...mockScenarioSuites[0].steps[0], extract: [{ jsonPath: 'data.id', variableKey: 'session' }] },
        {
          ...mockScenarioSuites[0].steps[0],
          id: 'step-2',
          auth_type: 'bearer' as const,
          auth_config: { type: 'bearer' as const, token: '{{session}}' },
        },
      ],
    }

    renderWithProviders(<ScenarioRunView suite={suiteWithLogin} />)
    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))

    await waitFor(() => expect(screen.getByText('session=••••••••')).toBeInTheDocument())
  })

  it("marks an extraction saved as the member's personal value when they can't edit the project (WF-ANY-01)", async () => {
    server.use(
      http.get(`${API}/projects`, () =>
        HttpResponse.json({ data: [{ ...mockProjects[0], id: SUITE_PROJECT_ID, my_role: 'qa', my_can_edit: false }] }),
      ),
      http.post(STEP_URL, () => HttpResponse.json({ data: { token: 'abc123', id: 'run-1' } }, { status: 201 })),
    )

    const suiteWithExtract = {
      ...mockScenarioSuites[0],
      thread_count: 1,
      steps: [
        {
          ...mockScenarioSuites[0].steps[0],
          extract: [
            { jsonPath: 'data.token', variableKey: 'couponToken', scope: 'project' as const },
            { jsonPath: 'data.id', variableKey: 'runId', scope: 'workflow' as const },
          ],
        },
      ],
    }

    renderWithProviders(<ScenarioRunView suite={suiteWithExtract} />)
    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))

    await waitFor(() => expect(screen.getByRole('button', { name: 'Show couponToken' })).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'Show couponToken' }))
    expect(screen.getByTitle('abc123 (saved as your personal value)')).toHaveTextContent('couponToken=abc123personal')
    // A workflow-scoped value is written nowhere, so it isn't personal either.
    expect(screen.getByTitle('run-1')).toHaveTextContent(/^runId=run-1$/)
  })

  it('does not show the Shared Thread Variables section when no step extracts anything', async () => {
    server.use(http.post(STEP_URL, () => HttpResponse.json({ ok: true }, { status: 201 })))

    renderWithProviders(<ScenarioRunView suite={mockScenarioSuites[0]} />)
    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))

    await waitFor(() => expect(screen.getAllByText(/^201 ·/)).toHaveLength(5))
    expect(screen.queryByText(/shared thread variables/i)).not.toBeInTheDocument()
  })

  it('Clear button resets the run back to the empty state', async () => {
    server.use(http.post(STEP_URL, () => HttpResponse.json({ ok: true }, { status: 201 })))

    renderWithProviders(<ScenarioRunView suite={mockScenarioSuites[0]} />)
    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))
    await waitFor(() => expect(screen.getAllByText(/^201 ·/)).toHaveLength(5))

    fireEvent.click(screen.getByRole('button', { name: /clear/i }))
    expect(screen.getByText(/click run to fire this workflow's steps in order/i)).toBeInTheDocument()
  })

  // ── Auto-run trigger (Workflow-as-a-Tab, P2-7) ──────────────────────────────
  // The dialog's old `autoRunSignal` prop is gone — ScenarioRunView now watches the
  // store's `runActiveScenarioSuiteTrigger`/`runScenarioSuiteTargetId` pair directly
  // (Ctrl/Cmd+Shift+R), since it's mounted by WorkspacePage's tab-content switch, not by
  // whatever set the trigger.

  it('bumping runActiveScenarioSuiteTrigger while this suite is the active one fires a run without clicking Run', async () => {
    server.use(http.post(STEP_URL, () => HttpResponse.json({ ok: true }, { status: 201 })))

    renderWithProviders(<ScenarioRunView suite={mockScenarioSuites[0]} />)
    useUIStore.setState({ runScenarioSuiteTargetId: mockScenarioSuites[0].id, runActiveScenarioSuiteTrigger: 1 })

    await waitFor(() => expect(screen.getAllByText(/^201 ·/)).toHaveLength(5))
  })

  it('does not auto-run on mount when the trigger has never been bumped', () => {
    server.use(http.post(STEP_URL, () => HttpResponse.json({ ok: true }, { status: 201 })))

    renderWithProviders(<ScenarioRunView suite={mockScenarioSuites[0]} />)

    expect(screen.getByText(/click run to fire this workflow's steps in order/i)).toBeInTheDocument()
  })

  it('does not auto-run when the trigger bumps for a different suite', async () => {
    server.use(http.post(STEP_URL, () => HttpResponse.json({ ok: true }, { status: 201 })))

    renderWithProviders(<ScenarioRunView suite={mockScenarioSuites[0]} />)
    useUIStore.setState({ runScenarioSuiteTargetId: 'some-other-suite', runActiveScenarioSuiteTrigger: 1 })

    await new Promise((r) => setTimeout(r, 0))
    expect(screen.getByText(/click run to fire this workflow's steps in order/i)).toBeInTheDocument()
  })

  it('shows Stop while a run is in flight; clicking it ends the run and brings Run back', async () => {
    let started = false
    server.use(
      http.post(STEP_URL, async () => {
        started = true
        await new Promise((resolve) => setTimeout(resolve, 5_000))
        return HttpResponse.json({ ok: true }, { status: 201 })
      }),
    )
    renderWithProviders(<ScenarioRunView suite={mockScenarioSuites[0]} />)

    fireEvent.click(screen.getByRole('button', { name: 'Run' }))
    await waitFor(() => expect(started).toBe(true))
    fireEvent.click(await screen.findByRole('button', { name: 'Stop run' }))

    expect(await screen.findByRole('button', { name: 'Run' })).toBeEnabled()
    expect(screen.queryByRole('button', { name: 'Stop run' })).not.toBeInTheDocument()
  })

  it('the run shortcut does nothing for a suite with no steps, like the disabled Run button', async () => {
    let persistedRuns = 0
    server.use(
      http.post(`${API}/scenario-suites/:suiteId/runs`, () => {
        persistedRuns++
        return HttpResponse.json({ data: {} }, { status: 201 })
      }),
    )
    const suite = { ...mockScenarioSuites[0], steps: [] }

    renderWithProviders(<ScenarioRunView suite={suite} />)
    act(() => {
      useUIStore.setState({ runScenarioSuiteTargetId: suite.id, runActiveScenarioSuiteTrigger: 1 })
    })

    await new Promise((r) => setTimeout(r, 50))
    expect(screen.getByText('No steps yet. Add endpoints as steps in Edit.')).toBeInTheDocument()
    expect(useScenarioRunStore.getState().runs[suite.id]).toBeUndefined()
    expect(persistedRuns).toBe(0)
  })

  it('a handled trigger does not replay when the Run view remounts, e.g. after Run → Edit → Run', async () => {
    let callCount = 0
    server.use(
      http.post(STEP_URL, () => {
        callCount++
        return HttpResponse.json({ ok: true }, { status: 201 })
      }),
    )
    const suite = mockScenarioSuites[0]

    // The shortcut on an empty suite: handled, nothing fires.
    const first = renderWithProviders(<ScenarioRunView suite={{ ...suite, steps: [] }} />)
    act(() => {
      useUIStore.setState({ runScenarioSuiteTargetId: suite.id, runActiveScenarioSuiteTrigger: 1 })
    })
    first.unmount()

    // Steps added in Edit, then back to Run: a fresh mount must not run on the old trigger.
    renderWithProviders(<ScenarioRunView suite={suite} />)
    await new Promise((r) => setTimeout(r, 50))
    expect(callCount).toBe(0)
    expect(screen.getByText(/click run to fire this workflow's steps in order/i)).toBeInTheDocument()
  })

  it('a repeated trigger value does not re-fire, a new value does', async () => {
    let callCount = 0
    server.use(
      http.post(STEP_URL, () => {
        callCount++
        return HttpResponse.json({ ok: true }, { status: 201 })
      }),
    )

    renderWithProviders(<ScenarioRunView suite={mockScenarioSuites[0]} />)
    useUIStore.setState({ runScenarioSuiteTargetId: mockScenarioSuites[0].id, runActiveScenarioSuiteTrigger: 1 })
    await waitFor(() => expect(callCount).toBe(5))

    useUIStore.setState({ runActiveScenarioSuiteTrigger: 1 })
    await new Promise((r) => setTimeout(r, 0))
    expect(callCount).toBe(5)

    useUIStore.setState({ runActiveScenarioSuiteTrigger: 2 })
    await waitFor(() => expect(callCount).toBe(10))
  })

  // ── Governing Environment (Phase 6.2 P0-6) ──────────────────────────────────

  it('shows "No environment active" in the header when no environment governs the suite\'s project', async () => {
    server.use(http.get(`${API}/projects/${SUITE_PROJECT_ID}/environments`, () => HttpResponse.json({ data: [] })))

    renderWithProviders(<ScenarioRunView suite={mockScenarioSuites[0]} />)
    await waitFor(() => expect(screen.getByText(/no environment active/i)).toBeInTheDocument())
  })

  it("shows the governing environment's name in the header when one is active for the suite's project", async () => {
    server.use(
      http.get(`${API}/projects/${SUITE_PROJECT_ID}/environments`, () =>
        HttpResponse.json({ data: [{ id: 'env-1', project_id: SUITE_PROJECT_ID, name: 'Storefront Dev', is_active: true, created_at: '', updated_at: '' }] }),
      ),
    )
    useUIStore.setState({ activeEnvironmentId: 'env-1' })

    renderWithProviders(<ScenarioRunView suite={mockScenarioSuites[0]} />)
    await waitFor(() => expect(screen.getByText(/storefront dev/i)).toBeInTheDocument())
  })

  it("copies a thread's bug report with the Workflow and environment names (UX-workflow-step-bug-report)", async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/${SUITE_PROJECT_ID}/environments`, () =>
        HttpResponse.json({ data: [{ id: 'env-1', project_id: SUITE_PROJECT_ID, name: 'Storefront Dev', is_active: true, created_at: '', updated_at: '' }] }),
      ),
      http.post(STEP_URL, () => HttpResponse.json({ ok: true }, { status: 201 })),
    )
    useUIStore.setState({ activeEnvironmentId: 'env-1' })

    renderWithProviders(<ScenarioRunView suite={{ ...mockScenarioSuites[0], thread_count: 1 }} />)
    await waitFor(() => expect(screen.getByText(/storefront dev/i)).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: /^run$/i }))
    await user.click(await screen.findByRole('button', { name: /^Thread 1: 201/ }))
    await user.click(screen.getByRole('button', { name: 'Copy bug report' }))

    const report = await navigator.clipboard.readText()
    expect(report).toContain('**Workflow:** Coupon Race')
    expect(report).toContain('**Environment:** Storefront Dev')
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

    renderWithProviders(<ScenarioRunView suite={suiteWithAssertions} />)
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

    renderWithProviders(<ScenarioRunView suite={suiteWithAssertions} />)
    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))

    await waitFor(() => expect(screen.getByText('assertions failed')).toBeInTheDocument())
  })

  it('shows a run-error badge when a thread never reaches a real response', async () => {
    server.use(http.post(STEP_URL, () => HttpResponse.error()))

    const singleThreadSuite = { ...mockScenarioSuites[0], thread_count: 1 }
    renderWithProviders(<ScenarioRunView suite={singleThreadSuite} />)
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

    renderWithProviders(<ScenarioRunView suite={suite} />)
    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))

    // The count/pluralization render as separate JSX text nodes within the same badge
    // <span> — match on its aggregate textContent rather than a single node's own text.
    await waitFor(() => {
      // Matched by content, not just class — the "No environment active" header note shares the amber tint.
      const badge = [...document.querySelectorAll('span.text-amber-700')].find((el) => el.textContent?.startsWith('run error'))
      expect(badge?.textContent).toBe('run error · 1 step assertions also failed')
    })
  })

  it('moves focus to the first failing step when First failure is clicked', async () => {
    server.use(http.post(STEP_URL, () => HttpResponse.json({ ok: true }, { status: 201 })))

    const suite = {
      ...mockScenarioSuites[0],
      thread_count: 1,
      steps: [
        {
          ...mockScenarioSuites[0].steps[0],
          id: 'step-pass',
          label: 'Pass',
          assertions: { perThread: [{ type: 'status' as const, operator: 'eq' as const, expected: 201 }] },
        },
        {
          ...mockScenarioSuites[0].steps[0],
          id: 'step-fail',
          label: 'Fail',
          assertions: { perThread: [{ type: 'status' as const, operator: 'eq' as const, expected: 999 }] },
        },
      ],
    }

    renderWithProviders(<ScenarioRunView suite={suite} />)
    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))

    await waitFor(() => expect(screen.getByRole('button', { name: /First failure/ })).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: /First failure/ }))

    await waitFor(() => {
      const active = document.activeElement as HTMLElement | null
      expect(active).not.toBeNull()
      expect(active?.getAttribute('data-run-failure')).toBe('true')
      expect(active?.textContent).toContain('Fail')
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

    renderWithProviders(<ScenarioRunView suite={unresolvedSuite} />)
    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))

    await waitFor(() => expect(screen.getByText(/run blocked/i)).toBeInTheDocument())
    // Printed as written, like the pre-flight warning: {{raceBaseUrl}}, not a bare raceBaseUrl.
    expect(screen.getByText('{{raceBaseUrl}}')).toBeInTheDocument()
    expect(dispatchCount).toBe(0)
    expect(screen.queryByText(/^201 ·/)).not.toBeInTheDocument()
  })

  it('clears the blocked banner reactively once the variable resolves, without requiring another Run click (Phase 6.2 stale-banner regression)', async () => {
    const unresolvedSuite = {
      ...mockScenarioSuites[0],
      steps: [{ ...mockScenarioSuites[0].steps[0], url: `${STEP_URL}?base={{raceBaseUrl}}` }],
    }

    const { queryClient } = renderWithProviders(<ScenarioRunView suite={unresolvedSuite} />)
    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))
    await waitFor(() => expect(screen.getByText(/run blocked/i)).toBeInTheDocument())

    // Saved from elsewhere (e.g. the Variables panel) — the global list refetches.
    setMockGlobalVariables([{ key: 'raceBaseUrl', value: 'https://api.example.com' }])
    await act(() => queryClient.invalidateQueries({ queryKey: globalVariableQueryKey }))

    // No second Run click needed — the stale-banner bug this regression guards against
    // required re-clicking Run to see the fix reflected at all.
    await waitFor(() => expect(screen.queryByText(/run blocked/i)).not.toBeInTheDocument())
  })

  it('clicking an unresolved variable in the blocking banner opens the Variables panel focused on that key, scoped to the suite\'s own project (Phase 6.2 impeccable critique)', async () => {
    const unresolvedSuite = {
      ...mockScenarioSuites[0],
      steps: [{ ...mockScenarioSuites[0].steps[0], url: `${STEP_URL}?base={{raceBaseUrl}}` }],
    }
    // The sidebar's currently-selected project is deliberately a *different* project here —
    // live-found during an /impeccable polish pass: without passing the suite's own
    // project_id through, the panel opened wherever the sidebar happened to be pointed,
    // not necessarily where this suite's variables actually live.
    useUIStore.setState({ selectedProjectId: 'some-unrelated-project' })

    renderWithProviders(<ScenarioRunView suite={unresolvedSuite} />)
    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))
    await waitFor(() => expect(screen.getByText(/run blocked/i)).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { name: '{{raceBaseUrl}}' }))

    expect(useUIStore.getState().globalVariablesPanelOpen).toBe(true)
    expect(useUIStore.getState().globalVariablesPanelTab).toBe('project')
    expect(useUIStore.getState().pendingVariableKeyToFocus).toBe('raceBaseUrl')
    expect(useUIStore.getState().selectedProjectId).toBe(unresolvedSuite.project_id)
  })

  it('names an unresolved variable with its braces in the banner button\'s tooltip', async () => {
    const unresolvedSuite = {
      ...mockScenarioSuites[0],
      steps: [{ ...mockScenarioSuites[0].steps[0], url: `${STEP_URL}?base={{raceBaseUrl}}` }],
    }
    renderWithProviders(<ScenarioRunView suite={unresolvedSuite} />)
    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))
    await waitFor(() => expect(screen.getByText(/run blocked/i)).toBeInTheDocument())
    expect(screen.getByRole('button', { name: '{{raceBaseUrl}}' })).toHaveAttribute(
      'title',
      'Open the Variables panel to define {{raceBaseUrl}}',
    )
  })

  it('clicking an unresolved path param in the blocking banner opens the Edit tab, where its value is set', async () => {
    const pathParamSuite = {
      ...mockScenarioSuites[0],
      steps: [{ ...mockScenarioSuites[0].steps[0], url: `${STEP_URL}/:couponId`, path_params: { couponId: '' } }],
    }

    renderWithProviders(<ScenarioRunView suite={pathParamSuite} />)
    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))
    await waitFor(() => expect(screen.getByText(/run blocked/i)).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { name: ':couponId' }))

    expect(useUIStore.getState().activeScenarioTabViewMode[pathParamSuite.id]).toBe('edit')
  })

  it('hides the step plan once a run is showing results, and announces the finished outcome', async () => {
    server.use(http.post(STEP_URL, () => HttpResponse.json({ ok: true }, { status: 201 })))
    renderWithProviders(<ScenarioRunView suite={mockScenarioSuites[0]} />)
    expect(screen.getByRole('list', { name: 'Step plan' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))

    await waitFor(() => expect(screen.getByText('Run finished: no assertions checked')).toBeInTheDocument())
    expect(screen.queryByRole('list', { name: 'Step plan' })).not.toBeInTheDocument()
  })

  it('Clear button dismisses the blocked banner back to the empty state', async () => {
    const unresolvedSuite = {
      ...mockScenarioSuites[0],
      steps: [{ ...mockScenarioSuites[0].steps[0], url: `${STEP_URL}?base={{raceBaseUrl}}` }],
    }

    renderWithProviders(<ScenarioRunView suite={unresolvedSuite} />)
    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))
    await waitFor(() => expect(screen.getByText(/run blocked/i)).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { name: /clear/i }))
    expect(screen.getByText(/run will be blocked until this resolves/i)).toBeInTheDocument()
  })

  it("shows a pre-flight block's own reason, such as a failed OAuth 2.0 token request", () => {
    renderWithProviders(<ScenarioRunView suite={mockScenarioSuites[0]} />)

    act(() => {
      useScenarioRunStore.getState().blockRun(mockScenarioSuites[0].id, [], 'the OAuth 2.0 token request failed: Token request failed (401)')
    })

    expect(screen.getByText('Run blocked — the OAuth 2.0 token request failed: Token request failed (401). No requests were sent.')).toBeInTheDocument()
    expect(screen.queryByText(/Click Run to fire/)).not.toBeInTheDocument()
  })

  // ── Skip a step (UX-workflow-postman-runner-parity) ───────────

  it('greys a skipped step in the plan, leaves it out of the totals and never sends it', async () => {
    let calls = 0
    server.use(http.post(STEP_URL, () => { calls++; return HttpResponse.json({ ok: true }, { status: 201 }) }))
    const suite = {
      ...mockScenarioSuites[0],
      steps: [
        { ...mockScenarioSuites[0].steps[0], id: 'step-a', label: 'Seed cart', enabled: false, thread_count: 1 },
        { ...mockScenarioSuites[0].steps[0], id: 'step-b', label: 'Checkout', thread_count: 2 },
      ],
    }
    renderWithProviders(<ScenarioRunView suite={suite} />)

    expect(screen.getByText('2 steps · 1 skipped · 2 requests · peak 2 threads')).toBeInTheDocument()
    const plan = screen.getByRole('list', { name: 'Step plan' })
    expect(within(plan).getByText('Seed cart')).toHaveClass('line-through')
    expect(within(plan).getByText('skipped')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))
    await waitFor(() => expect(screen.getAllByText(/^201 ·/)).toHaveLength(2))
    expect(calls).toBe(2)
    expect(screen.queryByText(/Seed cart/)).not.toBeInTheDocument()
  })

  it('disables Run and points at Edit when every step is skipped', () => {
    const suite = { ...mockScenarioSuites[0], steps: [{ ...mockScenarioSuites[0].steps[0], enabled: false }] }
    renderWithProviders(<ScenarioRunView suite={suite} />)

    expect(screen.getByRole('button', { name: /^run$/i })).toBeDisabled()
    expect(screen.getByText('Every step is skipped, so Run has nothing to send. Turn a step back on in Edit.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Edit steps' }))
    expect(useUIStore.getState().activeScenarioTabViewMode[suite.id]).toBe('edit')
  })

  it('says when a value is unresolved because the only step that sets it is skipped', () => {
    const suite = {
      ...mockScenarioSuites[0],
      steps: [
        { ...mockScenarioSuites[0].steps[0], id: 'step-a', label: 'Create cart', enabled: false, extract: [{ jsonPath: 'data.id', variableKey: 'cartId' }] },
        { ...mockScenarioSuites[0].steps[0], id: 'step-b', label: 'Checkout', url: `${STEP_URL}?cart={{cartId}}` },
      ],
    }
    renderWithProviders(<ScenarioRunView suite={suite} />)

    expect(screen.getByText(/is set only by skipped step 1 \(Create cart\)\./)).toBeInTheDocument()
  })

  // ── Login Token Automation (UX-workflow-login-automation-ignored) ───────────

  describe('when every thread of a step gets a 401', () => {
    const LOGIN_URL = 'https://api.example.com/login'
    const tokenSuite = {
      ...mockScenarioSuites[0],
      steps: [
        { ...mockScenarioSuites[0].steps[0], auth_type: 'bearer' as const, auth_config: { type: 'bearer' as const, token: '{{access_token}}' } },
      ],
    }

    function mockEnvironment(withAutomation: boolean) {
      let loginCalls = 0
      server.use(
        http.get(`${API}/projects/${SUITE_PROJECT_ID}/environments`, () =>
          HttpResponse.json({ data: [{ id: 'env-1', project_id: SUITE_PROJECT_ID, name: 'Staging', is_active: true, created_at: '', updated_at: '' }] }),
        ),
        http.get(`${API}/environments/env-1/variables`, () =>
          HttpResponse.json({ data: [{ id: 'ev-token', environment_id: 'env-1', key: 'access_token', value: 'expired-token-1', created_at: '', updated_at: '' }] }),
        ),
        http.put(`${API}/environment-variables/:id`, async ({ request }) => {
          const body = (await request.json()) as { value: string }
          return HttpResponse.json({ data: { id: 'ev-token', environment_id: 'env-1', key: 'access_token', value: body.value, created_at: '', updated_at: '' } })
        }),
        http.get(`${API}/projects/${SUITE_PROJECT_ID}/endpoints`, () =>
          HttpResponse.json({
            data: [{
              id: 'endpoint-login', project_id: SUITE_PROJECT_ID, folder_id: null, order: 0, resource_id: null, request_schema_id: null,
              method: 'POST', path: LOGIN_URL, name: 'Login', description: null, auth_type: 'none', auth_config: null,
              query_params: null, headers: null, body: null, body_mode: null, path_params: null, created_at: '', updated_at: '',
            }],
          }),
        ),
        authAreasHandler(SUITE_PROJECT_ID, [makeAuthArea(SUITE_PROJECT_ID, {
          logins: [makeAuthLogin(SUITE_PROJECT_ID, {
            login_endpoint_id: withAutomation ? 'endpoint-login' : null, token_path: withAutomation ? 'token' : null,
            username: 'alice', password: 'secret', token_variable_key: 'access_token',
          })],
        })]),
        http.post(LOGIN_URL, () => { loginCalls++; return HttpResponse.json({ token: 'new-token-123' }) }),
        http.get(`${API}/projects/${SUITE_PROJECT_ID}/default-headers`, () => HttpResponse.json({ data: [] })),
      )
      useUIStore.setState({ activeEnvironmentId: 'env-1' })
      return { loginCalls: () => loginCalls }
    }

    it('offers Refresh token with Login Token Automation, and refreshing re-runs nothing', async () => {
      const login = mockEnvironment(true)
      let stepCalls = 0
      server.use(http.post(STEP_URL, () => { stepCalls++; return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 }) }))

      const { queryClient } = renderWithProviders(<ScenarioRunView suite={tokenSuite} />)
      await waitFor(() => expect(queryClient.getQueryData(environmentVariableQueryKey('env-1'))).toBeDefined())
      await waitFor(() => expect(queryClient.getQueryData(authAreasQueryKey(SUITE_PROJECT_ID))).toBeDefined())
      await screen.findByText(/Click Run to fire/)
      fireEvent.click(screen.getByRole('button', { name: /^run$/i }))

      await screen.findAllByText('The token was rejected. Refresh it with Login Token Automation, then run again.')
      // The live region is filled after it mounts, so screen readers announce it (A11Y-07).
      await waitFor(() =>
        expect(screen.getAllByRole('status').some((el) => el.textContent?.startsWith('The token was rejected.'))).toBe(true),
      )
      expect(stepCalls).toBe(5)
      fireEvent.click(screen.getByRole('button', { name: 'Refresh token' }))

      await waitFor(() =>
        expect(screen.getAllByRole('status').some((el) => el.textContent === 'Token refreshed. Run again to use it.')).toBe(true),
      )
      expect(screen.getAllByText('Token refreshed. Run again to use it.')).toHaveLength(2)
      expect(login.loginCalls()).toBe(1)
      expect(stepCalls).toBe(5)
    })

    it('offers nothing to refresh without Login Token Automation', async () => {
      mockEnvironment(false)
      server.use(http.post(STEP_URL, () => HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })))

      const { queryClient } = renderWithProviders(<ScenarioRunView suite={tokenSuite} />)
      await waitFor(() => expect(queryClient.getQueryData(environmentVariableQueryKey('env-1'))).toBeDefined())
      await waitFor(() => expect(queryClient.getQueryData(authAreasQueryKey(SUITE_PROJECT_ID))).toBeDefined())
      await screen.findByText(/Click Run to fire/)
      fireEvent.click(screen.getByRole('button', { name: /^run$/i }))

      await waitFor(() => expect(screen.getAllByText(/^401 ·/)).toHaveLength(5))
      expect(screen.queryByRole('button', { name: 'Refresh token' })).not.toBeInTheDocument()
    })
  })

  // ── Production environment confirmation (UX-env-prod-send-unguarded) ───────────

  describe('on a production-like environment', () => {
    const suite = mockScenarioSuites[0]
    const stepId = suite.steps[0].id

    async function renderOnProduction() {
      server.use(
        http.get(`${API}/projects/${SUITE_PROJECT_ID}/environments`, () =>
          HttpResponse.json({ data: [{ id: 'env-prod', project_id: SUITE_PROJECT_ID, name: 'Production', is_active: true, created_at: '', updated_at: '' }] }),
        ),
      )
      useUIStore.setState({ activeEnvironmentId: 'env-prod' })
      const rendered = renderWithProviders(<ScenarioRunView suite={suite} />)
      await waitFor(() => expect(rendered.queryClient.getQueryData(environmentListQueryKey(SUITE_PROJECT_ID))).toBeDefined())
      return rendered
    }

    it('asks before Run, fires nothing on Cancel, and runs on confirm — once per login session', async () => {
      let callCount = 0
      server.use(http.post(STEP_URL, () => { callCount++; return HttpResponse.json({ ok: true }, { status: 201 }) }))
      await renderOnProduction()

      fireEvent.click(screen.getByRole('button', { name: /^run$/i }))
      const dialog = await screen.findByRole('dialog', { name: 'Run on a production environment?' })
      expect(dialog).toHaveTextContent('\u201cProduction\u201d looks like production. This workflow sends every step\u2019s requests there')
      fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      expect(callCount).toBe(0)

      fireEvent.click(screen.getByRole('button', { name: /^run$/i }))
      fireEvent.click(await screen.findByRole('button', { name: 'Run on production' }))
      await waitFor(() => expect(callCount).toBe(5))
      await waitFor(() => expect(screen.getByRole('button', { name: /^run$/i })).toBeInTheDocument())

      // Confirmed for this login session: the next Run goes straight through.
      fireEvent.click(screen.getByRole('button', { name: /^run$/i }))
      await waitFor(() => expect(callCount).toBe(10))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('asks before a Run started by the run shortcut', async () => {
      let callCount = 0
      server.use(http.post(STEP_URL, () => { callCount++; return HttpResponse.json({ ok: true }, { status: 201 }) }))
      await renderOnProduction()

      act(() => useUIStore.setState({ runScenarioSuiteTargetId: suite.id, runActiveScenarioSuiteTrigger: 1 }))
      fireEvent.click(await screen.findByRole('button', { name: 'Run on production' }))
      await waitFor(() => expect(callCount).toBe(5))
    })

    it('asks before re-running failed steps from History', async () => {
      let callCount = 0
      server.use(
        http.post(STEP_URL, () => { callCount++; return HttpResponse.json({ ok: true }, { status: 201 }) }),
        http.get(`${API}/scenario-suites/:suiteId/runs`, () =>
          HttpResponse.json({
            data: [{
              id: 'run-1',
              scenario_suite_id: suite.id,
              created_by: mockUser.id,
              passed: false,
              started_at: '2026-08-04T10:00:00.000000Z',
              finished_at: '2026-08-04T10:00:01.000000Z',
              steps: [{
                stepId,
                label: 'Redeem Coupon',
                blocking: true,
                threads: [{ threadIndex: 0, status: 'success', responseStatus: 409, durationMs: 42, responseBody: null, firedAtMs: 100 }],
                assertionResults: { perThread: [[{ pass: false, label: 'status eq 201' }]], batch: [] },
              }],
              thread_variables: {},
              created_at: '2026-08-04T10:00:01.000000Z',
            }],
          }),
        ),
      )
      await renderOnProduction()

      await waitFor(() => expect(screen.getByText('assertions failed')).toBeInTheDocument())
      fireEvent.click(screen.getByRole('button', { expanded: false }))
      fireEvent.click(screen.getByRole('button', { name: /re-run failed step/i }))
      const dialog = await screen.findByRole('dialog', { name: 'Run on a production environment?' })
      expect(callCount).toBe(0)
      fireEvent.click(within(dialog).getByRole('button', { name: 'Run on production' }))
      await waitFor(() => expect(callCount).toBe(5))
    })

    it("doesn't ask before a re-run that unresolved values block, since it sends nothing", async () => {
      const blockedSuite = { ...suite, steps: [{ ...suite.steps[0], url: 'https://api.example.com/{{missingHost}}/redeem' }] }
      server.use(
        http.get(`${API}/projects/${SUITE_PROJECT_ID}/environments`, () =>
          HttpResponse.json({ data: [{ id: 'env-prod', project_id: SUITE_PROJECT_ID, name: 'Production', is_active: true, created_at: '', updated_at: '' }] }),
        ),
        http.get(`${API}/scenario-suites/:suiteId/runs`, () =>
          HttpResponse.json({
            data: [{
              id: 'run-1',
              scenario_suite_id: suite.id,
              created_by: mockUser.id,
              passed: false,
              started_at: '2026-08-04T10:00:00.000000Z',
              finished_at: '2026-08-04T10:00:01.000000Z',
              steps: [{
                stepId,
                label: 'Redeem Coupon',
                blocking: true,
                threads: [{ threadIndex: 0, status: 'success', responseStatus: 409, durationMs: 42, responseBody: null, firedAtMs: 100 }],
                assertionResults: { perThread: [[{ pass: false, label: 'status eq 201' }]], batch: [] },
              }],
              thread_variables: {},
              created_at: '2026-08-04T10:00:01.000000Z',
            }],
          }),
        ),
      )
      useUIStore.setState({ activeEnvironmentId: 'env-prod' })
      const { queryClient } = renderWithProviders(<ScenarioRunView suite={blockedSuite} />)
      await waitFor(() => expect(queryClient.getQueryData(environmentListQueryKey(SUITE_PROJECT_ID))).toBeDefined())

      await waitFor(() => expect(screen.getByText('assertions failed')).toBeInTheDocument())
      fireEvent.click(screen.getByRole('button', { expanded: false }))
      fireEvent.click(screen.getByRole('button', { name: /re-run failed step/i }))

      await waitFor(() => expect(useScenarioRunStore.getState().runs[suite.id]?.status).toBe('blocked'))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(useUIStore.getState().productionRunConfirmed).toBe(false)
    })
  })
})

describe('ScenarioRunView thread dots while the rules are still being judged', () => {
  const suite = {
    ...mockScenarioSuites[0],
    thread_count: 2,
    steps: [
      {
        ...mockScenarioSuites[0].steps[0],
        assertions: { perThread: [{ type: 'status' as const, operator: 'eq' as const, expected: 201 }] },
      },
    ],
  }
  const stepId = suite.steps[0].id
  const threads = [
    { threadIndex: 0, status: 'error' as const, responseStatus: 409, durationMs: 40, responseBody: null, firedAtMs: 100 },
    { threadIndex: 1, status: 'error' as const, responseStatus: 409, durationMs: 41, responseBody: null, firedAtMs: 100 },
  ]

  function seedRun(status: 'running' | 'done') {
    useScenarioRunStore.setState({
      runs: {
        [suite.id]: {
          status,
          steps: [{ stepId, label: 'Redeem Coupon', blocking: true, threads }],
          threadVariables: {},
        },
      },
    })
  }

  function threadDots() {
    return screen
      .getAllByRole('button')
      .filter((b) => /^Thread \d/.test(b.getAttribute('aria-label') ?? ''))
      .map((b) => b.querySelector('span.rounded-full')!)
  }

  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetScenarioRunStore()
  })

  it('keeps finished threads grey in a running run until the step\'s rules are judged', () => {
    seedRun('running')
    renderWithProviders(<ScenarioRunView suite={suite} />)

    const dots = threadDots()
    expect(dots).toHaveLength(2)
    for (const dot of dots) {
      expect(dot.className).toContain('bg-muted-foreground')
      expect(dot.className).not.toContain('bg-red-500')
    }
  })

  it('shows the plain HTTP-status colour in a finished run even though the step has rules and no judgement', () => {
    seedRun('done')
    renderWithProviders(<ScenarioRunView suite={suite} />)

    const dots = threadDots()
    expect(dots).toHaveLength(2)
    for (const dot of dots) {
      expect(dot.className).toContain('bg-red-500')
      expect(dot.className).not.toContain('bg-muted-foreground')
    }
  })

  it('wires planFromStep so a History step can re-run the Workflow from itself onward', async () => {
    let callCount = 0
    server.use(
      http.post(STEP_URL, () => { callCount++; return HttpResponse.json({ ok: true }, { status: 201 }) }),
      http.get(`${API}/scenario-suites/:suiteId/runs`, () =>
        HttpResponse.json({
          data: [{
            id: 'run-1',
            scenario_suite_id: mockScenarioSuites[0].id,
            created_by: mockUser.id,
            passed: true,
            started_at: '2026-08-04T10:00:00.000000Z',
            finished_at: '2026-08-04T10:00:01.000000Z',
            steps: [{
              stepId: mockScenarioSuites[0].steps[0].id,
              label: 'Redeem Coupon',
              blocking: true,
              threads: [{ threadIndex: 0, status: 'success', responseStatus: 201, durationMs: 42, responseBody: null, firedAtMs: 100 }],
              assertionResults: { perThread: [[{ pass: true, label: 'status eq 201' }]], batch: [] },
            }],
            thread_variables: {},
            created_at: '2026-08-04T10:00:01.000000Z',
          }],
        }),
      ),
    )
    renderWithProviders(<ScenarioRunView suite={mockScenarioSuites[0]} />)
    await waitFor(() => expect(screen.getByText('passed')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { expanded: false }))
    fireEvent.click(screen.getByRole('button', { name: 'Run from step 1 onward' }))
    await waitFor(() => expect(callCount).toBeGreaterThan(0))
  })
})
