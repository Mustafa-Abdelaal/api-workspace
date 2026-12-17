import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { screen, waitFor, fireEvent } from '@testing-library/react'
import { delay, http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { resetScenarioRunStore } from '@/stores/scenarioRunStore'
import { mockUser, mockScenarioSuites, authAreasHandler, makeAuthArea, makeAuthLogin } from '@/test/handlers'
import { environmentListQueryKey, environmentVariableQueryKey } from '@/features/variables/queries/useEnvironments'
import { authAreasQueryKey } from '@/features/projects/queries/useAuthAreas'
import { ScenarioRunView } from './ScenarioRunView'

const API = 'http://localhost:8000/api'
const STEP_URL = 'https://api.example.com/coupons/redeem'

type Suite = (typeof mockScenarioSuites)[number]

const FIRST_STEP = mockScenarioSuites[0].steps[0]
const REDACTED_SUITE: Suite = {
  ...mockScenarioSuites[0],
  steps: [{ ...FIRST_STEP, body: { password: '[redacted]' } }],
}

function failedRunFor(suite: Suite) {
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

/** Renders the Run view with the failed run's History row open, and returns its re-run button. */
async function openFailedRun(suite: Suite, onSend: () => void) {
  server.use(
    http.get(`${API}/scenario-suites/:suiteId/runs`, () => HttpResponse.json({ data: [failedRunFor(suite)] })),
    http.post(STEP_URL, () => {
      onSend()
      return HttpResponse.json({ ok: true }, { status: 201 })
    }),
  )
  const { queryClient } = renderWithProviders(<ScenarioRunView suite={suite} />)
  await waitFor(() => expect(screen.getByRole('button', { expanded: false })).toBeInTheDocument())
  fireEvent.click(screen.getByRole('button', { expanded: false }))
  const reRun = screen.getByRole('button', { name: /Re-run failed step$/ })
  // Opening the row scrolls the row itself into view; only what the re-run scrolls counts.
  scrolled = []
  return { reRun, queryClient }
}

/** Every element `scrollIntoView` was called on. */
let scrolled: HTMLElement[] = []

describe('ScenarioRunView brings a re-run’s notice into view (UX-workflow-run-note-into-view)', () => {
  let scrollSpy: { mockRestore: () => void }

  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetScenarioRunStore()
    scrolled = []
    scrollSpy = vi.spyOn(window.HTMLElement.prototype, 'scrollIntoView').mockImplementation(function (this: HTMLElement) {
      scrolled.push(this)
    })
  })

  afterEach(() => scrollSpy.mockRestore())

  it('scrolls the pause note into view after a History re-run, and again on a second click', async () => {
    let sent = 0
    const { reRun } = await openFailedRun(REDACTED_SUITE, () => sent++)
    fireEvent.click(reRun)

    const note = await screen.findByRole('alert')
    expect(scrolled).toEqual([note])

    scrolled = []
    fireEvent.click(reRun)
    expect(scrolled).toEqual([note])
    expect(sent).toBe(0)
  })

  it('scrolls the blocked banner into view after a History re-run', async () => {
    let sent = 0
    const suite: Suite = { ...mockScenarioSuites[0], steps: [{ ...FIRST_STEP, headers: { 'X-Trace': '{{missingVar}}' } }] }
    const { reRun } = await openFailedRun(suite, () => sent++)
    fireEvent.click(reRun)

    const banner = (await screen.findByText(/Run blocked/)).parentElement
    expect(scrolled).toEqual([banner])
    expect(sent).toBe(0)
  })

  it('scrolls the banner into view when a failed login blocks a History re-run', async () => {
    const projectId = mockScenarioSuites[0].project_id
    const loginUrl = 'https://api.example.com/login'
    server.use(
      http.get(`${API}/projects/${projectId}/environments`, () =>
        HttpResponse.json({ data: [{ id: 'env-1', project_id: projectId, name: 'Staging', is_active: true, created_at: '', updated_at: '' }] }),
      ),
      http.get(`${API}/environments/env-1/variables`, () =>
        HttpResponse.json({ data: [{ id: 'ev-token', environment_id: 'env-1', key: 'access_token', value: '', created_at: '', updated_at: '' }] }),
      ),
      http.get(`${API}/projects/${projectId}/endpoints`, () =>
        HttpResponse.json({
          data: [{
            id: 'endpoint-login', project_id: projectId, folder_id: null, order: 0, resource_id: null, request_schema_id: null,
            method: 'POST', path: loginUrl, name: 'Login', description: null, auth_type: 'none', auth_config: null,
            query_params: null, headers: null, body: null, body_mode: null, path_params: null, created_at: '', updated_at: '',
          }],
        }),
      ),
      authAreasHandler(projectId, [makeAuthArea(projectId, {
        logins: [makeAuthLogin(projectId, {
          login_endpoint_id: 'endpoint-login', token_path: 'token', username: 'alice', password: 'secret', token_variable_key: 'access_token',
        })],
      })]),
      // The login fails renders after the click, so the banner shows up late.
      http.post(loginUrl, async () => {
        await delay(50)
        return HttpResponse.json({ message: 'bad credentials' }, { status: 422 })
      }),
      http.get(`${API}/projects/${projectId}/default-headers`, () => HttpResponse.json({ data: [] })),
    )
    useUIStore.setState({ activeEnvironmentId: 'env-1' })
    const suite: Suite = {
      ...mockScenarioSuites[0],
      steps: [{ ...FIRST_STEP, auth_type: 'bearer', auth_config: { type: 'bearer', token: '{{access_token}}' } }],
    }
    let sent = 0
    const { reRun, queryClient } = await openFailedRun(suite, () => sent++)
    await waitFor(() => expect(queryClient.getQueryData(environmentVariableQueryKey('env-1'))).toBeDefined())
    await waitFor(() => expect(queryClient.getQueryData(authAreasQueryKey(projectId))).toBeDefined())
    fireEvent.click(reRun)

    const banner = (await screen.findByText(/Run blocked — Login Token Automation couldn't get a token/)).parentElement
    expect(scrolled).toEqual([banner])
    expect(sent).toBe(0)
  })

  it('does not scroll when the Run button pauses', async () => {
    renderWithProviders(<ScenarioRunView suite={REDACTED_SUITE} />)
    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))

    await screen.findByRole('alert')
    expect(scrolled).toEqual([])
  })

  it('does not scroll to a banner left by an earlier run when the re-run goes through', async () => {
    server.use(
      http.get(`${API}/projects/${mockScenarioSuites[0].project_id}/environments`, () =>
        HttpResponse.json({ data: [{ id: 'env-prod', project_id: mockScenarioSuites[0].project_id, name: 'Production', is_active: true, created_at: '', updated_at: '' }] }),
      ),
    )
    useUIStore.setState({ activeEnvironmentId: 'env-prod' })
    // Run is blocked by the second step; the re-run sends only the failed first one.
    const suite: Suite = {
      ...mockScenarioSuites[0],
      steps: [FIRST_STEP, { ...FIRST_STEP, id: 'step-blocked', label: 'Blocked', headers: { 'X-Trace': '{{missingVar}}' } }],
    }
    let sent = 0
    const { reRun, queryClient } = await openFailedRun(suite, () => sent++)
    await waitFor(() => expect(queryClient.getQueryData(environmentListQueryKey(suite.project_id))).toBeDefined())
    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))
    await screen.findByText(/Run blocked/)

    // The production confirmation renders the view again while that banner is still up.
    fireEvent.click(reRun)
    fireEvent.click(await screen.findByRole('button', { name: 'Run on production' }))

    await waitFor(() => expect(sent).toBe(5))
    expect(screen.queryByText(/Run blocked/)).not.toBeInTheDocument()
    expect(scrolled).toEqual([])
  })
})
