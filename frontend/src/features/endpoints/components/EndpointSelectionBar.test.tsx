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
import { mockEndpoints, mockFolders, mockProjects, mockUser } from '@/test/handlers'
import { EndpointSelectionBar } from './EndpointSelectionBar'

const API = 'http://localhost:8000/api'
const PROJECT_ID = mockProjects[0].id

function renderBar() {
  return renderWithProviders(<EndpointSelectionBar projectId={PROJECT_ID} />)
}

describe('EndpointSelectionBar', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    useUIStore.setState({ openTabs: [], activeTabId: null })
    useEndpointSelection.setState({ ids: [], anchorId: null })
    localStorage.setItem('auth-storage', JSON.stringify({ state: { token: 'valid-token', user: mockUser } }))
  })

  it('renders nothing with an empty selection', async () => {
    renderBar()
    await waitFor(() => expect(screen.queryByRole('toolbar', { name: 'Selected endpoints' })).not.toBeInTheDocument())
  })

  it('shows count 2, Move to… and Clear selection when two ids selected', async () => {
    useEndpointSelection.getState().toggle(mockEndpoints[0].id)
    useEndpointSelection.getState().toggle(mockEndpoints[1].id)
    renderBar()
    await waitFor(() => expect(screen.getByRole('toolbar', { name: 'Selected endpoints' })).toBeInTheDocument())
    expect(screen.getByText('2')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Move to…' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Clear selection' })).toBeInTheDocument()
  })

  it('Clear selection empties the store', async () => {
    const user = userEvent.setup()
    useEndpointSelection.getState().toggle(mockEndpoints[0].id)
    renderBar()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Clear selection' })).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Clear selection' }))
    expect(useEndpointSelection.getState().ids).toEqual([])
  })

  it('moves both endpoints on pick, with correct orders, toast and cleared selection', async () => {
    const user = userEvent.setup()
    const toastSuccessSpy = vi.spyOn(toast, 'success')
    const patches: unknown[] = []
    server.use(
      http.patch(`${API}/endpoints/:id`, async ({ request }) => {
        const body = await request.json()
        patches.push(body)
        return HttpResponse.json({ data: { ...mockEndpoints[0], ...(body as object) } })
      }),
    )
    useEndpointSelection.getState().toggle(mockEndpoints[0].id)
    useEndpointSelection.getState().toggle(mockEndpoints[1].id)
    renderBar()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Move to…' })).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Move to…' }))
    await screen.findByRole('dialog', { name: /Move/i })
    await user.click(await screen.findByRole('option', { name: 'Users' }))
    await waitFor(() => expect(patches).toHaveLength(2))
    // target folder empty in mock? Users folder has no endpoints; order 0 and 1
    expect(patches[0]).toMatchObject({ folder_id: mockFolders[0].id, order: 0 })
    expect(patches[1]).toMatchObject({ folder_id: mockFolders[0].id, order: 1 })
    await waitFor(() => expect(toastSuccessSpy).toHaveBeenCalled())
    const msg = toastSuccessSpy.mock.calls[0][0]
    expect(msg).toBe(`Moved 2 endpoints to Users`)
    await waitFor(() => expect(useEndpointSelection.getState().ids).toEqual([]))
    toastSuccessSpy.mockRestore()
  })

  it('Undo sends PATCHes returning endpoints to old folder and order', async () => {
    const user = userEvent.setup()
    const toastSuccessSpy = vi.spyOn(toast, 'success')
    const patches: unknown[] = []
    server.use(
      http.patch(`${API}/endpoints/:id`, async ({ request }) => {
        const body = await request.json()
        patches.push(body)
        return HttpResponse.json({ data: { ...mockEndpoints[0], ...(body as object) } })
      }),
    )
    useEndpointSelection.getState().toggle(mockEndpoints[0].id)
    useEndpointSelection.getState().toggle(mockEndpoints[1].id)
    renderBar()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Move to…' })).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Move to…' }))
    await screen.findByRole('dialog', { name: /Move/i })
    await user.click(await screen.findByRole('option', { name: 'Users' }))
    await waitFor(() => expect(patches).toHaveLength(2))
    const [, options] = toastSuccessSpy.mock.calls[0] as [unknown, { action?: { onClick: (e: unknown) => void } }]
    const action = options?.action as { onClick: (e: unknown) => void }
    action.onClick(undefined)
    await waitFor(() => expect(patches).toHaveLength(4))
    expect(patches[2]).toMatchObject({ folder_id: null, order: 0 })
    expect(patches[3]).toMatchObject({ folder_id: null, order: 1 })
    toastSuccessSpy.mockRestore()
  })

  it('a selected endpoint already in target folder is not PATCHed', async () => {
    const user = userEvent.setup()
    // make first endpoint already in Users folder
    server.use(
      http.get(`${API}/projects/${PROJECT_ID}/endpoints`, () =>
        HttpResponse.json({ data: [{ ...mockEndpoints[0], folder_id: mockFolders[0].id, order: 5 }, mockEndpoints[1]] }),
      ),
    )
    const patches: unknown[] = []
    server.use(
      http.patch(`${API}/endpoints/:id`, async ({ request }) => {
        const body = await request.json()
        patches.push(body)
        return HttpResponse.json({ data: { ...mockEndpoints[1], ...(body as object) } })
      }),
    )
    useEndpointSelection.getState().toggle(mockEndpoints[0].id)
    useEndpointSelection.getState().toggle(mockEndpoints[1].id)
    renderBar()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Move to…' })).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Move to…' }))
    await screen.findByRole('dialog', { name: /Move/i })
    await user.click(await screen.findByRole('option', { name: 'Users' }))
    await waitFor(() => expect(patches).toHaveLength(1))
    expect(patches[0]).toMatchObject({ folder_id: mockFolders[0].id })
  })

  it('when second PATCH returns 500, error toast Moved 1 of 2 and only unmoved stays selected', async () => {
    const user = userEvent.setup()
    const toastErrorSpy = vi.spyOn(toast, 'error')
    let call = 0
    server.use(
      http.patch(`${API}/endpoints/:id`, async ({ request }) => {
        call++
        if (call === 2) return HttpResponse.json({ message: 'Server Error' }, { status: 500 })
        const body = await request.json()
        return HttpResponse.json({ data: { ...mockEndpoints[0], ...(body as object) } })
      }),
    )
    useEndpointSelection.getState().toggle(mockEndpoints[0].id)
    useEndpointSelection.getState().toggle(mockEndpoints[1].id)
    renderBar()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Move to…' })).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Move to…' }))
    await screen.findByRole('dialog', { name: /Move/i })
    await user.click(await screen.findByRole('option', { name: 'Users' }))
    await waitFor(() => expect(toastErrorSpy).toHaveBeenCalledWith('Moved 1 of 2'))
    expect(useEndpointSelection.getState().ids).toEqual([mockEndpoints[1].id])
    toastErrorSpy.mockRestore()
  })

  it('uses singular wording for a single selection', async () => {
    const user = userEvent.setup()
    const toastSuccessSpy = vi.spyOn(toast, 'success')
    server.use(
      http.patch(`${API}/endpoints/:id`, async ({ request }) => {
        const body = await request.json()
        return HttpResponse.json({ data: { ...mockEndpoints[0], ...(body as object) } })
      }),
    )
    useEndpointSelection.getState().toggle(mockEndpoints[0].id)
    renderBar()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Move to…' })).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Move to…' }))
    await screen.findByRole('dialog', { name: /Move/i })
    await user.click(await screen.findByRole('option', { name: 'Users' }))
    await waitFor(() => expect(toastSuccessSpy).toHaveBeenCalled())
    expect(toastSuccessSpy.mock.calls[0][0]).toBe('Moved 1 endpoint to Users')
    toastSuccessSpy.mockRestore()
  })
})
