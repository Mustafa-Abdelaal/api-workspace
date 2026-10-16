import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderHookWithProviders } from '@/test/renderWithProviders'
import { resetUIStore, useUIStore } from '@/lib/store'
import { useAuthStore } from '@/lib/authStore'
import { mockToken, mockUser, mockVariableOverrides, setMockVariableOverrides } from '@/test/handlers'
import { variableOverrideQueryKey } from '@/features/variables/queries/usePersonalVariables'
import { useJournalStore, resetJournalStore } from '@/stores/journalStore'
import type { AuthConfig } from '@/lib/authInjector'
import { useOAuth2Token } from './useOAuth2Token'

const TOKEN_URL = 'https://auth.example.com/token'
const CONFIG: AuthConfig = { type: 'oauth2', token_url: TOKEN_URL, client_id: 'app', client_secret: 'shh', token_variable: 'svc_token' }

async function renderReady(projectId: string | null = 'proj-1') {
  const rendered = renderHookWithProviders(() => useOAuth2Token({ projectId, endpointId: null }))
  if (projectId) {
    await waitFor(() => expect(rendered.queryClient.getQueryData(variableOverrideQueryKey(projectId))).toBeDefined())
  }
  return rendered
}

describe('useOAuth2Token', () => {
  beforeEach(() => {
    resetUIStore()
    resetJournalStore()
    useAuthStore.setState({ token: mockToken, user: mockUser })
  })

  it('with no endpoint, records the unmasked exchange in the client-only journal as a token request', async () => {
    server.use(http.post(TOKEN_URL, () => HttpResponse.json({ access_token: 'at-1' })))
    const { result } = await renderReady()

    let outcome: unknown
    await act(async () => { outcome = await result.current.fetchToken(CONFIG) })

    expect(outcome).toEqual({ ok: true })
    expect(mockVariableOverrides.find((o) => o.key === 'svc_token')?.value).toBe('at-1')
    const [entry] = useJournalStore.getState().entries
    expect(entry).toMatchObject({ kind: 'oauth2_token', method: 'POST', url: TOKEN_URL, status: 200 })
    expect(entry.request.headers.Authorization).toBe(`Basic ${btoa('app:shh')}`)
    expect(entry.response.body).toContain('at-1')
  })

  it('reports a failure without storing a token', async () => {
    server.use(http.post(TOKEN_URL, () => HttpResponse.json({ error: 'invalid_scope', error_description: 'Nope' }, { status: 400 })))
    const { result } = await renderReady()

    let outcome: unknown
    await act(async () => { outcome = await result.current.fetchToken(CONFIG) })

    expect(outcome).toEqual({ ok: false, error: 'Token request failed (400) — invalid_scope: Nope' })
    expect(result.current.error).toBe('Token request failed (400) — invalid_scope: Nope')
    expect(mockVariableOverrides).toHaveLength(0)
  })

  it('a stopped fetch ends without a token, an error or a journal entry', async () => {
    server.use(
      http.post(TOKEN_URL, async () => {
        await new Promise((resolve) => setTimeout(resolve, 5_000))
        return HttpResponse.json({ access_token: 'late' })
      }),
    )
    const { result } = await renderReady()
    const controller = new AbortController()

    let pending!: Promise<unknown>
    act(() => { pending = result.current.fetchToken(CONFIG, controller.signal) })
    await waitFor(() => expect(result.current.isPending).toBe(true))
    controller.abort()
    let outcome: unknown
    await act(async () => { outcome = await pending })

    expect(outcome).toEqual({ ok: false, error: 'Request cancelled' })
    expect(result.current.error).toBeNull()
    expect(result.current.isPending).toBe(false)
    expect(mockVariableOverrides).toHaveLength(0)
    expect(useJournalStore.getState().entries).toHaveLength(0)
  })

  describe('Authorization Code, browser build', () => {
    const AUTH_CODE_CONFIG: AuthConfig = {
      type: 'oauth2', grant_type: 'authorization_code', auth_url: 'https://auth.example.com/authorize',
      token_url: TOKEN_URL, client_id: 'app', token_variable: 'svc_token',
    }
    let popup: { close: ReturnType<typeof vi.fn>; opener: unknown; location: { href: string } }
    let open: ReturnType<typeof vi.spyOn>
    let savedElectronAPI: unknown

    beforeEach(() => {
      savedElectronAPI = (window as { electronAPI?: unknown }).electronAPI
      delete (window as { electronAPI?: unknown }).electronAPI
      popup = { close: vi.fn(), opener: window, location: { href: 'about:blank' } }
      open = vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window)
    })

    afterEach(() => {
      open.mockRestore()
      ;(window as { electronAPI?: unknown }).electronAPI = savedElectronAPI
    })

    it('Stop ends the waiting sign-in: no token request, no error, nothing stored', async () => {
      let tokenCalls = 0
      server.use(http.post(TOKEN_URL, () => { tokenCalls++; return HttpResponse.json({ access_token: 'x' }) }))
      const { result } = await renderReady()
      const controller = new AbortController()

      let pending!: Promise<unknown>
      act(() => { pending = result.current.fetchToken(AUTH_CODE_CONFIG, controller.signal) })
      await waitFor(() => expect(open).toHaveBeenCalled())
      controller.abort()
      let outcome: unknown
      await act(async () => { outcome = await pending })

      expect(outcome).toEqual({ ok: false, error: 'Request cancelled' })
      expect(popup.close).toHaveBeenCalled()
      expect(result.current.error).toBeNull()
      expect(tokenCalls).toBe(0)
      expect(mockVariableOverrides).toHaveLength(0)
    })
  })

  it('needs a project to store the token in', async () => {
    const { result } = await renderReady(null)

    let outcome: unknown
    await act(async () => { outcome = await result.current.fetchToken(CONFIG) })

    expect(outcome).toMatchObject({ ok: false })
  })

  it('Clear token deletes the stored override', async () => {
    setMockVariableOverrides('proj-1', [{ key: 'svc_token', value: 'old' }])
    const { result } = await renderReady()
    await waitFor(() => expect(result.current.storedToken(CONFIG)).toBe('old'))

    await act(async () => { await result.current.clearToken(CONFIG) })

    expect(mockVariableOverrides).toHaveLength(0)
    await waitFor(() => expect(result.current.storedToken(CONFIG)).toBeNull())
  })

  it("Clear token also deletes a stale all-environments token, not only the active environment's", async () => {
    server.use(
      http.get('http://localhost:8000/api/projects/proj-1/environments', () =>
        HttpResponse.json({
          data: [{ id: 'env-1', project_id: 'proj-1', name: 'Staging', is_active: true, created_at: '', updated_at: '' }],
        }),
      ),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId: 'env-1' })
    setMockVariableOverrides('proj-1', [
      { key: 'svc_token', value: 'legacy-everywhere' },
      { key: 'svc_token', value: 'staging-token', environment_id: 'env-1' },
      { key: 'svc_token', value: 'production-token', environment_id: 'env-2' },
    ])
    const { result } = await renderReady()
    await waitFor(() => expect(result.current.storedToken(CONFIG)).toBe('staging-token'))

    await act(async () => { await result.current.clearToken(CONFIG) })

    expect(mockVariableOverrides.map(({ value }) => value)).toEqual(['production-token'])
    await waitFor(() => expect(result.current.storedToken(CONFIG)).toBeNull())
  })
})
