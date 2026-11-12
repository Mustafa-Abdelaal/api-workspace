import { describe, it, expect, beforeEach } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { mockUser, mockEndpoints, mockProjects } from '@/test/handlers'
import type { Endpoint } from '@/types/endpoint'
import { BulkAuthReassignDialog } from './BulkAuthReassignDialog'

const API = 'http://localhost:8000/api'
const projectId = mockProjects[0].id

// One over CONFIRM_THRESHOLD (20) — scoped to this file via a GET override rather than
// added to the shared `mockEndpoints` fixture, so no other test's endpoint-count
// assertions on this project shift underneath them.
function manyEndpoints(count: number): Endpoint[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `01JRTEST000000BULK${String(i).padStart(4, '0')}`,
    project_id: projectId,
    folder_id: null,
    resource_id: null,
    request_schema_id: null,
    response_shape: 'single',
    response_wrapped: true,
    order: i,
    method: 'GET',
    path: `/bulk-${i}`,
    name: null,
    description: null,
    auth_type: 'bearer',
    auth_config: null,
    query_params: null,
    headers: null,
    body: null,
    body_mode: null,
    path_params: null,
    is_local: false,
    source: null,
    created_at: '2026-01-01T00:00:00.000000Z',
    updated_at: '2026-01-01T00:00:00.000000Z',
  }))
}

function useManyEndpoints(count: number) {
  server.use(
    http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: manyEndpoints(count) })),
  )
}

describe('BulkAuthReassignDialog', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('defaults to selecting every project endpoint and targeting Inherit from Project', async () => {
    renderWithProviders(
      <BulkAuthReassignDialog open onOpenChange={() => {}} projectId={projectId} />,
    )

    await screen.findByRole('group', { name: 'Collection contents' })
    const projectEndpointCount = mockEndpoints.filter((e) => e.project_id === projectId).length
    await waitFor(() =>
      expect(document.body.textContent).toContain(`${projectEndpointCount} of ${projectEndpointCount} endpoint`),
    )
    expect(screen.getByRole('combobox')).toHaveTextContent('Inherit from Project')
  })

  it('submits the selected endpoint ids and target auth type', async () => {
    let submitted: { endpoint_ids: string[]; auth_type: string } | null = null
    server.use(
      http.patch(`${API}/projects/:projectId/endpoints/bulk-auth`, async ({ request }) => {
        submitted = (await request.json()) as typeof submitted
        const ids = submitted!.endpoint_ids
        return HttpResponse.json({
          data: mockEndpoints
            .filter((e) => ids.includes(e.id))
            .map((e) => ({ ...e, auth_type: submitted!.auth_type as typeof e.auth_type, auth_config: null })),
        })
      }),
    )

    const user = userEvent.setup()
    const onOpenChange = (v: boolean) => v
    renderWithProviders(
      <BulkAuthReassignDialog open onOpenChange={onOpenChange} projectId={projectId} />,
    )

    await screen.findByRole('group', { name: 'Collection contents' })
    const projectEndpointIds = mockEndpoints.filter((e) => e.project_id === projectId).map((e) => e.id)
    await waitFor(() =>
      expect(document.body.textContent).toContain(`${projectEndpointIds.length} of ${projectEndpointIds.length} endpoint`),
    )

    await user.click(screen.getByRole('button', { name: /Update \d+ endpoint/ }))

    await waitFor(() => expect(submitted).not.toBeNull())
    expect(submitted!.auth_type).toBe('inherit')
    expect(new Set(submitted!.endpoint_ids)).toEqual(new Set(projectEndpointIds))
  })

  it('asks for confirmation instead of submitting immediately when more than 20 endpoints are selected', async () => {
    useManyEndpoints(25)
    let submitted = false
    server.use(
      http.patch(`${API}/projects/:projectId/endpoints/bulk-auth`, () => {
        submitted = true
        return HttpResponse.json({ data: [] })
      }),
    )

    const user = userEvent.setup()
    renderWithProviders(<BulkAuthReassignDialog open onOpenChange={() => {}} projectId={projectId} />)

    await screen.findByRole('group', { name: 'Collection contents' })
    await waitFor(() => expect(document.body.textContent).toContain('25 of 25 endpoint'))

    await user.click(screen.getByRole('button', { name: 'Update 25 endpoints' }))

    expect(await screen.findByRole('heading', { name: 'Update 25 endpoints?' })).toBeInTheDocument()
    expect(submitted).toBe(false)
  })

  it('submits after confirming a large bulk update', async () => {
    useManyEndpoints(25)
    let submitted: { endpoint_ids: string[]; auth_type: string } | null = null
    server.use(
      http.patch(`${API}/projects/:projectId/endpoints/bulk-auth`, async ({ request }) => {
        submitted = (await request.json()) as typeof submitted
        return HttpResponse.json({ data: [] })
      }),
    )

    const user = userEvent.setup()
    renderWithProviders(<BulkAuthReassignDialog open onOpenChange={() => {}} projectId={projectId} />)

    await screen.findByRole('group', { name: 'Collection contents' })
    await waitFor(() => expect(document.body.textContent).toContain('25 of 25 endpoint'))
    await user.click(screen.getByRole('button', { name: 'Update 25 endpoints' }))
    await screen.findByRole('heading', { name: 'Update 25 endpoints?' })

    await user.click(screen.getByRole('button', { name: 'Update 25 endpoints' }))

    await waitFor(() => expect(submitted).not.toBeNull())
    expect(submitted!.endpoint_ids).toHaveLength(25)
  })

  it('cancelling the confirmation submits nothing and leaves the dialog usable', async () => {
    useManyEndpoints(25)
    let submitted = false
    server.use(
      http.patch(`${API}/projects/:projectId/endpoints/bulk-auth`, () => {
        submitted = true
        return HttpResponse.json({ data: [] })
      }),
    )

    const user = userEvent.setup()
    renderWithProviders(<BulkAuthReassignDialog open onOpenChange={() => {}} projectId={projectId} />)

    await screen.findByRole('group', { name: 'Collection contents' })
    await waitFor(() => expect(document.body.textContent).toContain('25 of 25 endpoint'))
    await user.click(screen.getByRole('button', { name: 'Update 25 endpoints' }))
    await screen.findByRole('heading', { name: 'Update 25 endpoints?' })

    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Update 25 endpoints?' })).not.toBeInTheDocument())
    expect(submitted).toBe(false)
    // The underlying dialog is still there, ready to try again — not silently discarded.
    expect(screen.getByRole('button', { name: 'Update 25 endpoints' })).toBeEnabled()
  })
})
