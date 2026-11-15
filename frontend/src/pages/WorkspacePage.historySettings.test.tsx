import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { screen, waitFor, act, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore, setChosenNoEnvironment } from '@/lib/store'
import { authAreasHandler, makeAuthArea, makeAuthLogin, mockUser, mockProjects, mockEndpoints } from '@/test/handlers'
import { WorkspacePage } from './WorkspacePage'

const API = 'http://localhost:8000/api'
const TOKEN = 'LOGIN-TOKEN-XYZ'

// Same warm-up as WorkspacePage.test.tsx: the lazy views resolve from the module cache.
beforeAll(async () => {
  await Promise.all([
    import('@/features/projects/components/ProjectSettingsView'),
    import('@/features/scenarios/components/ScenarioTabView'),
    import('@/features/variables/components/GlobalVariablesPanel'),
  ])
}, 30_000)

describe('WorkspacePage — History tab, where Send goes and which credential it carries', () => {
  const projectId = mockProjects[0].id
  const ep1 = mockEndpoints[0]
  const rowId = '01HISTORY0000000000000020'
  const tabId = `history:${rowId}`
  const recordedUrl = 'https://staging.example.com/v1/users?page=2'
  const baseRow = {
    id: rowId,
    endpoint_id: ep1.id,
    kind: 'request',
    method: 'GET',
    url: recordedUrl,
    request_headers: { Authorization: '[redacted]', 'X-Trace': 'abc' } as Record<string, string>,
    request_body: null as string | null,
    response_status_code: 200,
    response_headers: { 'content-type': 'application/json' },
    response_body: '{"ok":true}',
    duration_ms: 12,
    auth_login_name: 'Buyer',
    sent_by: 'user-ana',
    sent_by_name: 'Ana',
    created_at: '2026-11-08T14:02:00Z',
  }
  const historyUrl = 'http://localhost:8000/api/endpoints/:endpointId/history'
  let historyRows: Array<Record<string, unknown>>
  let saved: Array<Record<string, unknown>>
  let targetCalls: Array<{ url: string; headers: Headers }>
  const baseUrlProject = { ...mockProjects[0], base_url: '{{origin}}' }
  const environments = [
    { id: 'env-prod', project_id: projectId, name: 'Production', is_active: false, created_at: '', updated_at: '' },
    { id: 'env-stg', project_id: projectId, name: 'Staging', is_active: false, created_at: '', updated_at: '' },
  ]
  const originOf = (envId: string, origin: string) =>
    http.get(`${API}/environments/${envId}/variables`, () =>
      HttpResponse.json({ data: [{ id: `v-${envId}`, environment_id: envId, key: 'origin', value: origin, is_secret: false, created_at: '', updated_at: '' }] }),
    )

  beforeEach(() => {
    resetUIStore()
    historyRows = [baseRow]
    saved = []
    targetCalls = []
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    useUIStore.setState({
      selectedProjectId: projectId,
      openTabs: [{ type: 'endpoint' as const, id: ep1.id, endpointId: ep1.id, projectId }],
      activeTabId: ep1.id,
      activeEnvironmentId: 'env-prod',
      isCreatingProject: false,
    })
    localStorage.setItem('auth-storage', JSON.stringify({ state: { token: 'valid-token', user: mockUser } }))
    const seller = makeAuthLogin(projectId, { id: 'login-seller', name: 'Seller', auth_type: 'bearer', auth_config: { type: 'bearer', token: TOKEN } })
    const buyer = makeAuthLogin(projectId, { id: 'login-buyer', name: 'Buyer', position: 1, auth_type: 'bearer', auth_config: { type: 'bearer', token: 'BUYER-TOKEN' } })
    server.use(
      http.get(`${API}/projects`, () => HttpResponse.json({ data: [baseUrlProject, ...mockProjects.slice(1)] })),
      http.get(`${API}/projects/${projectId}/endpoints`, () =>
        HttpResponse.json({ data: mockEndpoints.filter((e) => e.project_id === projectId).map((e) => (e.id === ep1.id ? { ...e, auth_type: 'inherit' } : e)) }),
      ),
      authAreasHandler(projectId, [makeAuthArea(projectId, { logins: [seller, buyer], active_login_id: seller.id })]),
      http.get(`${API}/projects/${projectId}/environments`, () => HttpResponse.json({ data: environments })),
      originOf('env-prod', 'https://api.example.com'),
      originOf('env-stg', 'https://staging.example.com'),
      http.get(`${API}/projects/${projectId}/default-headers`, () =>
        HttpResponse.json({ data: [{ id: 'dh1', project_id: projectId, key: 'X-Tenant', value: 'acme', order: 0, created_at: '', updated_at: '' }] }),
      ),
      http.get(historyUrl, () => HttpResponse.json({ data: historyRows })),
      http.post(historyUrl, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>
        saved.push(body)
        return HttpResponse.json({ data: { id: 'new-row', endpoint_id: ep1.id, ...body, created_at: '2026-11-10T09:00:00Z' } }, { status: 201 })
      }),
      http.all(/https:\/\/(api|staging)\.example\.com\/.*/, ({ request }) => {
        targetCalls.push({ url: request.url, headers: request.headers })
        return HttpResponse.json({ result: 'second' })
      }),
      http.all('https://other.test/*', ({ request }) => {
        targetCalls.push({ url: request.url, headers: request.headers })
        return HttpResponse.json({ result: 'external' })
      }),
    )
  })

  async function renderAndOpen(user: ReturnType<typeof userEvent.setup>, url = recordedUrl) {
    renderWithProviders(<WorkspacePage />)
    await screen.findByRole('combobox', { name: 'HTTP method' })
    await user.click(screen.getByRole('tab', { name: 'History' }))
    await user.click(await screen.findByText(url))
    await user.click(screen.getByRole('button', { name: /Open in new tab/ }))
    await waitFor(() => expect(useUIStore.getState().activeTabId).toBe(tabId))
    await screen.findByRole('button', { name: 'Send request' })
  }

  const destination = (name: string) => within(screen.getByRole('radiogroup', { name: 'Send to' })).getByRole('radio', { name })
  const credential = (name: string) => within(screen.getByRole('radiogroup', { name: 'Send with' })).getByRole('radio', { name })
  const openAuthTab = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(screen.getAllByRole('tab', { name: /^Auth/ })[0])
    await screen.findByRole('radiogroup', { name: 'Send with' })
  }
  const switchToCurrentEnvironment = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(destination('Current environment'))
    await waitFor(() => expect(useUIStore.getState().historySendModes[tabId]).toBe('current'))
  }
  const sendsTo = (address: string) => screen.findByText(new RegExp(`^Send goes to ${address.replace(/[.?]/g, '\\$&')}`))

  it('counts the login that replaces a hidden credential as one change, marked on the Auth tab', async () => {
    const user = userEvent.setup()
    await renderAndOpen(user)

    const chip = await screen.findByRole('button', { name: '1 change from the recording. Revert all' })
    expect(chip.getAttribute('title')).toMatch(/Authorization: hidden in History; now sent with your Seller login/)
    expect(screen.getAllByRole('tab', { name: /^Auth.*changed from the recording/ }).length).toBeGreaterThan(0)
  })

  it('shows Use Buyer on the Auth tab when the row was recorded as Buyer with Seller active', async () => {
    const user = userEvent.setup()
    await renderAndOpen(user)
    await openAuthTab(user)
    expect(screen.getByRole('button', { name: 'Use Buyer' })).toBeInTheDocument()
    expect(screen.getByTitle('Recorded with Buyer')).toBeInTheDocument()
  })

  it('hides the recorded-login marker on My own token and No auth', async () => {
    const user = userEvent.setup()
    await renderAndOpen(user)
    await openAuthTab(user)
    await user.click(screen.getByRole('radio', { name: 'No auth' }))
    expect(screen.queryByRole('button', { name: 'Use Buyer' })).not.toBeInTheDocument()
  })

  it('opens sending to the recorded address, with the current login in place of the credential History hid', async () => {
    const user = userEvent.setup()
    await renderAndOpen(user)

    expect(destination('As recorded')).toBeChecked()
    expect(destination('Current environment')).not.toBeChecked()
    expect(screen.getByTitle('Send goes to the Staging environment')).toBeInTheDocument()
    // Nothing differs from the recording in the address, so no strip and no sentences explaining it.
    expect(screen.queryByText(/^Send goes to https/)).not.toBeInTheDocument()
    expect(screen.queryByText('Edits here aren’t saved to the endpoint', { selector: 'p, div' })).not.toBeInTheDocument()

    await openAuthTab(user)
    await waitFor(() => expect(credential('Current login')).toBeChecked())
    expect(credential('Current login')).toBeEnabled()
    expect(credential('My own token')).not.toBeChecked()
    expect(credential('No auth')).not.toBeChecked()
  })

  it('sends the recorded address with the current login, so a hidden Authorization no longer ends in a 401, and saves the row masked', async () => {
    const user = userEvent.setup()
    await renderAndOpen(user)
    await openAuthTab(user)
    await waitFor(() => expect(credential('Current login')).toBeChecked())

    await user.click(screen.getByRole('button', { name: 'Send request' }))

    await waitFor(() => expect(targetCalls).toHaveLength(1))
    // The recorded address is kept: the login never moved the request to the selected (Production) environment.
    expect(targetCalls[0].url).toBe('https://staging.example.com/v1/users?page=2')
    expect(targetCalls[0].headers.get('authorization')).toBe(`Bearer ${TOKEN}`)
    expect(targetCalls[0].headers.get('x-trace')).toBe('abc')
    expect(targetCalls[0].headers.get('x-tenant')).toBeNull()
    await waitFor(() => expect(saved).toHaveLength(1))
    expect(saved[0]).toMatchObject({
      url: 'https://staging.example.com/v1/users?page=2',
      auth_login_name: 'Seller',
      request_headers: { Authorization: '[redacted]', 'X-Trace': 'abc' },
    })
    expect(JSON.stringify(saved[0])).not.toContain(TOKEN)
    expect(document.body.textContent).not.toContain(TOKEN)
  })

  it('stays As recorded for a recording that held no credential, and adds none', async () => {
    const user = userEvent.setup()
    historyRows = [{ ...baseRow, request_headers: { 'X-Trace': 'abc' } }]
    await renderAndOpen(user)
    await openAuthTab(user)
    expect(credential('No auth')).toBeChecked()

    await user.click(screen.getByRole('button', { name: 'Send request' }))

    await waitFor(() => expect(targetCalls).toHaveLength(1))
    expect(targetCalls[0].url).toBe('https://staging.example.com/v1/users?page=2')
    expect(targetCalls[0].headers.get('authorization')).toBeNull()
  })

  it('lets the user pick the credential: their own token is sent as typed and saved masked, and the pick sticks', async () => {
    const user = userEvent.setup()
    await renderAndOpen(user)
    await openAuthTab(user)
    await waitFor(() => expect(credential('Current login')).toBeChecked())

    await user.click(credential('My own token'))
    const token = await screen.findByLabelText('Bearer token')
    await user.type(token, 'MY-OWN-TOKEN')
    expect(useUIStore.getState().historyAuthModes[tabId]).toBe('own')
    // The pick is the user's own: a later change elsewhere never moves it back to the default.
    await user.click(destination('Current environment'))
    expect(credential('My own token')).toBeChecked()

    await user.click(screen.getByRole('button', { name: 'Send request' }))

    await waitFor(() => expect(targetCalls).toHaveLength(1))
    expect(targetCalls[0].headers.get('authorization')).toBe('Bearer MY-OWN-TOKEN')
    await waitFor(() => expect(saved).toHaveLength(1))
    expect(saved[0].request_headers).toMatchObject({ Authorization: '[redacted]' })
    expect(JSON.stringify(saved[0])).not.toContain('MY-OWN-TOKEN')
    // Never saved to the endpoint's own draft.
    expect(useUIStore.getState().authDrafts[ep1.id]?.authType).not.toBe('bearer')
  })

  it('sends nothing as a credential on No auth, and then the hidden header stops Send', async () => {
    const user = userEvent.setup()
    await renderAndOpen(user)
    await openAuthTab(user)
    await user.click(credential('No auth'))

    await user.click(screen.getByRole('button', { name: 'Send request' }))

    const note = await screen.findByRole('alert')
    expect(note).toHaveTextContent('Authorization')
    expect(note).toHaveTextContent('[redacted]')
    // One line: a button to send it anyway, and no second button offering anything else.
    expect(within(note).getAllByRole('button').map((b) => b.textContent)).toEqual(['Authorization', 'Send anyway'])
    expect(targetCalls).toHaveLength(0)
    expect(saved).toHaveLength(0)
  })

  it('never hands the login to a recorded address that is none of the environments', async () => {
    const user = userEvent.setup()
    historyRows = [{ ...baseRow, url: 'https://other.test/v1/users', request_headers: { Authorization: '[redacted]', 'X-Trace': 'abc' } }]
    await renderAndOpen(user, 'https://other.test/v1/users')
    await openAuthTab(user)

    // The login is offered but cannot be picked for this address; the default falls to a token of their own.
    await waitFor(() => expect(credential('My own token')).toBeChecked())
    expect(credential('Current login')).toBeDisabled()
    expect(credential('Current login').closest('label')).toHaveAttribute('title', expect.stringMatching(/only sent to an address of one of your environments/))

    await user.click(screen.getByRole('button', { name: 'Send request' }))
    const note = await screen.findByRole('alert')
    expect(note).toHaveTextContent('Authorization')
    expect(targetCalls).toHaveLength(0)

    // An own-token default nobody has typed into sends nothing of the project's: Send anyway sends the recorded text only.
    await user.click(within(note).getByRole('button', { name: 'Send anyway' }))
    await waitFor(() => expect(targetCalls).toHaveLength(1))
    expect(targetCalls[0].headers.get('authorization')).toBe('[redacted]')
    expect(targetCalls[0].headers.get('authorization')).not.toContain(TOKEN)
  })

  it('swaps in the selected environment and the default headers on Current environment, marking the address and counting the change', async () => {
    const user = userEvent.setup()
    await renderAndOpen(user)
    await switchToCurrentEnvironment(user)

    // The address that differs from the recording is shown struck through, then the new one, in a strip.
    expect(await sendsTo('https://api.example.com/v1/users')).toHaveTextContent('not https://staging.example.com/v1/users as recorded')
    expect(screen.getByTitle('Send goes to the Production environment')).toBeInTheDocument()
    const chip = screen.getByRole('button', { name: /changes? from the recording\. Revert all/ })
    expect(chip.getAttribute('title')).toMatch(/Address: changed from https:\/\/staging\.example\.com\/v1\/users \(Staging\) to https:\/\/api\.example\.com\/v1\/users \(Production\)/)
    expect(chip.getAttribute('title')).toMatch(/Authorization: hidden in History; now sent with your Seller login/)
    expect(chip.getAttribute('title')).toMatch(/Header X-Tenant: added from your project's default headers/)
    expect(document.body.textContent).not.toContain(TOKEN)
    expect(document.body.textContent).not.toContain('acme')

    await user.click(screen.getByRole('button', { name: 'Send request' }))

    await waitFor(() => expect(targetCalls).toHaveLength(1))
    expect(targetCalls[0].url).toBe('https://api.example.com/v1/users?page=2')
    expect(targetCalls[0].headers.get('authorization')).toBe(`Bearer ${TOKEN}`)
    expect(targetCalls[0].headers.get('x-tenant')).toBe('acme')
    expect(targetCalls[0].headers.get('x-trace')).toBe('abc')
    await waitFor(() => expect(saved).toHaveLength(1))
    expect(saved[0]).toMatchObject({
      url: 'https://api.example.com/v1/users?page=2',
      auth_login_name: 'Seller',
      request_headers: { Authorization: '[redacted]', 'X-Tenant': 'acme', 'X-Trace': 'abc' },
    })
    expect(JSON.stringify(saved[0])).not.toContain(TOKEN)
  })

  it('says it went to the current environment in the Sent chip, and keeps saying it after the choice changes', async () => {
    const user = userEvent.setup()
    await renderAndOpen(user)
    await switchToCurrentEnvironment(user)
    await user.click(screen.getByRole('button', { name: 'Send request' }))
    const chip = await screen.findByTitle(/^Sent again at \d{1,2}:\d{2} to the current environment · saved to History$/)
    expect(chip).toHaveTextContent(/^Sent \d{1,2}:\d{2}$/)

    await user.click(destination('As recorded'))

    expect(destination('As recorded')).toBeChecked()
    expect(screen.getByTitle(/^Sent again at \d{1,2}:\d{2} to the current environment/)).toBeInTheDocument()
  })

  it('keeps a same-name recorded header ahead of the project default, and the recorded value when it is not hidden', async () => {
    const user = userEvent.setup()
    historyRows = [{ ...baseRow, request_headers: { 'X-Tenant': 'recorded-tenant', 'X-Trace': 'abc' } }]
    await renderAndOpen(user)
    await switchToCurrentEnvironment(user)
    await sendsTo('https://api.example.com/v1/users')

    await user.click(screen.getByRole('button', { name: 'Send request' }))

    await waitFor(() => expect(targetCalls).toHaveLength(1))
    expect(targetCalls[0].headers.get('x-tenant')).toBe('recorded-tenant')
  })

  it('never sends the login to a recorded address that is none of the environments, not even with Current environment on', async () => {
    const user = userEvent.setup()
    historyRows = [{ ...baseRow, url: 'https://other.test/v1/users', request_headers: { Authorization: '[redacted]', 'X-Trace': 'abc' } }]
    await renderAndOpen(user, 'https://other.test/v1/users')
    await switchToCurrentEnvironment(user)
    await openAuthTab(user)

    // Current environment keeps this address, so the default does not flip to the login: it stays on a token of their own.
    await waitFor(() => expect(credential('My own token')).toBeChecked())
    expect(credential('Current login')).toBeDisabled()
    expect(credential('Current login')).not.toBeChecked()
    expect(credential('Current login').closest('label')).toHaveAttribute('title', expect.stringMatching(/this address is not one/))
    // An amber mark says the address was kept, in words only on hover.
    expect(screen.getByTitle(/^Address kept: its host is not one of your environments/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Send request' }))
    await user.click(within(await screen.findByRole('alert')).getByRole('button', { name: 'Send anyway' }))

    await waitFor(() => expect(targetCalls).toHaveLength(1))
    expect(targetCalls[0].url).toBe('https://other.test/v1/users')
    // The project's token never left: only the literal hidden placeholder the recording held goes out.
    expect(targetCalls[0].headers.get('authorization')).toBe('[redacted]')
    expect(targetCalls[0].headers.get('authorization')).not.toContain(TOKEN)
    // The default header is still swapped in: the user chose Current environment.
    expect(targetCalls[0].headers.get('x-tenant')).toBe('acme')
  })

  it('adds no credential for such an address when the recording held none, and the login stays unavailable', async () => {
    const user = userEvent.setup()
    historyRows = [{ ...baseRow, url: 'https://other.test/v1/users', request_headers: { 'X-Trace': 'abc' } }]
    await renderAndOpen(user, 'https://other.test/v1/users')
    await switchToCurrentEnvironment(user)
    await openAuthTab(user)
    expect(credential('Current login')).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Send request' }))

    await waitFor(() => expect(targetCalls).toHaveLength(1))
    expect(targetCalls[0].headers.get('authorization')).toBeNull()
  })

  it('says Not sent when a picked login can no longer go to the address, and sends no authorization then', async () => {
    const user = userEvent.setup()
    historyRows = [{ ...baseRow, request_headers: { 'X-Trace': 'abc' } }]
    await renderAndOpen(user)
    await openAuthTab(user)
    await user.click(credential('Current login'))
    expect(credential('Current login')).toBeChecked()

    act(() => useUIStore.getState().setDraftUrl(tabId, 'https://other.test/v1/users'))

    expect(await screen.findByText('Not sent')).toBeInTheDocument()
    server.use(http.all('https://other.test/*', ({ request }) => {
      targetCalls.push({ url: request.url, headers: request.headers })
      return HttpResponse.json({})
    }))
    await user.click(screen.getByRole('button', { name: 'Send request' }))
    await waitFor(() => expect(targetCalls).toHaveLength(1))
    expect(targetCalls[0].headers.get('authorization')).toBeNull()
  })

  it('sends nothing of the project when the own-token draft was left on Inherit', async () => {
    const user = userEvent.setup()
    historyRows = [{ ...baseRow, url: 'https://other.test/v1/users', request_headers: { Authorization: '[redacted]' } }]
    await renderAndOpen(user, 'https://other.test/v1/users')
    act(() => useUIStore.getState().setAuthDraft(tabId, 'inherit', { type: 'inherit' } as never))
    await openAuthTab(user)
    await waitFor(() => expect(credential('My own token')).toBeChecked())

    await user.click(screen.getByRole('button', { name: 'Send request' }))
    await user.click(within(await screen.findByRole('alert')).getByRole('button', { name: 'Send anyway' }))

    await waitFor(() => expect(targetCalls).toHaveLength(1))
    expect(targetCalls[0].headers.get('authorization')).toBe('[redacted]')
  })

  it('judges the login by scheme as well: http on an environment\'s https host is another origin, and so is https on an http one', async () => {
    const user = userEvent.setup()
    // Cleartext: the same host name and the default port, but not the environment's scheme.
    historyRows = [{ ...baseRow, url: 'http://staging.example.com/v1/users', request_headers: { Authorization: '[redacted]' } }]
    await renderAndOpen(user, 'http://staging.example.com/v1/users')
    await openAuthTab(user)
    await waitFor(() => expect(credential('My own token')).toBeChecked())
    expect(credential('Current login')).toBeDisabled()
  })

  it('judges the login by scheme the other way round: an https address on an environment that is http', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/${projectId}/environments`, () =>
        HttpResponse.json({ data: [...environments, { id: 'env-dev', project_id: projectId, name: 'Dev', is_active: false, created_at: '', updated_at: '' }] }),
      ),
      originOf('env-dev', 'http://dev.example.com'),
    )
    historyRows = [{ ...baseRow, url: 'https://dev.example.com/v1/users', request_headers: { Authorization: '[redacted]' } }]
    await renderAndOpen(user, 'https://dev.example.com/v1/users')
    await openAuthTab(user)
    await waitFor(() => expect(credential('My own token')).toBeChecked())
    expect(credential('Current login')).toBeDisabled()
  })

  it('does not read the project login\'s default OAuth 2.0 token for an own-token form that names no variable', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/environments/env-prod/variables`, () =>
        HttpResponse.json({ data: [
          { id: 'v-prod', environment_id: 'env-prod', key: 'origin', value: 'https://api.example.com', is_secret: false, created_at: '', updated_at: '' },
          { id: 'v-tok', environment_id: 'env-prod', key: 'oauth2_access_token', value: 'STORED-DEFAULT-TOKEN', is_secret: true, created_at: '', updated_at: '' },
        ] }),
      ),
    )
    historyRows = [{ ...baseRow, url: 'https://other.test/v1/users', request_headers: { 'X-Trace': 'abc' } }]
    await renderAndOpen(user, 'https://other.test/v1/users')
    act(() => {
      useUIStore.getState().setHistoryAuthMode(tabId, 'own')
      useUIStore.getState().setAuthDraft(tabId, 'oauth2', { type: 'oauth2', grant_type: 'client_credentials' } as never)
    })
    server.use(http.all('https://other.test/*', ({ request }) => {
      targetCalls.push({ url: request.url, headers: request.headers })
      return HttpResponse.json({})
    }))

    await user.click(screen.getByRole('button', { name: 'Send request' }))

    await waitFor(() => expect(targetCalls).toHaveLength(1))
    expect(targetCalls[0].headers.get('authorization')).toBeNull()
    expect(document.body.textContent).not.toContain('STORED-DEFAULT-TOKEN')
  })

  it('holds the login to the final address: a session override that sends the swapped address elsewhere keeps the login at home', async () => {
    const user = userEvent.setup()
    await renderAndOpen(user)
    await switchToCurrentEnvironment(user)
    await openAuthTab(user)
    await waitFor(() => expect(credential('Current login')).toBeChecked())
    // A session value for {{origin}} (the Base URL) now points the swapped address at a server nobody listed.
    act(() => useUIStore.setState({ sessionOverrides: { origin: 'https://evil.test' } }))
    server.use(http.all('https://evil.test/*', ({ request }) => {
      targetCalls.push({ url: request.url, headers: request.headers })
      return HttpResponse.json({})
    }))

    expect(await screen.findByText('Not sent')).toBeInTheDocument()
    expect(screen.getByTitle(/^Address kept: it is not one of your environments \(by scheme, host and port\)/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Send request' }))
    // The hidden Authorization is still in the request, so Send pauses on it and names it rather than sending the login.
    const note = await screen.findByRole('alert')
    await user.click(within(note).getByRole('button', { name: 'Send anyway' }))

    await waitFor(() => expect(targetCalls).toHaveLength(1))
    expect(targetCalls[0].url).toContain('https://evil.test/')
    expect(targetCalls[0].headers.get('authorization')).toBe('[redacted]')
    expect(targetCalls[0].headers.get('authorization')).not.toContain(TOKEN)
  })

  it('holds the login to the final address after interpolation too: `h{{rest}}` that becomes another server', async () => {
    const user = userEvent.setup()
    historyRows = [{ ...baseRow, request_headers: { 'X-Trace': 'abc' } }]
    await renderAndOpen(user)
    await switchToCurrentEnvironment(user)
    await openAuthTab(user)
    await user.click(credential('Current login'))
    act(() => {
      useUIStore.getState().setDraftUrl(tabId, 'h{{rest}}')
      useUIStore.setState({ sessionOverrides: { rest: 'ttps://other.test/v1/users' } })
    })
    server.use(http.all('https://other.test/*', ({ request }) => {
      targetCalls.push({ url: request.url, headers: request.headers })
      return HttpResponse.json({})
    }))

    await user.click(screen.getByRole('button', { name: 'Send request' }))

    await waitFor(() => expect(targetCalls).toHaveLength(1))
    expect(targetCalls[0].url).toContain('other.test')
    expect(targetCalls[0].headers.get('authorization')).toBeNull()
  })

  it('judges the login by host and port: the same host name on another port is another server', async () => {
    const user = userEvent.setup()
    historyRows = [{ ...baseRow, url: 'https://staging.example.com:8443/v1/users', request_headers: { Authorization: '[redacted]' } }]
    await renderAndOpen(user, 'https://staging.example.com:8443/v1/users')
    await openAuthTab(user)

    await waitFor(() => expect(credential('My own token')).toBeChecked())
    expect(credential('Current login')).toBeDisabled()
  })

  it('shows the swapped-in default header and the login on the Headers tab, and the replaced hidden row with a key icon', async () => {
    const user = userEvent.setup()
    await renderAndOpen(user)
    await switchToCurrentEnvironment(user)

    await user.click((await screen.findAllByRole('tab', { name: /^Headers/ }))[0])
    expect(await screen.findByText('X-Tenant')).toBeInTheDocument()
    expect(screen.getByLabelText('Project-inherited auth header')).toBeInTheDocument()
    expect(screen.getByText(/Hidden in History; not sent, your login sends this header instead/)).toBeInTheDocument()
    expect(screen.queryByText('replaced')).not.toBeInTheDocument()
    expect(screen.queryByText(TOKEN)).not.toBeInTheDocument()
  })

  it('masks a value typed over another hidden header, and prints neither it nor the token in the chip or the saved row', async () => {
    const user = userEvent.setup()
    historyRows = [{ ...baseRow, request_headers: { Authorization: '[redacted]', 'X-Client': '[redacted]', 'X-Trace': 'abc' } }]
    await renderAndOpen(user)
    await switchToCurrentEnvironment(user)
    const draft = useUIStore.getState().requestDrafts[tabId]
    const client = draft.headers.find((h) => h.key === 'X-Client')!
    act(() => useUIStore.getState().updateHeader(tabId, client.id, { value: 'REAL-CLIENT-KEY' }))

    await user.click(screen.getByRole('button', { name: 'Send request' }))

    await waitFor(() => expect(targetCalls).toHaveLength(1))
    expect(targetCalls[0].headers.get('x-client')).toBe('REAL-CLIENT-KEY')
    await waitFor(() => expect(saved).toHaveLength(1))
    expect(saved[0].request_headers).toMatchObject({ 'X-Client': '[redacted]', Authorization: '[redacted]' })
    expect(JSON.stringify(saved[0])).not.toContain('REAL-CLIENT-KEY')
    expect(JSON.stringify(saved[0])).not.toContain(TOKEN)
    expect(document.body.textContent).not.toContain('REAL-CLIENT-KEY')
    expect(document.body.textContent).not.toContain(TOKEN)
    for (const el of document.querySelectorAll('[title]')) expect(el.getAttribute('title')).not.toContain('REAL-CLIENT-KEY')
  })

  it('sends a retyped Authorization as typed, saves it masked with no login name, and prints it nowhere', async () => {
    const user = userEvent.setup()
    await renderAndOpen(user)
    const draft = useUIStore.getState().requestDrafts[tabId]
    const authorization = draft.headers.find((h) => h.key === 'Authorization')!
    act(() => useUIStore.getState().updateHeader(tabId, authorization.id, { value: 'Bearer TYPED-SECRET' }))

    await user.click(screen.getByRole('button', { name: 'Send request' }))

    await waitFor(() => expect(targetCalls).toHaveLength(1))
    expect(targetCalls[0].headers.get('authorization')).toBe('Bearer TYPED-SECRET')
    await waitFor(() => expect(saved).toHaveLength(1))
    expect(saved[0].request_headers).toMatchObject({ Authorization: '[redacted]' })
    expect(saved[0].auth_login_name ?? null).toBeNull()
    expect(JSON.stringify(saved[0])).not.toContain('TYPED-SECRET')
    expect(document.body.textContent).not.toContain('TYPED-SECRET')
    expect(document.body.textContent).not.toContain(TOKEN)
  })

  it('still stops a hidden header that the credential does not replace', async () => {
    const user = userEvent.setup()
    historyRows = [{ ...baseRow, request_headers: { 'X-Client': '[redacted]' } }]
    await renderAndOpen(user)

    await user.click(screen.getByRole('button', { name: 'Send request' }))

    const note = await screen.findByRole('alert')
    expect(note).toHaveTextContent('X-Client')
    expect(note).toHaveTextContent('[redacted]')
    expect(targetCalls).toHaveLength(0)
    expect(saved).toHaveLength(0)
  })

  it('marks a changed parameter in place: the old value struck through, an edge, a revert control, a dot on the tab and one chip', async () => {
    const user = userEvent.setup()
    historyRows = [{ ...baseRow, request_headers: { 'X-Trace': 'abc' } }]
    await renderAndOpen(user)
    await user.click((await screen.findAllByRole('tab', { name: /^Params/ }))[0])
    expect(screen.queryByRole('button', { name: /^Revert parameter/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Revert all/ })).not.toBeInTheDocument()

    act(() => useUIStore.getState().setDraftUrl(tabId, 'https://staging.example.com/v1/users?page=3'))

    const revert = await screen.findByRole('button', { name: 'Revert parameter page' })
    const row = revert.closest('.group\\/mark') as HTMLElement
    expect(row).not.toBeNull()
    expect(row.className).toContain('before:bg-amber-700')
    expect(within(row).getByText('Changed from the recording, was 2')).toBeInTheDocument()
    expect(within(row).getByTitle('2')).toHaveClass('line-through')
    expect(screen.getByRole('tab', { name: /^Params.*changed from the recording/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '1 change from the recording. Revert all' })).toBeInTheDocument()
    // No list of sentences on the page: the words live in the chip's tooltip only.
    expect(screen.queryByText(/What changed/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Parameter page: changed from 2 to 3/)).not.toBeInTheDocument()

    await user.click(revert)

    await waitFor(() => expect(useUIStore.getState().requestDrafts[tabId].url).toBe('https://staging.example.com/v1/users?page=2'))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Revert parameter page' })).not.toBeInTheDocument())
    expect(screen.queryByRole('button', { name: /Revert all/ })).not.toBeInTheDocument()
  })

  it('offers one revert for a changed Raw body, outside the tab strip', async () => {
    const user = userEvent.setup()
    historyRows = [{ ...baseRow, method: 'POST', request_body: '[1,2]', request_headers: { 'Content-Type': 'application/json' } }]
    await renderAndOpen(user)
    await waitFor(() => expect(useUIStore.getState().bodyModes[tabId]).toBe('raw'))
    act(() => useUIStore.getState().setDraftBody(tabId, '[1,2,3]'))

    await user.click((await screen.findAllByRole('tab', { name: /^Body/ }))[0])
    expect(screen.getByRole('tab', { name: /^Body.*changed from the recording/ })).toBeInTheDocument()
    const revert = await screen.findByRole('button', { name: 'Revert body' })
    expect(revert.closest('[role="tablist"]')).toBeNull()
    await user.click(revert)

    expect(useUIStore.getState().requestDrafts[tabId].body).toBe('[1,2]')
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Revert body' })).not.toBeInTheDocument())
  })

  it('puts everything back with the chip: the address, the environment and the credential', async () => {
    const user = userEvent.setup()
    await renderAndOpen(user)
    await switchToCurrentEnvironment(user)
    act(() => useUIStore.getState().setDraftUrl(tabId, 'https://staging.example.com/v1/users?page=9'))
    await user.click(await screen.findByRole('button', { name: /changes? from the recording\. Revert all/ }))

    expect(destination('As recorded')).toBeChecked()
    expect(useUIStore.getState().requestDrafts[tabId].url).toBe(recordedUrl)
    expect(useUIStore.getState().historyAuthModes[tabId]).toBe('none')
    await waitFor(() => expect(screen.queryByRole('button', { name: /Revert all/ })).not.toBeInTheDocument())
  })

  it('offers Log in again only after the tab\'s own Send that the current login sent got a 401, not for a recorded 401 shown on open', async () => {
    const user = userEvent.setup()
    server.use(http.all(/https:\/\/staging\.example\.com\/.*/, () => HttpResponse.json({ message: 'no' }, { status: 401 })))
    historyRows = [{ ...baseRow, response_status_code: 401, response_body: '{"message":"Unauthenticated."}' }]
    await renderAndOpen(user)
    expect(await screen.findByText('401')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Log in again' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Send request' }))

    const button = await screen.findByRole('button', { name: 'Log in again' })
    expect(button).toHaveAttribute('title', 'Log in again, then press Send')
  })

  it('judges Log in again by what the last Send carried, not by the choice made after it', async () => {
    const user = userEvent.setup()
    server.use(http.all(/https:\/\/staging\.example\.com\/.*/, () => HttpResponse.json({ message: 'no' }, { status: 401 })))
    historyRows = [{ ...baseRow, request_headers: { 'X-Trace': 'abc' } }]
    await renderAndOpen(user)
    await openAuthTab(user)
    await user.click(credential('Current login'))
    await user.click(screen.getByRole('button', { name: 'Send request' }))
    expect(await screen.findByRole('button', { name: 'Log in again' })).toBeInTheDocument()

    // Changing the choice afterwards does not change what that Send carried.
    await user.click(credential('No auth'))
    expect(screen.getByRole('button', { name: 'Log in again' })).toBeInTheDocument()

    // A Send with no auth gets no Log in again, even if the login is picked again afterwards.
    await user.click(screen.getByRole('button', { name: 'Send request' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Log in again' })).not.toBeInTheDocument())
    await user.click(credential('Current login'))
    expect(screen.queryByRole('button', { name: 'Log in again' })).not.toBeInTheDocument()
  })

  it('resets to the defaults when the tab is closed and opened again', async () => {
    const user = userEvent.setup()
    await renderAndOpen(user)
    await switchToCurrentEnvironment(user)
    await openAuthTab(user)
    await user.click(credential('My own token'))
    expect(useUIStore.getState().historyAuthModes[tabId]).toBe('own')

    act(() => useUIStore.getState().closeTab(tabId))
    expect(useUIStore.getState().historySendModes[tabId]).toBeUndefined()
    expect(useUIStore.getState().historyAuthModes[tabId]).toBeUndefined()
    await user.click(screen.getByRole('tab', { name: 'History' }))
    await user.click(await screen.findByText(recordedUrl))
    await user.click(screen.getByRole('button', { name: /Open in new tab/ }))
    await screen.findByRole('radiogroup', { name: 'Send to' })

    expect(destination('As recorded')).toBeChecked()
  })

  describe('the environment named beside the Send choice', () => {
    const sharedAddress = 'https://api.example.com/v1/users?page=2'
    const environmentLabel = (name: string) => screen.queryByTitle(`Send goes to the ${name} environment`)

    beforeEach(() => {
      historyRows = [{ ...baseRow, url: sharedAddress }]
      // A project whose Base URL is set once: every environment answers with the same address.
      server.use(originOf('env-stg', 'https://api.example.com'))
    })

    it('names the selected environment, not Production, when every environment shares the address', async () => {
      const user = userEvent.setup()
      useUIStore.setState({ activeEnvironmentId: 'env-stg' })
      await renderAndOpen(user, sharedAddress)

      const label = await screen.findByTitle('Send goes to the Staging environment')
      expect(label).not.toHaveClass('text-red-700')
      expect(environmentLabel('Production')).not.toBeInTheDocument()
    })

    it('names the selected Production in red when Production is the selected one', async () => {
      const user = userEvent.setup()
      await renderAndOpen(user, sharedAddress)

      const label = await screen.findByTitle('Send goes to the Production environment')
      expect(label).toHaveClass('text-red-700')
    })

    it('names no environment while the selected environment\'s address is still loading', async () => {
      const user = userEvent.setup()
      server.use(http.get(`${API}/environments/env-stg/variables`, () => new Promise<Response>(() => {})))
      useUIStore.setState({ activeEnvironmentId: 'env-stg' })
      let prodLoaded = false
      server.use(http.get(`${API}/environments/env-prod/variables`, () => {
        prodLoaded = true
        return HttpResponse.json({ data: [{ id: 'v-env-prod', environment_id: 'env-prod', key: 'origin', value: 'https://api.example.com', is_secret: false, created_at: '', updated_at: '' }] })
      }))
      await renderAndOpen(user, sharedAddress)
      await waitFor(() => expect(prodLoaded).toBe(true))

      // Production's address is in, the selected Staging's is not: it may own the address too, so no red Production.
      await act(async () => {})
      expect(environmentLabel('Production')).not.toBeInTheDocument()
      expect(environmentLabel('Staging')).not.toBeInTheDocument()
    })

    it('names no environment when several own the address and none of them is selected', async () => {
      const user = userEvent.setup()
      const loaded = new Set<string>()
      for (const id of ['env-prod', 'env-stg']) {
        server.use(
          http.get(`${API}/environments/${id}/variables`, () => {
            loaded.add(id)
            return HttpResponse.json({ data: [{ id: `v-${id}`, environment_id: id, key: 'origin', value: 'https://api.example.com', is_secret: false, created_at: '', updated_at: '' }] })
          }),
        )
      }
      // "No Environment" chosen on purpose: the top bar then leaves the selection empty.
      useUIStore.setState({ activeEnvironmentId: null })
      setChosenNoEnvironment(projectId, true)
      await renderAndOpen(user, sharedAddress)
      // Both addresses are in before the label is judged (an unloaded address would hide it for another reason).
      await waitFor(() => expect(loaded.size).toBe(2))
      expect(environmentLabel('Production')).not.toBeInTheDocument()
      expect(environmentLabel('Staging')).not.toBeInTheDocument()
      setChosenNoEnvironment(projectId, false)
    })
  })

  describe('production guard', () => {
    beforeEach(() => {
      historyRows = [{ ...baseRow, method: 'POST', request_body: '{"name":"Alice"}', request_headers: { 'Content-Type': 'application/json' } }]
    })

    it('asks before a write to the selected production environment, and sends nothing until confirmed', async () => {
      const user = userEvent.setup()
      await renderAndOpen(user)
      await switchToCurrentEnvironment(user)
      await screen.findByTitle('Send goes to the Production environment')

      await user.click(screen.getByRole('button', { name: 'Send request' }))
      const dialog = await screen.findByRole('dialog', { name: 'Send to a production environment?' })
      expect(dialog).toHaveTextContent('Production')
      await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
      expect(targetCalls).toHaveLength(0)
      expect(saved).toHaveLength(0)

      await user.click(screen.getByRole('button', { name: 'Send request' }))
      await user.click(await screen.findByRole('button', { name: 'Send to production' }))
      await waitFor(() => expect(targetCalls).toHaveLength(1))
      expect(targetCalls[0].url).toBe('https://api.example.com/v1/users?page=2')
    })

    it('judges the address it will use: a recorded production address sent to the selected staging goes straight through', async () => {
      const user = userEvent.setup()
      useUIStore.setState({ activeEnvironmentId: 'env-stg' })
      historyRows = [{ ...baseRow, url: 'https://api.example.com/v1/users?page=2', method: 'POST', request_body: '{"name":"Alice"}', request_headers: { 'Content-Type': 'application/json' } }]
      await renderAndOpen(user, 'https://api.example.com/v1/users?page=2')
      await switchToCurrentEnvironment(user)
      await screen.findByTitle('Send goes to the Staging environment')

      await user.click(screen.getByRole('button', { name: 'Send request' }))

      await waitFor(() => expect(targetCalls).toHaveLength(1))
      expect(targetCalls[0].url).toBe('https://staging.example.com/v1/users?page=2')
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('still asks as recorded for a recorded production address', async () => {
      const user = userEvent.setup()
      useUIStore.setState({ activeEnvironmentId: 'env-stg' })
      historyRows = [{ ...baseRow, url: 'https://api.example.com/v1/users', method: 'POST', request_body: '{"name":"Alice"}', request_headers: { 'Content-Type': 'application/json' } }]
      await renderAndOpen(user, 'https://api.example.com/v1/users')

      await screen.findByTitle('Send goes to the Production environment')
      await user.click(screen.getByRole('button', { name: 'Send request' }))
      expect(await screen.findByRole('dialog', { name: 'Send to a production environment?' })).toBeInTheDocument()
      expect(targetCalls).toHaveLength(0)
    })

    it('asks while a production environment’s address is still loading, on Current environment too', async () => {
      const user = userEvent.setup()
      server.use(http.get(`${API}/environments/env-prod/variables`, () => new Promise<Response>(() => {})))
      useUIStore.setState({ activeEnvironmentId: 'env-stg' })
      await renderAndOpen(user)
      await switchToCurrentEnvironment(user)

      await user.click(screen.getByRole('button', { name: 'Send request' }))

      expect(await screen.findByRole('dialog', { name: 'Send to a production environment?' })).toHaveTextContent('might go to')
      expect(targetCalls).toHaveLength(0)
    })

    it('asks when a production environment’s address failed to load, on Current environment too', async () => {
      const user = userEvent.setup()
      server.use(http.get(`${API}/environments/env-prod/variables`, () => HttpResponse.json({ message: 'boom' }, { status: 500 })))
      useUIStore.setState({ activeEnvironmentId: 'env-stg' })
      await renderAndOpen(user)
      await switchToCurrentEnvironment(user)

      await user.click(screen.getByRole('button', { name: 'Send request' }))

      expect(await screen.findByRole('dialog', { name: 'Send to a production environment?' })).toHaveTextContent('might go to')
      expect(targetCalls).toHaveLength(0)
    })

    it('falls back to the selected environment when the project has no Base URL, and asks when that is production', async () => {
      const user = userEvent.setup()
      server.use(http.get(`${API}/projects`, () => HttpResponse.json({ data: mockProjects })))
      historyRows = [{ ...baseRow, url: 'https://other.test/v1/users', method: 'POST', request_body: '{"name":"Alice"}', request_headers: { 'Content-Type': 'application/json' } }]
      await renderAndOpen(user, 'https://other.test/v1/users')
      await switchToCurrentEnvironment(user)

      await user.click(screen.getByRole('button', { name: 'Send request' }))

      expect(await screen.findByRole('dialog', { name: 'Send to a production environment?' })).toBeInTheDocument()
      expect(targetCalls).toHaveLength(0)
    })
  })
})
