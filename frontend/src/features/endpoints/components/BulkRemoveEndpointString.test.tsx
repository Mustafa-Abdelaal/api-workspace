import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { toast } from 'sonner'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { mockUser, mockEndpoints, mockProjects } from '@/test/handlers'
import { BulkRemoveEndpointString } from './BulkRemoveEndpointString'
import type { Endpoint } from '@/types/endpoint'

const API = 'http://localhost:8000/api'
const projectId = mockProjects[0].id

const taggedEndpoints: Endpoint[] = [
  { ...mockEndpoints[0], path: '{{tenant.url}}login' },
  { ...mockEndpoints[1], path: '/users' },
]

function mockList(endpoints: Endpoint[]) {
  server.use(
    http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: endpoints })),
  )
}

beforeEach(() => {
  useAuthStore.setState({ token: 'valid-token', user: mockUser })
  localStorage.setItem(
    'auth-storage',
    JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
  )
})

describe('BulkRemoveEndpointString', () => {
  // ── Happy path ──────────────────────────────────────────────────────────

  it('previews the affected count, confirms, and updates only matching endpoints', async () => {
    mockList(taggedEndpoints)
    let patchCount = 0
    server.use(
      http.patch(`${API}/endpoints/${taggedEndpoints[0].id}`, () => {
        patchCount++
        return HttpResponse.json({ data: { ...taggedEndpoints[0], path: 'login' } })
      }),
    )
    const toastSuccessSpy = vi.spyOn(toast, 'success')
    const user = userEvent.setup()

    renderWithProviders(<BulkRemoveEndpointString projectId={projectId} />)

    fireEvent.change(screen.getByLabelText('Remove string from all endpoints'), {
      target: { value: '{{tenant.url}}' },
    })
    await user.click(await screen.findByRole('button', { name: 'Remove from 1 endpoint' }))

    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: /^remove$/i }))

    await waitFor(() => expect(patchCount).toBe(1))
    await waitFor(() => expect(toastSuccessSpy).toHaveBeenCalledWith('Updated 1 endpoint'))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    toastSuccessSpy.mockRestore()
  })

  // ── Error handling ──────────────────────────────────────────────────────

  it('shows an error toast and keeps the dialog open when a PATCH call fails', async () => {
    mockList(taggedEndpoints)
    server.use(
      http.patch(`${API}/endpoints/${taggedEndpoints[0].id}`, () =>
        HttpResponse.json({ message: 'Server error' }, { status: 500 }),
      ),
    )
    const toastErrorSpy = vi.spyOn(toast, 'error')
    const user = userEvent.setup()

    renderWithProviders(<BulkRemoveEndpointString projectId={projectId} />)

    fireEvent.change(screen.getByLabelText('Remove string from all endpoints'), {
      target: { value: '{{tenant.url}}' },
    })
    await user.click(await screen.findByRole('button', { name: 'Remove from 1 endpoint' }))

    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: /^remove$/i }))

    await waitFor(() => expect(toastErrorSpy).toHaveBeenCalled())
    expect(screen.getByRole('dialog')).toBeInTheDocument()

    toastErrorSpy.mockRestore()
  })

  // ── Empty state ─────────────────────────────────────────────────────────

  it('disables the action when no endpoint contains the string', async () => {
    mockList(mockEndpoints)

    renderWithProviders(<BulkRemoveEndpointString projectId={projectId} />)

    fireEvent.change(screen.getByLabelText('Remove string from all endpoints'), {
      target: { value: '{{tenant.url}}' },
    })

    const button = await screen.findByRole('button', { name: 'Remove from 0 endpoints' })
    expect(button).toBeDisabled()
  })

  // ── Disabled / loading state ────────────────────────────────────────────

  it('disables the confirm button and shows a pending label while the removal is in flight', async () => {
    mockList(taggedEndpoints)
    let resolvePatch!: () => void
    server.use(
      http.patch(`${API}/endpoints/${taggedEndpoints[0].id}`, async () => {
        await new Promise<void>((resolve) => { resolvePatch = resolve })
        return HttpResponse.json({ data: { ...taggedEndpoints[0], path: 'login' } })
      }),
    )
    const user = userEvent.setup()

    renderWithProviders(<BulkRemoveEndpointString projectId={projectId} />)

    fireEvent.change(screen.getByLabelText('Remove string from all endpoints'), {
      target: { value: '{{tenant.url}}' },
    })
    await user.click(await screen.findByRole('button', { name: 'Remove from 1 endpoint' }))

    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: /^remove$/i }))

    const pendingButton = await within(dialog).findByRole('button', { name: 'Removing…' })
    expect(pendingButton).toBeDisabled()

    resolvePatch()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  // ── Boundary edge case ──────────────────────────────────────────────────

  it('treats a whitespace-only search as empty and keeps the action disabled', async () => {
    mockList(taggedEndpoints)
    const user = userEvent.setup()

    renderWithProviders(<BulkRemoveEndpointString projectId={projectId} />)

    await user.type(screen.getByLabelText('Remove string from all endpoints'), '   ')

    const button = screen.getByRole('button', { name: 'Remove from endpoints' })
    expect(button).toBeDisabled()
  })
})
