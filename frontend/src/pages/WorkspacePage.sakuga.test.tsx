import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { mockUser, mockProjects } from '@/test/handlers'
import { playEffect } from '@/lib/sakuga'
import { WorkspacePage } from './WorkspacePage'

vi.mock('@/lib/sakuga', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/sakuga')>()),
  playEffect: vi.fn(() => Promise.resolve()),
}))

const API = 'http://localhost:8000/api'

function calls(kind: string) {
  return vi.mocked(playEffect).mock.calls.filter((call) => call[1] === kind)
}

describe('WorkspacePage anime effects', () => {
  beforeEach(() => {
    resetUIStore()
    vi.mocked(playEffect).mockClear()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    localStorage.setItem('auth-storage', JSON.stringify({ state: { token: 'valid-token', user: mockUser } }))
    server.use(http.get(`${API}/projects`, () => HttpResponse.json({ data: [mockProjects[0]] })))
  })

  it('first-welcome plays on the first-run auto-open, once per browser; empty-appear once per appearance', async () => {
    const view = renderWithProviders(<WorkspacePage />)
    await waitFor(() => expect(useUIStore.getState().selectedProjectId).toBe(mockProjects[0].id))
    await waitFor(() => expect(calls('first-welcome')).toHaveLength(1))
    expect(calls('first-welcome')[0][0]).toBe(screen.getByRole('main'))
    expect(calls('empty-appear')).toHaveLength(1)

    view.unmount()
    resetUIStore()
    renderWithProviders(<WorkspacePage />)
    await waitFor(() => expect(useUIStore.getState().selectedProjectId).toBe(mockProjects[0].id))
    expect(calls('first-welcome')).toHaveLength(1)
    expect(calls('empty-appear')).toHaveLength(2)
  })
})
