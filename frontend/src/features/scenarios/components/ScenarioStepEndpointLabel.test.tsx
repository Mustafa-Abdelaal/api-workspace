import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { resetUIStore } from '@/lib/store'
import { mockUser, mockProjects, mockEndpoints } from '@/test/handlers'
import { ScenarioSuiteEditView } from './ScenarioSuiteEditView'

const API = 'http://localhost:8000/api'
const projectId = mockProjects[0].id
const TAB_ID = 'test-scenario-tab'

const SHARED_NAME = 'Store a newly created resource in storage'
const sharedNameEndpoints = [
  { ...mockEndpoints[0], id: '01JRTEST000000ENDP0000101', method: 'POST' as const, path: '/carts', name: SHARED_NAME },
  { ...mockEndpoints[0], id: '01JRTEST000000ENDP0000102', method: 'POST' as const, path: '/orders', name: SHARED_NAME },
  { ...mockEndpoints[0], id: '01JRTEST000000ENDP0000103', method: 'POST' as const, path: '/login', name: 'Sign in' },
]

function useSharedNameEndpoints() {
  server.use(
    http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: sharedNameEndpoints })),
  )
}

async function pickEndpoint(user: ReturnType<typeof userEvent.setup>, path: string) {
  await user.click(screen.getByLabelText(/^Step \d+ search endpoints$/i))
  await user.click(await screen.findByRole('option', { name: new RegExp(`^POST ${path}`) }))
}

describe('ScenarioStepEndpointLabel', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetUIStore()
  })

  it("labels a step METHOD + path when the endpoint's name is shared", async () => {
    useSharedNameEndpoints()
    const user = userEvent.setup()
    renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /add step/i }))

    await pickEndpoint(user, '/carts')

    await waitFor(() => {
      expect((screen.getAllByPlaceholderText('Label')[0] as HTMLInputElement).value).toBe('POST /carts')
    })
  })

})
