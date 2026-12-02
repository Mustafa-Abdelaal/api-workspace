import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { toast } from 'sonner'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { useExecutionStore, resetExecutionStore } from '@/stores/executionStore'
import { mockUser, mockEndpoints, mockProjects } from '@/test/handlers'
import { playEffect } from '@/lib/sakuga'
import { RequestPanel } from './RequestPanel'
import type { WorkspaceTab } from '@/lib/store'

vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(() => Promise.resolve()), stopEffects: vi.fn() }))

const API = 'http://localhost:8000/api'
const projectId = mockProjects[0].id
const ep1 = mockEndpoints[0]
const workspaceTab: WorkspaceTab = { type: 'endpoint', id: ep1.id, endpointId: ep1.id, projectId }

function calls(kind: string) {
  return vi.mocked(playEffect).mock.calls.filter((call) => call[1] === kind)
}

describe('RequestPanel anime effects', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetUIStore()
    resetExecutionStore()
    localStorage.setItem('auth-storage', JSON.stringify({ state: { token: 'valid-token', user: mockUser } }))
    vi.mocked(playEffect).mockClear()
  })

  it('subtab-switch plays on the clicked tab, from the tab that was showing, only when it changes', async () => {
    const user = userEvent.setup()
    renderWithProviders(<RequestPanel canEdit tab={workspaceTab} />)
    await screen.findByRole('combobox', { name: 'HTTP method' })
    const strip = screen.getByRole('tablist', { name: 'Request sections' })
    const params = screen.getByRole('tab', { name: /^Params/ })
    const headers = screen.getByRole('tab', { name: /^Headers/ })
    expect(params).toHaveAttribute('aria-selected', 'true')

    await user.click(params)
    expect(calls('subtab-switch')).toHaveLength(0)

    await user.click(headers)
    expect(calls('subtab-switch')).toHaveLength(1)
    expect(calls('subtab-switch')[0][0]).toBe(headers)
    expect(calls('subtab-switch')[0][2]).toEqual({ from: params })

    await user.click(screen.getByRole('tab', { name: /^Auth/ }))
    expect(calls('subtab-switch')).toHaveLength(2)
    expect(strip).toContainElement(calls('subtab-switch')[1][0] as HTMLElement)
  })

  it('subtab-switch also plays when a note opens a tab for you (the blocked-Send path-param link)', async () => {
    const user = userEvent.setup()
    useUIStore.setState({
      requestDrafts: { [ep1.id]: { method: 'GET', url: 'https://example.com/cart/:cart', headers: [], body: '' } },
      activeSubTab: { [ep1.id]: 'headers' },
    })
    renderWithProviders(<RequestPanel canEdit tab={workspaceTab} />)
    await screen.findByRole('combobox', { name: 'HTTP method' })
    await user.click(screen.getByRole('button', { name: 'Send request' }))
    await screen.findByText(/Send blocked/i)
    const headers = screen.getByRole('tab', { name: /^Headers/ })

    await user.click(screen.getByRole('button', { name: ':cart' }))

    expect(calls('subtab-switch')).toHaveLength(1)
    expect(calls('subtab-switch')[0][0]).toBe(screen.getByRole('tab', { name: /^Params/ }))
    expect(calls('subtab-switch')[0][2]).toEqual({ from: headers })
  })

  it('subtab-switch does not switch the body mode', async () => {
    const user = userEvent.setup()
    renderWithProviders(<RequestPanel canEdit tab={workspaceTab} />)
    await screen.findByRole('combobox', { name: 'HTTP method' })
    const before = useUIStore.getState().bodyModes[workspaceTab.id]
    await user.click(screen.getByRole('tab', { name: /^Headers/ }))
    expect(useUIStore.getState().bodyModes[workspaceTab.id]).toEqual(before)
  })

  describe('Get new token', () => {
    const authCodeEndpoint = {
      ...ep1,
      auth_type: 'oauth2' as const,
      auth_config: {
        type: 'oauth2' as const,
        grant_type: 'authorization_code' as const,
        auth_url: 'https://auth.example.com/authorize',
        token_url: 'https://auth.example.com/token',
        client_id: 'app',
      },
    }

    async function renderWith401(tokenResponse: () => Response) {
      server.use(
        http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [authCodeEndpoint, ...mockEndpoints.slice(1)] })),
        http.post('https://auth.example.com/token', tokenResponse),
      )
      window.electronAPI!.oauth2Authorize = vi.fn(async (authUrl: string) => ({
        state: new URL(authUrl).searchParams.get('state'), code: 'c', error: null, error_description: null,
      }))
      useExecutionStore.setState({
        tabs: {
          [ep1.id]: {
            status: 'success',
            response: { status: 401, statusText: 'Unauthorized', headers: {}, body: '{}', durationMs: 5 },
            error: null,
            lastExecutedRequest: null,
          },
        },
      })
      renderWithProviders(<RequestPanel canEdit tab={workspaceTab} />)
      await screen.findByRole('combobox', { name: 'HTTP method' })
      return userEvent.setup()
    }

    it('token-refresh plays on the button after the token was stored', async () => {
      const user = await renderWith401(() => HttpResponse.json({ access_token: 'fresh' }))
      const button = await screen.findByRole('button', { name: 'Get new token' })
      await user.click(button)
      await waitFor(() => expect(calls('token-refresh')).toHaveLength(1))
      expect(calls('token-refresh')[0][0]).toBe(button)
    })

    it('token-refresh stays silent when the sign-in fails', async () => {
      const failed = vi.spyOn(toast, 'error').mockImplementation(() => 'id')
      const user = await renderWith401(() => HttpResponse.json({ error: 'invalid_grant' }, { status: 400 }))
      await user.click(await screen.findByRole('button', { name: 'Get new token' }))
      await waitFor(() => expect(failed).toHaveBeenCalledOnce())
      failed.mockRestore()
      expect(calls('token-refresh')).toHaveLength(0)
    })
  })
})
