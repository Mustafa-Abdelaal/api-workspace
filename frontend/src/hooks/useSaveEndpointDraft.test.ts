import { beforeEach, describe, expect, it } from 'vitest'
import { act, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderHookWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { mockEndpoints, mockUser } from '@/test/handlers'
import { useSaveEndpointDraft } from './useSaveEndpointDraft'

const API = 'http://localhost:8000/api'
const TAB_ID = 'tab-save-draft'

/** Saves the tab over an endpoint stored with `savedWait`, and returns the body that reached the server. */
async function save(savedWait: number | null, waitSeconds?: number | null) {
  const endpoint = { ...mockEndpoints[0], wait_seconds: savedWait }
  const bodies: Array<Record<string, unknown>> = []
  server.use(
    http.patch(`${API}/endpoints/${endpoint.id}`, async ({ request }) => {
      bodies.push((await request.json()) as Record<string, unknown>)
      return HttpResponse.json({ data: endpoint })
    }),
  )
  useUIStore.setState({
    requestDrafts: { [TAB_ID]: { method: endpoint.method, url: endpoint.path, headers: [], body: '', waitSeconds } },
  })
  const { result } = renderHookWithProviders(() => useSaveEndpointDraft(TAB_ID, endpoint.project_id, endpoint))
  act(() => { result.current.save() })
  await waitFor(() => expect(bodies).toHaveLength(1))
  return bodies[0]
}

describe('useSaveEndpointDraft — Wait up to', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('sends the wait the tab was given', async () => {
    expect(await save(null, 90)).toMatchObject({ wait_seconds: 90 })
  })

  it('sends null when the saved wait is cleared', async () => {
    expect(await save(90, null)).toMatchObject({ wait_seconds: null })
  })

  it('leaves the wait out when the tab did not change it', async () => {
    expect(await save(90)).not.toHaveProperty('wait_seconds')
  })
})
