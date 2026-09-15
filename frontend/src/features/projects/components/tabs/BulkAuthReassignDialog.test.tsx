import { describe, it, expect, beforeEach } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { mockUser, mockEndpoints, mockProjects } from '@/test/handlers'
import { BulkAuthReassignDialog } from './BulkAuthReassignDialog'

const API = 'http://localhost:8000/api'
const projectId = mockProjects[0].id

describe('BulkAuthReassignDialog', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('defaults to selecting every project endpoint and targeting Inherit from Project', async () => {
    renderWithProviders(
      <BulkAuthReassignDialog open onOpenChange={() => {}} projectId={projectId} />,
    )

    await screen.findByRole('tree')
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

    await screen.findByRole('tree')
    const projectEndpointIds = mockEndpoints.filter((e) => e.project_id === projectId).map((e) => e.id)
    await waitFor(() =>
      expect(document.body.textContent).toContain(`${projectEndpointIds.length} of ${projectEndpointIds.length} endpoint`),
    )

    await user.click(screen.getByRole('button', { name: /Update \d+ endpoint/ }))

    await waitFor(() => expect(submitted).not.toBeNull())
    expect(submitted!.auth_type).toBe('inherit')
    expect(new Set(submitted!.endpoint_ids)).toEqual(new Set(projectEndpointIds))
  })
})
