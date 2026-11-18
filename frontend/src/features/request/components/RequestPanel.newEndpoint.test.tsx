import { beforeEach, describe, expect, it } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { resetExecutionStore } from '@/stores/executionStore'
import { mockUser, mockEndpoints, mockProjects } from '@/test/handlers'
import { RequestPanel } from './RequestPanel'
import type { WorkspaceTab } from '@/lib/store'

const API = 'http://localhost:8000/api'
const projectId = mockProjects[0].id
// A POST endpoint exactly as New Endpoint → Create stores it: no body, no body mode, auth inherited.
// `mockEndpoints[1]` owns the mock request schema (DTO: `email` and `role` with a default of `user`).
const withSchema = { ...mockEndpoints[1], auth_type: 'inherit' as const }
const withoutSchema = { ...withSchema, id: '01JRTEST000000ENDP0000NEWPO' }

function tab(endpoint: typeof withSchema): WorkspaceTab {
  return { type: 'endpoint', id: endpoint.id, endpointId: endpoint.id, projectId }
}

describe('RequestPanel — a brand-new POST endpoint', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetUIStore()
    resetExecutionStore()
  })

  async function opensClean(endpoint: typeof withSchema) {
    server.use(http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [endpoint] })))
    renderWithProviders(<RequestPanel canEdit tab={tab(endpoint)} />)
    await screen.findByRole('combobox', { name: 'HTTP method' })
    await waitFor(() => expect(useUIStore.getState().saveStatus[endpoint.id]).toBe('saved'))
    // Let the Body editor seed its Form rows from the request schema (when there is one).
    await new Promise((r) => setTimeout(r, 300))
    expect(useUIStore.getState().draftChanges[endpoint.id] ?? []).toEqual([])
    expect(useUIStore.getState().saveStatus[endpoint.id]).toBe('saved')
  }

  it('opens without unsaved changes when it has no request schema', async () => {
    await opensClean(withoutSchema)
  })

  it('opens without unsaved changes when it is linked to a request schema', async () => {
    await opensClean(withSchema)
    // The schema's fields still show as Form rows to fill in.
    expect(useUIStore.getState().formRows[withSchema.id]?.map((r) => r.key)).toEqual(['email', 'role'])
  })
})
