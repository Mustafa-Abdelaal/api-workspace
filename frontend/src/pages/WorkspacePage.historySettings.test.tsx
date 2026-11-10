import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { screen, waitFor, act, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { authAreasHandler, makeAuthArea, makeAuthLogin, mockUser, mockProjects, mockEndpoints } from '@/test/handlers'
import { useExecutionStore } from '@/stores/executionStore'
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

describe('WorkspacePage — History tab, Use current settings', () => {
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

  const choice = (name: string) => screen.getByRole('radio', { name })
  const switchToCurrent = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(choice('Use current settings'))
    await screen.findByRole('list', { name: 'Current settings swapped in' })
  }

  it('offers the two ways to send above Send, as recorded by default', async () => {
    const user = userEvent.setup()
    await renderAndOpen(user)

    const group = screen.getByRole('radiogroup', { name: 'Send with' })
    expect(within(group).getAllByRole('radio').map((r) => r.getAttribute('value'))).toEqual(['recorded', 'current'])
    expect(choice('As recorded')).toBeChecked()
    expect(choice('Use current settings')).not.toBeChecked()
    expect(within(group).getByRole('radio', { name: 'As recorded' }).closest('label')).toHaveAttribute('title', expect.stringMatching(/exactly as it was sent then/))
    expect(await screen.findByText('https://staging.example.com/v1/users')).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Current settings swapped in' })).not.toBeInTheDocument()
  })

  it('moves the choice with the arrow keys and keeps the focus on it', async () => {
    const user = userEvent.setup()
    await renderAndOpen(user)

    choice('As recorded').focus()
    await user.keyboard('{ArrowRight}')

    expect(choice('Use current settings')).toBeChecked()
    expect(choice('Use current settings')).toHaveFocus()
    expect(useUIStore.getState().historySendModes[tabId]).toBe('current')
  })

  it('says each swap in plain words, names the new address and its environment, and never prints the token', async () => {
    const user = userEvent.setup()
    await renderAndOpen(user)
    await switchToCurrent(user)

    const list = screen.getByRole('list', { name: 'Current settings swapped in' })
    await waitFor(() => expect(list).toHaveTextContent('(Production)'))
    const lines = within(list).getAllByRole('listitem').map((li) => li.textContent)
    expect(lines).toEqual([
      'Address: changed from https://staging.example.com/v1/users (Staging) to https://api.example.com/v1/users (Production)',
      'Authorization: hidden in History; now sent with your Seller login',
      "Header X-Tenant: added from your project's default headers",
    ])
    expect(screen.getByText(/Send goes to/)).toHaveTextContent('https://api.example.com/v1/users (the Production environment)')
    expect(screen.getByText(/Send goes to/)).toHaveTextContent("It goes with your Seller login's authentication and the project's default headers.")
    expect(document.body.textContent).not.toContain(TOKEN)
    expect(document.body.textContent).not.toContain('acme')
  })

  it('sends to the selected environment with the login, the default headers, and the recorded headers, and saves the row with the login name and no token', async () => {
    const user = userEvent.setup()
    await renderAndOpen(user)
    await switchToCurrent(user)
    await waitFor(() => expect(screen.getByText(/Send goes to/)).toHaveTextContent('api.example.com'))
    const endpointDraft = useUIStore.getState().requestDrafts[ep1.id]
    const endpointExecution = useExecutionStore.getState().tabs[ep1.id]

    await user.click(screen.getByRole('button', { name: 'Send request' }))

    await waitFor(() => expect(targetCalls).toHaveLength(1))
    expect(targetCalls[0].url).toBe('https://api.example.com/v1/users?page=2')
    expect(targetCalls[0].headers.get('authorization')).toBe(`Bearer ${TOKEN}`)
    expect(targetCalls[0].headers.get('x-tenant')).toBe('acme')
    expect(targetCalls[0].headers.get('x-trace')).toBe('abc')

    expect(await screen.findByText(/second/)).toBeInTheDocument()
    await waitFor(() => expect(saved).toHaveLength(1))
    expect(saved[0]).toMatchObject({
      method: 'GET',
      url: 'https://api.example.com/v1/users?page=2',
      auth_login_name: 'Seller',
      request_headers: { Authorization: '[redacted]', 'X-Tenant': 'acme', 'X-Trace': 'abc' },
    })
    expect(JSON.stringify(saved[0])).not.toContain(TOKEN)

    // The strip says which way it went, and the token is nowhere on the page.
    expect(await screen.findByText(/sent again at \d{1,2}:\d{2} with your current settings · saved to History/)).toBeInTheDocument()
    expect(document.body.textContent).not.toContain(TOKEN)

    // The endpoint's own draft, save status and last Send are untouched; the mode is not saved to it.
    expect(useUIStore.getState().requestDrafts[ep1.id]).toEqual(endpointDraft)
    expect(useUIStore.getState().saveStatus[ep1.id]).not.toBe('unsaved')
    expect(useExecutionStore.getState().tabs[ep1.id]).toEqual(endpointExecution)
  })

  it('keeps a same-name recorded header ahead of the project default, and the recorded value when it is not hidden', async () => {
    const user = userEvent.setup()
    historyRows = [{ ...baseRow, request_headers: { 'X-Tenant': 'recorded-tenant', 'X-Trace': 'abc' } }]
    await renderAndOpen(user)
    await switchToCurrent(user)
    await waitFor(() => expect(screen.getByText(/Send goes to/)).toHaveTextContent('api.example.com'))

    expect(screen.queryByText(/X-Tenant/)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Send request' }))

    await waitFor(() => expect(targetCalls).toHaveLength(1))
    expect(targetCalls[0].headers.get('x-tenant')).toBe('recorded-tenant')
    expect(targetCalls[0].headers.get('authorization')).toBe(`Bearer ${TOKEN}`)
  })

  it('switches back with one Undo: the lines go, and Send goes as recorded again, with no login', async () => {
    const user = userEvent.setup()
    await renderAndOpen(user)
    await switchToCurrent(user)

    await user.click(screen.getByRole('button', { name: /Switch back to As recorded/ }))

    expect(choice('As recorded')).toBeChecked()
    // The button went with its section: focus lands on the always-visible As recorded choice, not <body>.
    await waitFor(() => expect(choice('As recorded')).toHaveFocus())
    expect(screen.queryByRole('list', { name: 'Current settings swapped in' })).not.toBeInTheDocument()
    expect(screen.queryByText('What changed from the recording')).not.toBeInTheDocument()
    await waitFor(() => expect(screen.getByText(/Send goes to/)).toHaveTextContent('https://staging.example.com/v1/users'))
  })

  it('keeps a recorded address that is none of the environments and says so', async () => {
    const user = userEvent.setup()
    historyRows = [{ ...baseRow, url: 'https://other.test/v1/users', request_headers: { 'X-Trace': 'abc' } }]
    await renderAndOpen(user, 'https://other.test/v1/users')
    await switchToCurrent(user)

    await waitFor(() =>
      expect(screen.getByRole('list', { name: 'Current settings swapped in' })).toHaveTextContent("Address: your recorded address isn't one of your environments, so it is kept"),
    )
    await user.click(screen.getByRole('button', { name: 'Send request' }))

    await waitFor(() => expect(targetCalls).toHaveLength(1))
    expect(targetCalls[0].url).toBe('https://other.test/v1/users')
    // The login and the default header are still swapped in.
    expect(targetCalls[0].headers.get('authorization')).toBe(`Bearer ${TOKEN}`)
    expect(targetCalls[0].headers.get('x-tenant')).toBe('acme')
  })

  it('says nothing was swapped when the current settings match the recording', async () => {
    const user = userEvent.setup()
    useUIStore.setState({ activeEnvironmentId: 'env-stg' })
    historyRows = [{ ...baseRow, request_headers: { 'X-Tenant': 'acme', 'X-Trace': 'abc', Authorization: `Bearer ${TOKEN}` } }]
    server.use(http.get(`${API}/projects/${projectId}/endpoints`, () =>
      HttpResponse.json({ data: mockEndpoints.filter((e) => e.project_id === projectId).map((e) => ({ ...e, auth_type: 'none' })) }),
    ))
    await renderAndOpen(user)
    await user.click(choice('Use current settings'))

    expect(await screen.findByText(/Your current settings change nothing here/)).toBeInTheDocument()
    // The line under the address names only what is really added: the endpoint has no authentication.
    const target = screen.getByText(/Send goes to/)
    expect(target).toHaveTextContent("It goes with the project's default headers.")
    expect(target).not.toHaveTextContent(/login|authentication/)
    expect(screen.queryByRole('button', { name: /Switch back to As recorded/ })).not.toBeInTheDocument()
  })

  it('shows the swapped-in defaults and login on the Headers and Auth tabs, and the replaced hidden row', async () => {
    const user = userEvent.setup()
    await renderAndOpen(user)
    await switchToCurrent(user)

    await user.click((await screen.findAllByRole('tab', { name: /^Headers/ }))[0])
    expect(await screen.findByText('X-Tenant')).toBeInTheDocument()
    expect(screen.getByLabelText('Project-inherited auth header')).toBeInTheDocument()
    expect(screen.getByText('replaced')).toBeInTheDocument()
    expect(screen.queryByText(TOKEN)).not.toBeInTheDocument()

    await user.click(screen.getAllByRole('tab', { name: /^Auth/ })[0])
    expect(screen.getByText(/Send uses your Seller login/)).toBeInTheDocument()
    expect(screen.queryByText(/Send as recorded adds no authentication/)).not.toBeInTheDocument()

    await user.click(choice('As recorded'))
    expect(screen.getByText(/Send as recorded adds no authentication/)).toBeInTheDocument()
  })

  it('masks a value typed over another hidden header, and prints neither it nor the token in What changed or the saved row', async () => {
    const user = userEvent.setup()
    historyRows = [{ ...baseRow, request_headers: { Authorization: '[redacted]', 'X-Client': '[redacted]', 'X-Trace': 'abc' } }]
    await renderAndOpen(user)
    await switchToCurrent(user)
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
  })

  it('sends a retyped Authorization as typed, saves it masked with no login name, and prints it nowhere', async () => {
    const user = userEvent.setup()
    await renderAndOpen(user)
    await switchToCurrent(user)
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

  it('has the strip follow the Send that was made, not the choice made after it', async () => {
    const user = userEvent.setup()
    await renderAndOpen(user)
    await switchToCurrent(user)
    await user.click(screen.getByRole('button', { name: 'Send request' }))
    expect(await screen.findByText(/sent again at \d{1,2}:\d{2} with your current settings · saved to History/)).toBeInTheDocument()

    await user.click(choice('As recorded'))

    expect(choice('As recorded')).toBeChecked()
    expect(screen.getByText(/sent again at \d{1,2}:\d{2} with your current settings/)).toBeInTheDocument()
  })

  it('still stops a hidden header that nothing in the current settings replaces', async () => {
    const user = userEvent.setup()
    historyRows = [{ ...baseRow, request_headers: { 'X-Client': '[redacted]' } }]
    await renderAndOpen(user)
    await switchToCurrent(user)

    await user.click(screen.getByRole('button', { name: 'Send request' }))

    const note = await screen.findByRole('alert')
    expect(note).toHaveTextContent('X-Client')
    expect(note).toHaveTextContent('[redacted]')
    expect(targetCalls).toHaveLength(0)
    expect(saved).toHaveLength(0)
  })

  it('offers Use current settings in the paused note when the hidden header is the login\'s own, and switches without sending', async () => {
    const user = userEvent.setup()
    await renderAndOpen(user)

    await user.click(screen.getByRole('button', { name: 'Send request' }))

    const note = await screen.findByRole('alert')
    expect(note).toHaveTextContent('Authorization')
    await waitFor(() => expect(note).toHaveTextContent("Or send it with your current settings, which add your Seller login's authentication instead."))
    expect(within(note).getByRole('button', { name: 'Send anyway' })).toBeInTheDocument()

    await user.click(within(note).getByRole('button', { name: 'Use current settings' }))

    await waitFor(() => expect(choice('Use current settings')).toBeChecked())
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(targetCalls).toHaveLength(0)
    expect(saved).toHaveLength(0)
  })

  it('does not offer Use current settings for a hidden header the current settings would not replace', async () => {
    const user = userEvent.setup()
    historyRows = [{ ...baseRow, request_headers: { 'X-Client': '[redacted]' } }]
    await renderAndOpen(user)

    await user.click(screen.getByRole('button', { name: 'Send request' }))

    const note = await screen.findByRole('alert')
    expect(note).toHaveTextContent('X-Client')
    expect(within(note).queryByRole('button', { name: 'Use current settings' })).not.toBeInTheDocument()
    expect(note).not.toHaveTextContent('Or send it with your current settings')
  })

  it('resets to As recorded when the tab is closed and opened again', async () => {
    const user = userEvent.setup()
    await renderAndOpen(user)
    await switchToCurrent(user)
    expect(useUIStore.getState().historySendModes[tabId]).toBe('current')

    act(() => useUIStore.getState().closeTab(tabId))
    expect(useUIStore.getState().historySendModes[tabId]).toBeUndefined()
    await user.click(screen.getByRole('tab', { name: 'History' }))
    await user.click(await screen.findByText(recordedUrl))
    await user.click(screen.getByRole('button', { name: /Open in new tab/ }))
    await screen.findByRole('radiogroup', { name: 'Send with' })

    expect(choice('As recorded')).toBeChecked()
  })

  describe('production guard', () => {
    beforeEach(() => {
      historyRows = [{ ...baseRow, method: 'POST', request_body: '{"name":"Alice"}', request_headers: { 'Content-Type': 'application/json' } }]
    })

    it('asks before a write to the selected production environment, and sends nothing until confirmed', async () => {
      const user = userEvent.setup()
      await renderAndOpen(user)
      await switchToCurrent(user)
      await waitFor(() => expect(screen.getByText(/Send goes to/)).toHaveTextContent('(the Production environment)'))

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
      await switchToCurrent(user)
      await waitFor(() => expect(screen.getByText(/Send goes to/)).toHaveTextContent('(the Staging environment)'))

      await user.click(screen.getByRole('button', { name: 'Send request' }))

      await waitFor(() => expect(targetCalls).toHaveLength(1))
      expect(targetCalls[0].url).toBe('https://staging.example.com/v1/users?page=2')
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('does not ask for a read, and still asks as recorded for a recorded production address', async () => {
      const user = userEvent.setup()
      useUIStore.setState({ activeEnvironmentId: 'env-stg' })
      historyRows = [{ ...baseRow, url: 'https://api.example.com/v1/users', method: 'POST', request_body: '{"name":"Alice"}', request_headers: { 'Content-Type': 'application/json' } }]
      await renderAndOpen(user, 'https://api.example.com/v1/users')

      await waitFor(() => expect(screen.getByText(/Send goes to/)).toHaveTextContent('(the Production environment)'))
      await user.click(screen.getByRole('button', { name: 'Send request' }))
      expect(await screen.findByRole('dialog', { name: 'Send to a production environment?' })).toBeInTheDocument()
      expect(targetCalls).toHaveLength(0)
    })

    it('asks while a production environment’s address is still loading, in the current settings too', async () => {
      const user = userEvent.setup()
      server.use(http.get(`${API}/environments/env-prod/variables`, () => new Promise<Response>(() => {})))
      useUIStore.setState({ activeEnvironmentId: 'env-stg' })
      await renderAndOpen(user)
      await user.click(choice('Use current settings'))

      await user.click(screen.getByRole('button', { name: 'Send request' }))

      expect(await screen.findByRole('dialog', { name: 'Send to a production environment?' })).toHaveTextContent('might go to')
      expect(targetCalls).toHaveLength(0)
    })

    it('asks when a production environment’s address failed to load, in the current settings too', async () => {
      const user = userEvent.setup()
      server.use(http.get(`${API}/environments/env-prod/variables`, () => HttpResponse.json({ message: 'boom' }, { status: 500 })))
      useUIStore.setState({ activeEnvironmentId: 'env-stg' })
      await renderAndOpen(user)
      await user.click(choice('Use current settings'))

      await user.click(screen.getByRole('button', { name: 'Send request' }))

      expect(await screen.findByRole('dialog', { name: 'Send to a production environment?' })).toHaveTextContent('might go to')
      expect(targetCalls).toHaveLength(0)
    })

    it('falls back to the selected environment when the project has no Base URL, and asks when that is production', async () => {
      const user = userEvent.setup()
      server.use(http.get(`${API}/projects`, () => HttpResponse.json({ data: mockProjects })))
      historyRows = [{ ...baseRow, url: 'https://other.test/v1/users', method: 'POST', request_body: '{"name":"Alice"}', request_headers: { 'Content-Type': 'application/json' } }]
      await renderAndOpen(user, 'https://other.test/v1/users')
      await user.click(choice('Use current settings'))

      await user.click(screen.getByRole('button', { name: 'Send request' }))

      expect(await screen.findByRole('dialog', { name: 'Send to a production environment?' })).toBeInTheDocument()
      expect(targetCalls).toHaveLength(0)
    })
  })
})
