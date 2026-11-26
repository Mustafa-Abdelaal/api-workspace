import { beforeEach, describe, it, expect } from 'vitest'
import { screen, waitFor, within, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { resetUIStore } from '@/lib/store'
import { resetScenarioRunStore, useScenarioRunStore } from '@/stores/scenarioRunStore'
import { mockUser, mockScenarioSuites, authAreasHandler, makeAuthArea, makeAuthLogin } from '@/test/handlers'
import { authAreasQueryKey } from '@/features/projects/queries/useAuthAreas'
import { ScenarioRunView } from './ScenarioRunView'

const API = 'http://localhost:8000/api'
const STEP_URL = 'https://api.example.com/coupons/redeem'
const SUITE_PROJECT_ID = mockScenarioSuites[0].project_id

const seller = makeAuthLogin(SUITE_PROJECT_ID, {
  id: 'login-seller', name: 'Seller', auth_type: 'bearer',
  auth_config: { type: 'bearer', token: 'seller-token' }, login_endpoint_id: null,
})
const buyer = makeAuthLogin(SUITE_PROJECT_ID, {
  id: 'login-buyer', name: 'Buyer', position: 1, auth_type: 'bearer',
  auth_config: { type: 'bearer', token: 'buyer-token' }, login_endpoint_id: null,
})

const landlord = makeAuthLogin(SUITE_PROJECT_ID, {
  id: 'login-landlord', name: 'Landlord', auth_area_id: 'area-landlord', auth_type: 'bearer',
  auth_config: { type: 'bearer', token: 'landlord-token' }, login_endpoint_id: null,
})

/** The default area (Seller, Buyer) plus a Landlord API area covering `ep-landlord`. */
function twoAreasHandler() {
  return authAreasHandler(SUITE_PROJECT_ID, [
    makeAuthArea(SUITE_PROJECT_ID, { logins: [seller, buyer] }),
    makeAuthArea(SUITE_PROJECT_ID, {
      id: 'area-landlord', name: 'Landlord API', is_default: false, position: 1,
      endpoint_ids: ['ep-landlord'], logins: [landlord],
    }),
  ])
}

/** Step A Inherit on the landlord endpoint, Step B Inherit with no endpoint (the default area), no own picks. */
function makeTwoAreaSuite() {
  return makeSuite({
    steps: [
      { ...mockScenarioSuites[0].steps[0], id: 'step-a', label: 'Step A', endpoint_id: 'ep-landlord', auth_type: 'inherit' as const, auth_login_id: null },
      { ...mockScenarioSuites[0].steps[0], id: 'step-b', label: 'Step B', endpoint_id: null, auth_type: 'inherit' as const, auth_login_id: null },
    ],
  })
}

function makeSuite(overrides: Partial<typeof mockScenarioSuites[0]> = {}) {
  return {
    ...mockScenarioSuites[0],
    thread_count: 1,
    steps: [
      { ...mockScenarioSuites[0].steps[0], id: 'step-a', label: 'Step A', auth_type: 'inherit' as const, auth_login_id: null },
      { ...mockScenarioSuites[0].steps[0], id: 'step-b', label: 'Step B', auth_type: 'inherit' as const, auth_login_id: 'login-seller' },
    ],
    ...overrides,
  }
}

describe('ScenarioRunView run as', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetScenarioRunStore()
  })

  it('shows the menu only with more than one login', async () => {
    // one login
    server.use(authAreasHandler(SUITE_PROJECT_ID, [makeAuthArea(SUITE_PROJECT_ID, { logins: [seller] })]))
    const { unmount } = renderWithProviders(<ScenarioRunView suite={makeSuite()} />)
    expect(screen.queryByRole('button', { name: /^run as$/i })).not.toBeInTheDocument()
    unmount()

    server.use(authAreasHandler(SUITE_PROJECT_ID, [makeAuthArea(SUITE_PROJECT_ID, { logins: [seller, buyer] })]))
    renderWithProviders(<ScenarioRunView suite={makeSuite()} />)
    await waitFor(() => expect(screen.getByRole('button', { name: /^run as$/i })).toBeInTheDocument())
  })

  it('a one-off pick sends that login on an Inherit step with no pick of its own and records it', async () => {
    const authHeaders: string[] = []
    server.use(
      authAreasHandler(SUITE_PROJECT_ID, [makeAuthArea(SUITE_PROJECT_ID, { logins: [seller, buyer] })]),
      http.post(STEP_URL, ({ request }) => {
        authHeaders.push(request.headers.get('Authorization') ?? '')
        return HttpResponse.json({ ok: true }, { status: 201 })
      }),
    )

    const suite = makeSuite()
    const user = userEvent.setup()
    renderWithProviders(<ScenarioRunView suite={suite} />)

    await waitFor(() => expect(screen.getByRole('button', { name: /^run as$/i })).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: /^run as$/i }))
    await user.click(await screen.findByRole('menuitemradio', { name: 'Buyer' }))

    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))

    await waitFor(() => expect(authHeaders.length).toBe(2))
    expect(authHeaders[0]).toBe('Bearer buyer-token')
    expect(authHeaders[1]).toBe('Bearer seller-token')

    const run = useScenarioRunStore.getState().runs[suite.id]
    expect(run?.steps[0].loginName).toBe('Buyer')
  })

  it('leaves the saved Workflow unchanged', async () => {
    let putCalled = false
    server.use(
      authAreasHandler(SUITE_PROJECT_ID, [makeAuthArea(SUITE_PROJECT_ID, { logins: [seller, buyer] })]),
      http.post(STEP_URL, () => HttpResponse.json({ ok: true }, { status: 201 })),
      http.put(`${API}/scenario-suites/:id`, () => { putCalled = true; return HttpResponse.json({ data: {} }) }),
      http.patch(`${API}/scenario-suites/:id`, () => { putCalled = true; return HttpResponse.json({ data: {} }) }),
    )

    const suite = makeSuite()
    const originalFirst = suite.steps[0].auth_login_id
    const originalSecond = suite.steps[1].auth_login_id
    const user = userEvent.setup()
    renderWithProviders(<ScenarioRunView suite={suite} />)

    await waitFor(() => expect(screen.getByRole('button', { name: /^run as$/i })).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: /^run as$/i }))
    await user.click(await screen.findByRole('menuitemradio', { name: 'Buyer' }))

    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))

    await waitFor(() => expect(screen.getAllByText(/^201 ·/)).toHaveLength(2))
    expect(putCalled).toBe(false)
    expect(suite.steps[0].auth_login_id).toBe(originalFirst)
    expect(suite.steps[1].auth_login_id).toBe(originalSecond)
  })

  it('with no pick the active login is sent', async () => {
    const authHeaders: string[] = []
    server.use(
      authAreasHandler(SUITE_PROJECT_ID, [makeAuthArea(SUITE_PROJECT_ID, { logins: [seller, buyer] })]),
      http.post(STEP_URL, ({ request }) => {
        authHeaders.push(request.headers.get('Authorization') ?? '')
        return HttpResponse.json({ ok: true }, { status: 201 })
      }),
    )

    const suite = makeSuite({ steps: [{ ...mockScenarioSuites[0].steps[0], id: 'step-a', label: 'Step A', auth_type: 'inherit' as const, auth_login_id: null }] })
    const { queryClient } = renderWithProviders(<ScenarioRunView suite={suite} />)

    await waitFor(() => expect(queryClient.getQueryData(authAreasQueryKey(SUITE_PROJECT_ID))).toBeDefined())
    await waitFor(() => expect(screen.getByRole('button', { name: /^run$/i })).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))

    await waitFor(() => expect(authHeaders.length).toBe(1))
    expect(authHeaders[0]).toBe('Bearer seller-token')
  })

  it('the plan badge follows the pick', async () => {
    server.use(authAreasHandler(SUITE_PROJECT_ID, [makeAuthArea(SUITE_PROJECT_ID, { logins: [seller, buyer] })]))

    const suite = makeSuite({ steps: [{ ...mockScenarioSuites[0].steps[0], id: 'step-a', label: 'Step A', auth_type: 'inherit' as const, auth_login_id: null }] })
    const user = userEvent.setup()
    renderWithProviders(<ScenarioRunView suite={suite} />)

    await waitFor(() => expect(screen.getByRole('button', { name: /^run as$/i })).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: /^run as$/i }))
    await user.click(await screen.findByRole('menuitemradio', { name: 'Buyer' }))

    const plan = screen.getByRole('list', { name: 'Step plan' })
    expect(within(plan).getByText('as Buyer')).toBeInTheDocument()
  })

  it('a one-off pick leaves steps in another area on that area\'s active login', async () => {
    const authHeaders: string[] = []
    server.use(
      twoAreasHandler(),
      http.post(STEP_URL, ({ request }) => {
        authHeaders.push(request.headers.get('Authorization') ?? '')
        return HttpResponse.json({ ok: true }, { status: 201 })
      }),
    )

    const suite = makeTwoAreaSuite()
    const user = userEvent.setup()
    renderWithProviders(<ScenarioRunView suite={suite} />)

    await waitFor(() => expect(screen.getByRole('button', { name: /^run as$/i })).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: /^run as$/i }))
    await user.click(await screen.findByRole('menuitemradio', { name: 'Buyer' }))

    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))

    await waitFor(() => expect(authHeaders.length).toBe(2))
    expect(authHeaders[0]).toBe('Bearer landlord-token')
    expect(authHeaders[1]).toBe('Bearer buyer-token')

    const run = useScenarioRunStore.getState().runs[suite.id]
    expect(run?.steps[0].loginName).toBe('Landlord')
    expect(run?.steps[1].loginName).toBe('Buyer')
  })

  it('the plan badge shows the pick only on steps in its area', async () => {
    server.use(twoAreasHandler())

    const suite = makeTwoAreaSuite()
    const user = userEvent.setup()
    renderWithProviders(<ScenarioRunView suite={suite} />)

    await waitFor(() => expect(screen.getByRole('button', { name: /^run as$/i })).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: /^run as$/i }))
    await user.click(await screen.findByRole('menuitemradio', { name: 'Buyer' }))

    const plan = screen.getByRole('list', { name: 'Step plan' })
    expect(within(plan).getByText('as Buyer')).toBeInTheDocument()
    expect(within(plan).getByText('as Landlord (active)')).toBeInTheDocument()
  })
})