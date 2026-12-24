import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { mockEndpoints, mockFolders, mockProjects, mockUser } from '@/test/handlers'
import { useAuthStore } from '@/lib/authStore'
import { resetUIStore, useUIStore, type WorkspaceTab } from '@/lib/store'
import { folderCheckTabId, projectCheckTabId } from '@/lib/folderCheck'
import { useFolderCheckStore } from '@/stores/folderCheckStore'
import { FolderCheckTab } from './FolderCheckTab'
import { TabBar } from '@/components/workspace/TabBar'
import type { Endpoint } from '@/types/endpoint'
import type { Folder } from '@/types/folder'

const API = 'http://localhost:8000/api'
const TARGET = 'https://api.example.test'
const PROJECT_ID = mockProjects[0].id

const root: Folder = { ...mockFolders[0], id: 'folder-orders', parent_id: null, name: 'Orders' }
const child: Folder = { ...mockFolders[0], id: 'folder-child', parent_id: root.id, name: 'Child' }

function endpoint(id: string, path: string, over: Partial<Endpoint> = {}): Endpoint {
  return { ...mockEndpoints[0], id, path, folder_id: root.id, project_id: PROJECT_ID, auth_type: 'none', response_wrapped: false, ...over }
}

const TAB: WorkspaceTab = {
  type: 'folder-check',
  id: folderCheckTabId(root.id),
  endpointId: '',
  folderId: root.id,
  label: root.name,
  projectId: PROJECT_ID,
}

const PROJECT_TAB: WorkspaceTab = {
  type: 'folder-check',
  id: projectCheckTabId(PROJECT_ID),
  endpointId: '',
  label: 'Old project name',
  projectId: PROJECT_ID,
}

function field(name: string) {
  return { id: `field-${name}`, name, type: 'string', required: true, nullable: false, enum_values: null, resource_id: null }
}

/** Every request that reached the checked API, in order. */
let sent: Request[]

function serve(endpoints: Endpoint[], reply: (path: string) => Response | Promise<Response> = () => HttpResponse.json({ id: 'secret-body-value' })) {
  server.use(
    http.get(`${API}/projects`, () => HttpResponse.json({
      data: [{ ...mockProjects[0], base_url: TARGET, default_auth_type: 'bearer', default_auth_config: { type: 'bearer', token: 'project-token' } }],
    })),
    http.get(`${API}/projects/:projectId/folders`, () => HttpResponse.json({ data: [root, child] })),
    http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: endpoints })),
    http.get(`${API}/projects/:projectId/auth-areas`, () => HttpResponse.json({ data: [] })),
    http.get(`${API}/projects/:projectId/default-headers`, () => HttpResponse.json({ data: [] })),
    http.get(`${API}/resources/:resourceId/fields`, () => HttpResponse.json({ data: [field('id'), field('currency')] })),
    http.get(`${API}/endpoints/:endpointId/response-fields`, () => HttpResponse.json({ data: [] })),
    http.all(`${TARGET}/*`, async ({ request }) => {
      sent.push(request.clone())
      return reply(new URL(request.url).pathname)
    }),
  )
}

const sentPaths = () => sent.map((r) => `${r.method} ${new URL(r.url).pathname}`)

function open() {
  useFolderCheckStore.getState().request(TAB.id)
  useUIStore.getState().openTab(TAB)
  return renderWithProviders(<FolderCheckTab tab={TAB} />)
}

const summary = () => screen.getByRole('status').textContent
const finished = () => screen.findByRole('button', { name: 'Run again' })

describe('FolderCheckTab', () => {
  beforeEach(() => {
    resetUIStore()
    localStorage.clear()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    sent = []
  })

  it('sends only the GETs, subfolders first and in sidebar order, one at a time', async () => {
    const release: Array<() => void> = []
    serve(
      [
        endpoint('b', '/second', { order: 2 }),
        endpoint('a', '/first', { order: 1 }),
        endpoint('post', '/create', { method: 'POST', order: 0 }),
        endpoint('c', '/nested', { folder_id: child.id }),
        endpoint('outside', '/outside', { folder_id: null }),
      ],
      () => new Promise<Response>((resolve) => release.push(() => resolve(HttpResponse.json({})))),
    )
    open()

    for (let i = 1; i <= 3; i++) {
      await waitFor(() => expect(release).toHaveLength(i))
      // The next one waits for this reply.
      await new Promise((resolve) => setTimeout(resolve, 30))
      expect(sent).toHaveLength(i)
      release[i - 1]()
    }
    await finished()
    expect(sentPaths()).toEqual(['GET /nested', 'GET /first', 'GET /second'])
  })

  it("tells the proxy which header an endpoint's API key goes in", async () => {
    // Tests default `window.electronAPI` to a stub, which sends direct; `test/setup.ts` puts it back.
    delete (window as { electronAPI?: unknown }).electronAPI
    serve([endpoint('keyed', '/keyed', { auth_type: 'api_key', auth_config: { type: 'api_key', keyHeader: 'X-Access-Code' } })])
    const named: unknown[] = []
    server.use(
      http.post(`${API}/proxy/dispatch`, async ({ request }) => {
        named.push(((await request.json()) as { credential_headers?: string[] }).credential_headers)
        return HttpResponse.json({ status: 200, statusText: 'OK', headers: {}, body: '{}', durationMs: 1 })
      }),
    )
    open()
    await finished()

    expect(named).toEqual([['X-Access-Code']])
  })

  it("tells the proxy to wait as long as each endpoint's Settings tab says", async () => {
    delete (window as { electronAPI?: unknown }).electronAPI
    serve([endpoint('slow', '/slow', { order: 1, wait_seconds: 90 }), endpoint('plain', '/plain', { order: 2 })])
    const waits: unknown[] = []
    server.use(
      http.post(`${API}/proxy/dispatch`, async ({ request }) => {
        waits.push(((await request.json()) as { timeout_seconds?: number }).timeout_seconds)
        return HttpResponse.json({ status: 200, statusText: 'OK', headers: {}, body: '{}', durationMs: 1 })
      }),
    )
    open()
    await finished()

    expect(waits).toEqual([90, undefined])
  })

  it('lists problems on top, folds what passed and what had no contract, and opens a row', async () => {
    serve(
      [
        endpoint('ok', '/ok', { resource_id: 'res-ok', order: 0 }),
        endpoint('drift', '/drift', { resource_id: 'res-ok', order: 1 }),
        endpoint('broken', '/broken', { order: 2 }),
        endpoint('param', '/orders/:id', { order: 3 }),
        endpoint('var', '/by/{{tenant}}', { order: 4 }),
        endpoint('plain', '/plain', { order: 5 }),
        endpoint('down', '/down', { order: 6 }),
        endpoint('body', '/with-body', { body: '{"q":"shoes"}', body_mode: 'multipart', order: 7 }),
      ],
      (path) => {
        if (path === '/broken') return HttpResponse.json({}, { status: 500 })
        if (path === '/down') return HttpResponse.error()
        if (path === '/drift') return HttpResponse.json({ id: 'secret-body-value' })
        return HttpResponse.json({ id: '1', currency: 'EGP' })
      },
    )
    open()
    await finished()

    expect(summary()).toBe("1 passed · 2 failed · 1 doesn't match contract · 3 skipped")
    const rows = within(screen.getByRole('list', { name: 'Problems' })).getAllByRole('button').map((b) => b.textContent)
    expect(rows).toEqual([
      'GET/broken500',
      'GET/downno response',
      'GET/driftmissing: currency',
      'GET/orders/:idskipped: no value for id',
      'GET/by/{{tenant}}skipped: no value for tenant',
      'GET/with-bodyskipped: has a body',
    ])
    expect(sentPaths()).toEqual(['GET /ok', 'GET /drift', 'GET /broken', 'GET /plain', 'GET /down'])

    expect(screen.queryByText('/ok')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '1 not checked' }))
    expect(screen.getByText('/plain')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '1 passed' }))
    await userEvent.click(screen.getByText('/ok'))
    expect(useUIStore.getState().activeTabId).toBe('ok')

    // Neither a body nor a sent header is kept, and nothing is stored.
    const kept = JSON.stringify(useFolderCheckStore.getState().runs)
    expect(kept).not.toMatch(/secret-body-value|project-token|EGP/)
    expect(JSON.stringify({ ...localStorage })).not.toContain('folder-check:')
  })

  it('sends a GET\'s saved body', async () => {
    let recorded: { url: string; body: Uint8Array } | null = null
    window.electronAPI = {
      versions: { node: 'test', chrome: 'test', electron: 'test' },
      isDesktop: true,
      oauth2Authorize: async () => ({ cancelled: true }),
      sendGetWithBody: async (_id: number, request: { url: string; headers: Record<string, string>; body: Uint8Array }) => {
        recorded = request
        return { status: 200, statusText: 'OK', headers: {}, body: new TextEncoder().encode('{}') }
      },
    }
    serve([
      endpoint('s', '/search', { body: '{"q":"shoes"}', body_mode: 'raw' }),
    ])
    open()
    await finished()

    expect(recorded).not.toBeNull()
    expect(new TextDecoder().decode(recorded!.body)).toBe('{"q":"shoes"}')
    expect(recorded!.url).toMatch(/\/search$/)
    expect(summary()).not.toContain('skipped')
  })

  it('sends what the endpoint tab would: samples, saved headers and the inherited auth', async () => {
    serve([
      endpoint('s', '/search', {
        auth_type: 'inherit',
        headers: [{ key: 'X-Saved', value: 'yes', enabled: true }, { key: 'X-Off', value: 'no', enabled: false }],
        query_params: [{ key: 'q', value: '', enabled: true }, { key: 'skip', value: '1', enabled: false }],
        query_param_docs: [{ key: 'q', description: null, type: 'string', required: true, enum_values: null, enum_labels: null, example: null, default_value: null, sample: 'shoes' }],
      }),
    ])
    open()
    await finished()

    expect(new URL(sent[0].url).search).toBe('?q=shoes')
    expect(sent[0].headers.get('Authorization')).toBe('Bearer project-token')
    expect(sent[0].headers.get('X-Saved')).toBe('yes')
    expect(sent[0].headers.get('X-Off')).toBeNull()
  })

  it('Stop ends the run, and Run again starts over', async () => {
    let block = true
    serve([endpoint('a', '/first', { order: 0 }), endpoint('b', '/second', { order: 1 })], () =>
      block ? new Promise<Response>(() => {}) : HttpResponse.json({}))
    open()
    await waitFor(() => expect(sent).toHaveLength(1))

    await userEvent.click(screen.getByRole('button', { name: 'Stop' }))
    expect(screen.getByText('Stopped')).toBeInTheDocument()
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(sent).toHaveLength(1)
    expect(useFolderCheckStore.getState().runs[TAB.id].results).toEqual([])

    block = false
    await userEvent.click(screen.getByRole('button', { name: 'Run again' }))
    await waitFor(() => expect(sent).toHaveLength(3))
    await finished()
    expect(screen.getByRole('button', { name: '2 not checked' })).toBeInTheDocument()
  })

  it('says a list failed to load, and Run again fetches it again', async () => {
    serve([endpoint('a', '/first')])
    server.use(http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({}, { status: 500 })))
    open()
    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t load the project')
    expect(sent).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'Copy results' })).toBeDisabled()

    serve([endpoint('a', '/first')])
    await userEvent.click(screen.getByRole('button', { name: 'Run again' }))
    expect(await screen.findByRole('button', { name: '1 not checked' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(sentPaths()).toEqual(['GET /first'])
  })

  it('says there is nothing to send when the folder holds no GET', async () => {
    serve([endpoint('post', '/create', { method: 'POST' })])
    open()

    expect(await screen.findByText('No GET endpoints')).toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(sent).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'Copy results' })).toBeDisabled()
  })

  it('shows no counts and a disabled Stop while the lists load', () => {
    serve([endpoint('a', '/first')])
    server.use(http.get(`${API}/projects/:projectId/endpoints`, () => new Promise<Response>(() => {})))
    open()

    expect(screen.getByRole('button', { name: 'Stop' })).toBeDisabled()
    expect(summary()).toBe('')
  })

  it('copies the results', async () => {
    serve(
      [
        endpoint('ok', '/ok', { resource_id: 'res-ok', order: 0 }),
        endpoint('broken', '/broken', { order: 1 }),
      ],
      (path) => (path === '/broken'
        ? HttpResponse.json({ leaked: 'secret-body-value' }, { status: 500 })
        : HttpResponse.json({ id: '1', currency: 'EGP' })),
    )
    open()
    await finished()

    let copied = ''
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockImplementation(async (text) => {
      copied = text
    })
    const success = vi.spyOn(toast, 'success')
    await userEvent.click(screen.getByRole('button', { name: 'Copy results' }))
    await waitFor(() => expect(success).toHaveBeenCalledWith('Copied'))

    expect(copied).toContain('## Check of Orders')
    expect(copied).toContain(`- **Results:** ${summary()}`)
    expect(copied).toMatch(/- \*\*Checked at:\*\* \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z/)
    expect(copied).toContain('- `GET /broken`: 500')
    expect(copied).not.toContain('secret-body-value')
    expect(copied).not.toContain('project-token')
    writeText.mockRestore()
    success.mockRestore()
  })

  it('Copy results is disabled until there is something to copy', async () => {
    let block = false
    serve(
      [endpoint('a', '/first', { order: 0 }), endpoint('b', '/second', { order: 1 })],
      (path) => (block || path === '/second' ? new Promise<Response>(() => {}) : HttpResponse.json({})),
    )
    open()
    expect(screen.getByRole('button', { name: 'Copy results' })).toBeDisabled()

    await waitFor(() => expect(useFolderCheckStore.getState().runs[TAB.id].results).toHaveLength(1))
    expect(screen.getByRole('button', { name: 'Copy results' })).toBeDisabled()

    await userEvent.click(screen.getByRole('button', { name: 'Stop' }))
    expect(screen.getByRole('button', { name: 'Copy results' })).toBeEnabled()

    block = true
    await userEvent.click(screen.getByRole('button', { name: 'Run again' }))
    await waitFor(() => expect(sent).toHaveLength(3))
    await userEvent.click(screen.getByRole('button', { name: 'Stop' }))
    expect(useFolderCheckStore.getState().runs[TAB.id].results).toEqual([])
    expect(screen.getByRole('button', { name: 'Copy results' })).toBeDisabled()
  })

  it('closing the tab aborts the run and drops its results', async () => {
    serve([endpoint('a', '/first', { order: 0 }), endpoint('b', '/second', { order: 1 })], () => new Promise<Response>(() => {}))
    open()
    await waitFor(() => expect(sent).toHaveLength(1))

    act(() => useUIStore.getState().closeTab(TAB.id))

    expect(useFolderCheckStore.getState().runs[TAB.id]).toBeUndefined()
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(sent).toHaveLength(1)
  })

  it('checks every GET in the project', async () => {
    const release: Array<() => void> = []
    serve(
      [
        endpoint('child', '/child', { folder_id: child.id }),
        endpoint('root', '/root', { folder_id: root.id }),
        endpoint('rootless', '/rootless', { folder_id: null }),
      ],
      () => new Promise<Response>((resolve) => release.push(() => resolve(HttpResponse.json({})))),
    )
    useFolderCheckStore.getState().request(PROJECT_TAB.id)
    useUIStore.getState().openTab(PROJECT_TAB)
    renderWithProviders(<FolderCheckTab tab={PROJECT_TAB} />)

    for (let i = 1; i <= 3; i++) {
      await waitFor(() => expect(release).toHaveLength(i))
      await new Promise((resolve) => setTimeout(resolve, 30))
      expect(sent).toHaveLength(i)
      release[i - 1]()
    }
    await finished()
    expect(sentPaths()).toEqual(['GET /child', 'GET /root', 'GET /rootless'])
  })

  it('names the project check after the project as it is now', async () => {
    const project = { ...mockProjects[0], name: 'Renamed project', base_url: TARGET }
    server.use(http.get(`${API}/projects`, () => HttpResponse.json({ data: [project] })))
    useUIStore.setState({ openTabs: [PROJECT_TAB], activeTabId: PROJECT_TAB.id })
    renderWithProviders(
      <>
        <TabBar />
        <FolderCheckTab tab={PROJECT_TAB} />
      </>,
    )
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Renamed project' })).toBeInTheDocument())
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Renamed project' })).toBeInTheDocument())
  })
})
