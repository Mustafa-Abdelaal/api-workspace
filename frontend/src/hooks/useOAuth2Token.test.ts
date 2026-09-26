import { beforeEach, describe, expect, it } from 'vitest'
import { act, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderHookWithProviders } from '@/test/renderWithProviders'
import { resetUIStore } from '@/lib/store'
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
})
