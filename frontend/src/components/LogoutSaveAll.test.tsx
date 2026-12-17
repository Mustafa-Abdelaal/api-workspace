import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { onlineManager } from '@tanstack/react-query'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { toast } from 'sonner'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { mockUser } from '@/test/handlers'
import type { Endpoint } from '@/types/endpoint'
import { TopBar } from './workspace/TopBar'

const API = 'http://localhost:8000/api'
const TYPED = 'Bearer typed-by-me'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }))

function makeEndpoint(id: string): Endpoint {
  return {
    id, project_id: 'proj-1', folder_id: null, order: 0, resource_id: null, response_shape: 'single',
    response_wrapped: true, request_schema_id: null, method: 'GET', path: `/${id}`, name: null,
    description: null, auth_type: 'none', auth_config: null, query_params: null, headers: null,
    path_params: null, body: null, body_mode: null, source: null, is_local: false, created_at: '',
    updated_at: '',
  }
}

/** Mocks the project and its endpoints; `loaded` counts the two reads Save all waits on. */
function mockProject(ids: string[], { canEdit = true } = {}) {
  const loaded = new Set<string>()
  server.use(
    http.get(`${API}/projects`, () => {
      loaded.add('projects')
      return HttpResponse.json({ data: [{ id: 'proj-1', name: 'Shop', my_can_edit: canEdit }] })
    }),
    http.get(`${API}/projects/proj-1/endpoints`, () => {
      loaded.add('endpoints')
      return HttpResponse.json({ data: ids.map(makeEndpoint) })
    }),
  )
  return loaded
}

/** An endpoint tab with an edit: seeded from the server as opening it does, unless `seeded` is off. */
function openUnsavedTab(id: string, { header, seeded = true }: { header?: string; seeded?: boolean } = {}) {
  if (seeded) useUIStore.getState().initDraft(id, { method: 'GET', url: `https://api.test/${id}`, headers: [] })
  const headers = header ? [{ id: `h-${id}`, key: 'Authorization', value: header, enabled: true }] : []
  useUIStore.setState((s) => ({
    openTabs: [...s.openTabs, { type: 'endpoint' as const, id, endpointId: id, projectId: 'proj-1' }],
    requestDrafts: { ...s.requestDrafts, [id]: { method: 'GET', url: `https://api.test/${id}`, headers, body: '' } },
    saveStatus: { ...s.saveStatus, [id]: 'unsaved' },
  }))
}

async function clickLogOut() {
  const user = userEvent.setup()
  const view = renderWithProviders(<TopBar />)
  await user.click(screen.getByRole('button', { name: 'Account menu' }))
  await user.click(await screen.findByRole('menuitem', { name: 'Log out' }))
  await screen.findByText('Unsaved changes')
  return { user, ...view }
}

describe('Save all in the log-out dialog', () => {
  beforeEach(() => {
    vi.mocked(toast.error).mockClear()
    resetUIStore()
    useAuthStore.setState({ token: 'test-token', user: mockUser })
  })

  afterEach(() => onlineManager.setOnline(true))

  it('saves every unsaved endpoint tab, then logs out', async () => {
    mockProject(['all-a', 'all-b'])
    const sent: Record<string, { headers: { key: string; value: string }[] }> = {}
    let release = () => {}
    const held = new Promise<void>((resolve) => { release = resolve })
    server.use(
      http.patch(`${API}/endpoints/:id`, async ({ params, request }) => {
        const id = String(params.id)
        sent[id] = (await request.json()) as (typeof sent)[string]
        await held
        return HttpResponse.json({ data: makeEndpoint(id) })
      }),
    )
    openUnsavedTab('all-a', { header: TYPED })
    openUnsavedTab('all-b')
    const { user } = await clickLogOut()

    await user.click(await screen.findByRole('button', { name: 'Save all' }))

    // Nothing can close the dialog while the saves are in flight.
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Log out anyway' })).toBeDisabled()
    await user.keyboard('{Escape}')
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeInTheDocument()
    await waitFor(() => expect(Object.keys(sent).sort()).toEqual(['all-a', 'all-b']))
    expect(useAuthStore.getState().token).toBe('test-token')

    release()

    await waitFor(() => expect(useAuthStore.getState().token).toBeNull())
    expect(sent['all-a'].headers).toContainEqual(expect.objectContaining({ key: 'Authorization', value: TYPED }))
    expect(sent['all-b'].headers).toEqual([])
  })

  it('keeps the person signed in when a save fails, and a retry sends only that tab', async () => {
    mockProject(['fail-a', 'fail-b'])
    const sent: string[] = []
    server.use(
      http.patch(`${API}/endpoints/:id`, ({ params }) => {
        const id = String(params.id)
        sent.push(id)
        if (id === 'fail-b') return HttpResponse.json({ message: 'Bad value', errors: {} }, { status: 422 })
        return HttpResponse.json({ data: makeEndpoint(id) })
      }),
    )
    openUnsavedTab('fail-a', { header: TYPED })
    openUnsavedTab('fail-b')
    const { user } = await clickLogOut()

    await user.click(await screen.findByRole('button', { name: 'Save all' }))

    await waitFor(() => expect(screen.getByRole('button', { name: 'Save all' })).toBeEnabled())
    expect(toast.error).toHaveBeenCalledWith('Bad value')
    expect(useAuthStore.getState().token).toBe('test-token')
    expect(useUIStore.getState().saveStatus).toMatchObject({ 'fail-a': 'saved', 'fail-b': 'unsaved' })

    sent.length = 0
    await user.click(screen.getByRole('button', { name: 'Save all' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(2))
    expect(sent).toEqual(['fail-b'])
  })

  it('says so and stays usable when offline, without sending or pausing a save', async () => {
    mockProject(['off-a'])
    const sent: string[] = []
    server.use(
      http.patch(`${API}/endpoints/:id`, ({ params }) => {
        sent.push(String(params.id))
        return HttpResponse.json({ data: makeEndpoint(String(params.id)) })
      }),
    )
    openUnsavedTab('off-a', { header: TYPED })
    const { user } = await clickLogOut()
    const saveAll = await screen.findByRole('button', { name: 'Save all' })

    onlineManager.setOnline(false)
    await user.click(saveAll)

    expect(toast.error).toHaveBeenCalledWith('You are offline. Nothing was saved.')
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Save all' })).toBeEnabled()
    expect(useAuthStore.getState().token).toBe('test-token')
    expect(useUIStore.getState().saveStatus).toMatchObject({ 'off-a': 'unsaved' })
    expect(sent).toEqual([])
  })

  it('is not offered while a Workflow tab is unsaved', async () => {
    mockProject(['wf-a'])
    openUnsavedTab('wf-a', { header: TYPED })
    useUIStore.setState((s) => ({
      openTabs: [...s.openTabs, { type: 'scenario' as const, id: 'suite-1', endpointId: '', projectId: 'proj-1' }],
      saveStatus: { ...s.saveStatus, 'suite-1': 'unsaved' },
    }))
    const { queryClient } = await clickLogOut()

    await waitFor(() => expect(queryClient.isFetching()).toBe(0))
    expect(screen.getByRole('button', { name: 'Discard and log out' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save all' })).not.toBeInTheDocument()
  })

  it('is not offered for a view-only project', async () => {
    const loaded = mockProject(['view-a'], { canEdit: false })
    openUnsavedTab('view-a', { header: TYPED })
    const { queryClient } = await clickLogOut()

    await waitFor(() => expect(loaded.size).toBe(2))
    await waitFor(() => expect(queryClient.isFetching()).toBe(0))
    expect(screen.getByRole('button', { name: 'Log out anyway' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save all' })).not.toBeInTheDocument()
  })

  it('waits for an imported endpoint’s integrations before it is offered', async () => {
    // Saved earlier, a save would leave out the method and path of an endpoint that may be hand-kept.
    mockProject(['imp-a'])
    let release = () => {}
    const held = new Promise<void>((resolve) => { release = resolve })
    let asked = false
    server.use(
      http.get(`${API}/projects/proj-1/endpoints`, () =>
        HttpResponse.json({ data: [{ ...makeEndpoint('imp-a'), source: { key: 'pms', removed_at: null } }] })),
      http.get(`${API}/projects/proj-1/integrations`, async () => {
        asked = true
        await held
        return HttpResponse.json({ data: [] })
      }),
    )
    openUnsavedTab('imp-a', { header: TYPED })
    const { queryClient } = await clickLogOut()

    // Everything else has loaded; only the held integrations read is still in flight.
    await waitFor(() => expect(asked).toBe(true))
    await waitFor(() => expect(queryClient.isFetching()).toBe(1))
    expect(screen.queryByRole('button', { name: 'Save all' })).not.toBeInTheDocument()

    release()

    expect(await screen.findByRole('button', { name: 'Save all' })).toBeInTheDocument()
  })

  it('is not offered when an unsaved tab was not opened since a reload', async () => {
    const loaded = mockProject(['seed-a', 'seed-b'])
    openUnsavedTab('seed-a', { header: TYPED })
    openUnsavedTab('seed-b', { seeded: false })
    const { queryClient } = await clickLogOut()

    await waitFor(() => expect(loaded.size).toBe(2))
    await waitFor(() => expect(queryClient.isFetching()).toBe(0))
    expect(screen.queryByRole('button', { name: 'Save all' })).not.toBeInTheDocument()
  })
})
