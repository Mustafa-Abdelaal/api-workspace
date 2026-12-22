import { beforeEach, describe, expect, it } from 'vitest'
import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { resetExecutionStore } from '@/stores/executionStore'
import { mockUser, mockEndpoints, mockProjects } from '@/test/handlers'
import { RequestPanel } from './RequestPanel'
import type { WorkspaceTab } from '@/lib/store'
import type { Endpoint } from '@/types/endpoint'

const API = 'http://localhost:8000/api'
const projectId = mockProjects[0].id
const ep1 = mockEndpoints[0] // GET /users
const ep2 = mockEndpoints[1] // POST /users

function tab(endpoint: typeof ep1): WorkspaceTab {
  return { type: 'endpoint', id: endpoint.id, endpointId: endpoint.id, projectId }
}
function historyTab(endpoint: typeof ep1): WorkspaceTab {
  return { type: 'history', id: `history:${endpoint.id}`, endpointId: endpoint.id, projectId, historyEntryId: 'entry-1' }
}

async function waitForEndpointLoaded() {
  await screen.findByRole('combobox', { name: 'HTTP method' })
}

describe('RequestPanel — pasting a cURL command into the address', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetUIStore()
    resetExecutionStore()
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
    )
  })

  it('fills an endpoint tab from a pasted command', async () => {
    const user = userEvent.setup()
    renderWithProviders(<RequestPanel canEdit tab={tab(ep1)} />)
    await waitForEndpointLoaded()
    act(() => useUIStore.getState().setDraftUrl(ep1.id, ''))

    await user.click(screen.getByRole('combobox', { name: 'Request URL' }))
    await user.paste(`curl -X POST 'https://x.test/a?page=2' -H 'A: b' -d '{"k":1}'`)

    const state = useUIStore.getState()
    const draft = state.requestDrafts[ep1.id]
    expect(draft.method).toBe('POST')
    expect(draft.url).toBe('https://x.test/a?page=2')
    expect(draft.headers.map(({ key, value }) => ({ key, value }))).toEqual([{ key: 'A', value: 'b' }])
    expect(draft.body).toBe('{"k":1}')
    expect(state.queryParamDrafts[ep1.id]).toEqual([{ key: 'page', value: '2', enabled: true }])
  })

  it('leaves a History tab alone — the command stays as text and the method is unchanged', async () => {
    const user = userEvent.setup()
    const history = historyTab(ep1)
    useUIStore.setState({
      requestDrafts: { [history.id]: { method: 'GET', url: '', headers: [], body: '' } },
    })
    renderWithProviders(<RequestPanel canEdit tab={history} />)
    await waitForEndpointLoaded()

    const command = `curl -X POST 'https://x.test/a?page=2' -H 'A: b' -d '{"k":1}'`
    await user.click(screen.getByRole('combobox', { name: 'Request URL' }))
    await user.paste(command)

    const draft = useUIStore.getState().requestDrafts[history.id]
    expect(draft.method).toBe('GET')
    expect(draft.url).toBe(command)
    expect(draft.headers).toEqual([])
    expect(draft.body).toBe('')
  })

  it('saves the pasted query string even while another sub-tab is open', async () => {
    const payloads: Record<string, unknown>[] = []
    let currentEndpoint: Endpoint = ep2
    server.use(
      http.patch(`${API}/endpoints/:id`, async ({ request }) => {
        const payload = (await request.json()) as Record<string, unknown>
        payloads.push(payload)
        currentEndpoint = { ...ep2, ...payload, updated_at: '2026-05-28T00:00:00.000000Z' } as Endpoint
        return HttpResponse.json({ data: currentEndpoint })
      }),
      http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [currentEndpoint] })),
    )
    const user = userEvent.setup()
    renderWithProviders(<RequestPanel canEdit tab={tab(ep2)} />)
    await waitForEndpointLoaded()
    // A POST endpoint opens on Body, so ParamsEditor is not mounted.
    expect(useUIStore.getState().activeSubTab[ep2.id]).toBe('body')
    expect(screen.queryByRole('tab', { name: 'Params', selected: true })).not.toBeInTheDocument()
    act(() => useUIStore.getState().setDraftUrl(ep2.id, ''))

    await user.click(screen.getByRole('combobox', { name: 'Request URL' }))
    await user.paste(`curl -X POST 'https://x.test/a?page=2' -H 'A: b' -d '{"k":1}'`)
    await waitFor(() => expect(useUIStore.getState().saveStatus[ep2.id]).toBe('unsaved'))

    await user.keyboard('{Control>}s{/Control}')
    await waitFor(() => expect(useUIStore.getState().saveStatus[ep2.id]).toBe('saved'))

    expect(payloads).toHaveLength(1)
    expect(payloads[0].query_params).toEqual([{ key: 'page', value: '2', enabled: true }])
  })
})
