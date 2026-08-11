import { beforeEach, describe, expect, it } from 'vitest'
import { waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderHookWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { mockUser } from '@/test/handlers'
import { useGoverningEnvironment } from './useGoverningEnvironment'

const API = 'http://localhost:8000/api'

describe('useGoverningEnvironment', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('returns null environment when no activeEnvironmentId is set', async () => {
    server.use(http.get(`${API}/projects/proj-1/environments`, () => HttpResponse.json({ data: [] })))

    const { result } = renderHookWithProviders(() => useGoverningEnvironment('proj-1'))

    await waitFor(() => expect(result.current.environmentId).toBeNull())
    expect(result.current.environment).toBeNull()
  })

  it("returns the environment when activeEnvironmentId belongs to the given project's environment list", async () => {
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [{ id: 'env-1', project_id: 'proj-1', name: 'Storefront Dev', is_active: true, created_at: '', updated_at: '' }] }),
      ),
    )
    useUIStore.setState({ activeEnvironmentId: 'env-1' })

    const { result } = renderHookWithProviders(() => useGoverningEnvironment('proj-1'))

    await waitFor(() => expect(result.current.environmentId).toBe('env-1'))
    expect(result.current.environment?.name).toBe('Storefront Dev')
  })

  it("returns null when activeEnvironmentId belongs to a different project (cross-project leak guard)", async () => {
    // `env-2` is a real environment, just not one that belongs to `proj-1` — it must not
    // silently govern a request scoped to `proj-1` (Phase 6.2 P0-6).
    server.use(http.get(`${API}/projects/proj-1/environments`, () => HttpResponse.json({ data: [] })))
    useUIStore.setState({ activeEnvironmentId: 'env-2' })

    const { result } = renderHookWithProviders(() => useGoverningEnvironment('proj-1'))

    await waitFor(() => expect(result.current.environmentId).toBeNull())
    expect(result.current.environment).toBeNull()
  })
})
