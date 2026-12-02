import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { toast } from 'sonner'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore } from '@/lib/store'
import { useEndpointSelection } from '@/lib/endpointSelectionStore'
import { mockEndpoints, mockProjects, mockUser } from '@/test/handlers'
import { playEffect } from '@/lib/sakuga'
import { EndpointSelectionBar } from './EndpointSelectionBar'

vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(() => Promise.resolve()), stopEffects: vi.fn() }))

const API = 'http://localhost:8000/api'
const PROJECT_ID = mockProjects[0].id

describe('EndpointSelectionBar anime effects', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    useUIStore.setState({ openTabs: [], activeTabId: null })
    useEndpointSelection.setState({ ids: [], anchorId: null })
    vi.mocked(playEffect).mockClear()
  })

  it('the Undo on the bulk-move toast plays undo on the pressed button', async () => {
    const user = userEvent.setup()
    const toastSuccessSpy = vi.spyOn(toast, 'success')
    server.use(
      http.patch(`${API}/endpoints/:id`, async ({ request }) =>
        HttpResponse.json({ data: { ...mockEndpoints[0], ...((await request.json()) as object) } }),
      ),
    )
    useEndpointSelection.getState().toggle(mockEndpoints[0].id)
    useEndpointSelection.getState().toggle(mockEndpoints[1].id)
    renderWithProviders(<EndpointSelectionBar projectId={PROJECT_ID} />)
    await user.click(await screen.findByRole('button', { name: 'Move to…' }))
    await screen.findByRole('dialog', { name: /Move/i })
    await user.click(await screen.findByRole('option', { name: 'Users' }))
    await waitFor(() => expect(toastSuccessSpy).toHaveBeenCalled())
    expect(vi.mocked(playEffect).mock.calls.filter((call) => call[1] === 'undo')).toHaveLength(0)
    const [, options] = toastSuccessSpy.mock.calls[0] as Parameters<typeof toast.success>
    const pressed = document.createElement('button')
    ;(options?.action as unknown as { onClick: (e: unknown) => void }).onClick({ currentTarget: pressed })
    const undos = vi.mocked(playEffect).mock.calls.filter((call) => call[1] === 'undo')
    expect(undos).toHaveLength(1)
    expect(undos[0][0]).toBe(pressed)
    toastSuccessSpy.mockRestore()
  })
})
