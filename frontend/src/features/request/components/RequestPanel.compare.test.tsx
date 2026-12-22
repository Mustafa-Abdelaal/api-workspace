import { beforeEach, describe, expect, it } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { resetExecutionStore, useExecutionStore } from '@/stores/executionStore'
import { resetJournalStore } from '@/stores/journalStore'
import { mockUser, mockEndpoints, mockProjects } from '@/test/handlers'
import { environmentVariableQueryKey } from '@/features/variables/queries/useEnvironments'
import { CompareResponses } from './CompareResponses'
import { RequestPanel } from './RequestPanel'

// "Also send to": the same request to the selected environment and a second one, answers side by side.

const API = 'http://localhost:8000/api'
const projectId = mockProjects[0].id
const base = mockEndpoints[0] // GET /users

const environment = (id: string, name: string) => ({ id, project_id: projectId, name, is_active: id === 'env-1', created_at: '', updated_at: '' })
const variable = (envId: string, key: string, value: string) => ({ id: `${envId}-${key}`, environment_id: envId, key, value, created_at: '', updated_at: '' })

let seen: Array<{ host: string; auth: string | null }> = []

async function open({ method = 'GET', second = 'Staging', secondHasHost = true, secondHasToken = true, secondStatus = 200 }: { method?: 'GET' | 'POST'; second?: string; secondHasHost?: boolean; secondHasToken?: boolean; secondStatus?: number } = {}) {
  const endpoint = { ...base, method, auth_type: 'bearer' as const, auth_config: { type: 'bearer' as const, token: '{{token}}' } }
  const answer = (host: string, body: object, status = 200) => async ({ request }: { request: Request }) => {
    seen.push({ host, auth: request.headers.get('Authorization') })
    return HttpResponse.json(body, { status })
  }
  const secondVariables = [
    ...(secondHasToken ? [variable('env-2', 'token', 'two-token')] : []),
    ...(secondHasHost ? [variable('env-2', 'apiHost', 'two.example.com')] : []),
  ]
  server.use(
    http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [endpoint] })),
    http.get(`${API}/projects/:projectId/environments`, () => HttpResponse.json({ data: [environment('env-1', 'Dev'), environment('env-2', second)] })),
    http.get(`${API}/environments/env-1/variables`, () => HttpResponse.json({ data: [variable('env-1', 'apiHost', 'dev.example.com'), variable('env-1', 'token', 'dev-token')] })),
    http.get(`${API}/environments/env-2/variables`, () => HttpResponse.json({ data: secondVariables })),
    http.get(`${API}/projects/:projectId/default-headers`, () => HttpResponse.json({ data: [] })),
    http.all('https://dev.example.com/users', answer('dev', { total: 200, id: 1 })),
    http.all('https://two.example.com/users', answer('two', { total: '200', id: 2 }, secondStatus)),
    http.post(`${API}/endpoints/:endpointId/history`, () => HttpResponse.json({ data: null }, { status: 201 })),
  )
  useUIStore.setState({ selectedProjectId: projectId, activeEnvironmentId: 'env-1' })
  const user = userEvent.setup()
  const { queryClient } = renderWithProviders(
    <RequestPanel canEdit tab={{ type: 'endpoint', id: endpoint.id, endpointId: endpoint.id, projectId }} resolvedBaseUrl="https://{{apiHost}}" />,
  )
  await screen.findByRole('button', { name: 'Send options' })
  // The selected environment's values have arrived, so Send is not blocked on them.
  await waitFor(() => {
    expect(queryClient.getQueryData(environmentVariableQueryKey('env-1'))).toBeDefined()
    expect(queryClient.isFetching()).toBe(0)
  })
  return user
}

async function alsoSendTo(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(screen.getByRole('button', { name: 'Send options' }))
  await user.click(await screen.findByRole('menuitem', { name: `Also send to: ${name}` }))
}

describe('RequestPanel — also send to a second environment', () => {
  beforeEach(() => {
    seen = []
    resetUIStore()
    resetExecutionStore()
    resetJournalStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    localStorage.setItem('auth-storage', JSON.stringify({ state: { token: 'valid-token', user: mockUser } }))
  })

  it('sends a GET to both with each environment’s own values, without asking or switching', async () => {
    const user = await open()
    await alsoSendTo(user, 'Staging')

    const staging = await screen.findByRole('region', { name: 'Answer from Staging' })
    await waitFor(() => expect(within(staging).getByText('200', { selector: 'h3 span' })).toBeInTheDocument())
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(seen).toEqual(expect.arrayContaining([{ host: 'dev', auth: 'Bearer dev-token' }, { host: 'two', auth: 'Bearer two-token' }]))
    expect(seen).toHaveLength(2)
    expect(useUIStore.getState().activeEnvironmentId).toBe('env-1')
    expect(useUIStore.getState().compareEnvironments[projectId]).toBe('env-2')

    expect(await screen.findByText('1 shape difference')).toBeInTheDocument()
    // Named in the row itself, not only on hover.
    expect(within(staging).getByText('number → text')).not.toHaveClass('sr-only')

    await user.click(screen.getByRole('checkbox', { name: 'Also mark values' }))
    expect(screen.getByText('2 differences')).toBeInTheDocument()
    expect(within(staging).getByText('1 → 2')).toBeInTheDocument()

    // A plain Send is single again.
    await user.click(screen.getByRole('button', { name: 'Send request' }))
    await waitFor(() => expect(seen).toHaveLength(3))
    expect(screen.queryByRole('region', { name: 'Answer from Staging' })).not.toBeInTheDocument()
  })

  it('shows on its side why the second environment was not sent to, and sends nothing there', async () => {
    const user = await open({ secondHasHost: false })
    await alsoSendTo(user, 'Staging')

    const staging = await screen.findByRole('region', { name: 'Answer from Staging' })
    // A variable missing from the Base URL is caught by the URL check, which reads it lower-cased as a host.
    expect(await within(staging).findByText(/unresolved variable: \{\{apihost\}\}/)).toBeInTheDocument()
    await waitFor(() => expect(seen).toEqual([{ host: 'dev', auth: 'Bearer dev-token' }]))
  })

  it('says on its side which value the second environment lacks, and sends nothing there', async () => {
    const user = await open({ secondHasToken: false })
    await alsoSendTo(user, 'Staging')

    const staging = await screen.findByRole('region', { name: 'Answer from Staging' })
    expect(await within(staging).findByText('Not sent to Staging: {{token}} has no value there.')).toBeInTheDocument()
    await waitFor(() => expect(seen).toEqual([{ host: 'dev', auth: 'Bearer dev-token' }]))
  })

  it('counts a different status as a difference', async () => {
    const user = await open({ secondStatus: 500 })
    await alsoSendTo(user, 'Staging')

    expect(await screen.findByText('2 shape differences')).toBeInTheDocument()
  })

  it('does not show an earlier Send’s failure or stop as the new answer', async () => {
    const old = { response: null, lastExecutedRequest: null }
    useExecutionStore.setState({ tabs: { t: { ...old, status: 'error', error: 'Network Error', stopped: true } } })
    useExecutionStore.getState().startComparison('t', { id: 'env-1', name: 'Dev' }, { id: 'env-2', name: 'Staging' })

    expect(useExecutionStore.getState().tabs.t).toMatchObject({ status: 'idle', error: null, stopped: false })
  })

  it('Stop ends both sends', async () => {
    const user = await open()
    const hold = () => new Promise<never>(() => {})
    server.use(http.get('https://dev.example.com/users', hold), http.get('https://two.example.com/users', hold))
    await alsoSendTo(user, 'Staging')
    await waitFor(() => expect(useExecutionStore.getState().comparisons[base.id]?.secondState).toBe('sending'))

    await user.click(screen.getByRole('button', { name: /^stop/i }))

    for (const name of ['Dev', 'Staging']) {
      expect(await within(screen.getByRole('region', { name: `Answer from ${name}` })).findByText('Stopped')).toBeInTheDocument()
    }
  })

  it('Close comparison returns to the single response', async () => {
    const user = await open()
    await alsoSendTo(user, 'Staging')
    await screen.findByText('1 shape difference')

    await user.click(screen.getByRole('button', { name: 'Close comparison' }))

    expect(screen.queryByRole('region', { name: 'Answer from Staging' })).not.toBeInTheDocument()
    expect(useExecutionStore.getState().comparisons[base.id]).toBeUndefined()
    expect(screen.getByRole('tree', { name: 'JSON tree' })).toBeInTheDocument()
  })

  it('ignores the end of an earlier second Send', () => {
    const { startComparison, setSecondState } = useExecutionStore.getState()
    startComparison('t', { id: 'env-1', name: 'Dev' }, { id: 'env-2', name: 'Staging' })
    const { queuedAt } = useExecutionStore.getState().comparisons.t

    setSecondState('t', 'done', queuedAt - 1)
    expect(useExecutionStore.getState().comparisons.t.secondState).toBe('queued')
    setSecondState('t', 'done', queuedAt)
    expect(useExecutionStore.getState().comparisons.t.secondState).toBe('done')
  })

  it('asks before a write, naming both environments, and Cancel sends neither', async () => {
    const user = await open({ method: 'POST' })
    await alsoSendTo(user, 'Staging')

    const dialog = await screen.findByRole('dialog', { name: 'Send POST to both environments?' })
    expect(dialog).toHaveTextContent('“Dev” and in “Staging”')
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(seen).toHaveLength(0)

    await alsoSendTo(user, 'Staging')
    await user.click(await screen.findByRole('button', { name: 'Send to both' }))
    await waitFor(() => expect(seen).toHaveLength(2))
  })

  it('still confirms a write when the second environment is Production', async () => {
    const user = await open({ method: 'POST', second: 'Production' })
    await alsoSendTo(user, 'Production')
    await user.click(await screen.findByRole('button', { name: 'Send to both' }))

    const confirm = await screen.findByRole('button', { name: 'Send to production' })
    expect(seen).toHaveLength(0)
    await user.click(confirm)
    await waitFor(() => expect(seen).toHaveLength(2))
  })
})

describe('CompareResponses', () => {
  beforeEach(() => resetExecutionStore())

  const answer = (body: unknown) => ({
    status: 'success' as const,
    error: null,
    lastExecutedRequest: null,
    response: { status: 200, statusText: 'OK', headers: {}, body: JSON.stringify(body), durationMs: 1, sizeBytes: 1 },
  })
  const show = (first: unknown, second: unknown) => {
    useExecutionStore.getState().startComparison('t', { id: 'env-1', name: 'Dev' }, { id: 'env-2', name: 'Staging' })
    useExecutionStore.setState({ tabs: { t: answer(first), 't:compare': answer(second) } })
    useExecutionStore.getState().setSecondState('t', 'done')
    return renderWithProviders(<CompareResponses tabId="t" projectId={projectId} onClose={() => {}} />)
  }
  const staging = () => screen.getByRole('region', { name: 'Answer from Staging' })

  it('marks the folded rows of a body too large to open all the way', () => {
    const list = (price: unknown) => ({ data: Array.from({ length: 200 }, () => ({ price, note: 'x'.repeat(600) })) })
    show(list(1), list('1'))

    expect(screen.getByText('1 shape difference')).toBeInTheDocument()
    // Every item is folded, and each says a difference is inside.
    expect(within(staging()).getAllByText('1 inside')).toHaveLength(200)
  })

  it('does not render a body above 300 KB until asked for', async () => {
    const user = userEvent.setup()
    show({ blob: 'x'.repeat(310_000) }, { blob: 1 })

    const dev = screen.getByRole('region', { name: 'Answer from Dev' })
    expect(within(dev).queryByRole('tree')).not.toBeInTheDocument()
    expect(screen.getByText('1 shape difference')).toBeInTheDocument()

    await user.click(within(dev).getByRole('button', { name: 'Show full response anyway' }))
    expect(within(dev).getByRole('tree')).toBeInTheDocument()
  })

  it('keeps the folds, the scroll positions and the values switch when it comes back', async () => {
    const user = userEvent.setup()
    const view = show({ user: { id: 1 } }, { user: { id: 2 } })
    await user.click(screen.getByRole('checkbox', { name: 'Also mark values' }))
    await user.click(within(staging()).getByRole('button', { name: 'Collapse user' }))
    expect(within(staging()).getByText('1 inside')).toBeInTheDocument()
    staging().scrollTop = 40
    fireEvent.scroll(staging())
    const stacked = screen.getByTestId('compare-answers')
    stacked.scrollTop = 70
    fireEvent.scroll(stacked)

    view.unmount()
    renderWithProviders(<CompareResponses tabId="t" projectId={projectId} onClose={() => {}} />)

    expect(screen.getByRole('checkbox', { name: 'Also mark values' })).toBeChecked()
    expect(within(staging()).getByRole('button', { name: 'Expand user (1 field)' })).toBeInTheDocument()
    expect(staging().scrollTop).toBe(40)
    expect(screen.getByTestId('compare-answers').scrollTop).toBe(70)
  })
})
