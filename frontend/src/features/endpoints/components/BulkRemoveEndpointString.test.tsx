import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { toast } from 'sonner'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { mockUser, mockEndpoints, mockProjects, syncedProjectIntegrationsHandler } from '@/test/handlers'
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

/** The action waits for the project's integrations to load, so it knows which endpoints to skip. */
async function enabledButton(name: string) {
  const button = await screen.findByRole('button', { name })
  await waitFor(() => expect(button).toBeEnabled())
  return button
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
    await user.click(await enabledButton('Remove from 1 endpoint'))

    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: /^remove$/i }))

    await waitFor(() => expect(patchCount).toBe(1))
    await waitFor(() => expect(toastSuccessSpy).toHaveBeenCalledWith('Updated 1 endpoint'))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    toastSuccessSpy.mockRestore()
  })

  // F24-RUN: sync owns a source-managed endpoint's path and query keys, so the tool skips it.
  it('skips endpoints managed by sync, says how many, and updates only the hand-made ones', async () => {
    const synced: Endpoint = { ...mockEndpoints[0], path: '{{tenant.url}}login', source: { key: 'GET /login', removed_at: null } }
    const handMade: Endpoint = { ...mockEndpoints[1], path: '{{tenant.url}}users' }
    mockList([synced, handMade])
    const patched: string[] = []
    server.use(
      syncedProjectIntegrationsHandler(),
      http.patch(`${API}/endpoints/:id`, ({ params }) => {
        patched.push(params.id as string)
        return HttpResponse.json({ data: { ...handMade, path: 'users' } })
      }),
    )
    const toastSuccessSpy = vi.spyOn(toast, 'success')
    const user = userEvent.setup()

    renderWithProviders(<BulkRemoveEndpointString projectId={projectId} />)

    fireEvent.change(screen.getByLabelText('Remove string from all endpoints'), {
      target: { value: '{{tenant.url}}' },
    })
    const button = await screen.findByRole('button', { name: 'Remove from 1 endpoint' })
    await waitFor(() => expect(button).toBeEnabled())
    expect(button).toHaveAccessibleDescription(
      'Skips 1 endpoint managed by sync that contains it: sync owns its path and query keys.',
    )
    await user.click(button)

    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('Skips 1 endpoint managed by sync')
    await user.click(within(dialog).getByRole('button', { name: /^remove$/i }))

    await waitFor(() => expect(toastSuccessSpy).toHaveBeenCalledWith('Updated 1 endpoint, skipped 1 managed by sync'))
    expect(patched).toEqual([handMade.id])

    toastSuccessSpy.mockRestore()
  })

  // The info icon's copy is the tooltip text, exposed as the button's accessible description.
  it('describes remove string without the sync sentence when the project has no integration', () => {
    mockList(taggedEndpoints)
    renderWithProviders(<BulkRemoveEndpointString projectId={projectId} />)

    const info = screen.getByRole('button', { name: 'About remove string' })
    expect(info).toHaveAccessibleDescription(/exact text/)
    expect(info).not.toHaveAccessibleDescription(/managed by sync/)
  })

  it('says endpoints managed by sync are skipped when the project has an integration', async () => {
    const synced: Endpoint = { ...mockEndpoints[0], path: '{{tenant.url}}login', source: { key: 'GET /login', removed_at: null } }
    const handMade: Endpoint = { ...mockEndpoints[1], path: '{{tenant.url}}users' }
    mockList([synced, handMade])
    server.use(syncedProjectIntegrationsHandler())
    renderWithProviders(<BulkRemoveEndpointString projectId={projectId} />)

    const info = await screen.findByRole('button', { name: 'About remove string' })
    await waitFor(() => expect(info).toHaveAccessibleDescription(/managed by sync/))
  })

  it('skips every imported endpoint while the project\'s integrations failed to load', async () => {
    mockList([
      { ...mockEndpoints[0], path: '{{tenant.url}}login', source: { key: 'GET /login', removed_at: null } },
      { ...mockEndpoints[1], path: '{{tenant.url}}users' },
    ])
    server.use(
      http.get(`${API}/projects/:projectId/integrations`, () => HttpResponse.json({ message: 'Server error' }, { status: 500 })),
    )

    renderWithProviders(<BulkRemoveEndpointString projectId={projectId} />)

    fireEvent.change(screen.getByLabelText('Remove string from all endpoints'), {
      target: { value: '{{tenant.url}}' },
    })

    expect(await screen.findByRole('button', { name: 'Remove from 1 endpoint' })).toBeEnabled()
    expect(screen.getByText(/Skips 1 endpoint managed by sync/)).toBeInTheDocument()
  })

  it('keeps the action disabled when every match is managed by sync', async () => {
    mockList([{ ...mockEndpoints[0], path: '{{tenant.url}}login', source: { key: 'GET /login', removed_at: null } }])
    server.use(syncedProjectIntegrationsHandler())

    renderWithProviders(<BulkRemoveEndpointString projectId={projectId} />)

    fireEvent.change(screen.getByLabelText('Remove string from all endpoints'), {
      target: { value: '{{tenant.url}}' },
    })

    expect(await screen.findByText(/Skips 1 endpoint managed by sync/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove from 0 endpoints' })).toBeDisabled()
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
    await user.click(await enabledButton('Remove from 1 endpoint'))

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
    await user.click(await enabledButton('Remove from 1 endpoint'))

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
