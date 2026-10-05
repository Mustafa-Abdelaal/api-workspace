import { describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { formatExactTime } from '@/lib/formatTime'
import { IntegrationsTab } from './IntegrationsTab'
import { server } from '@/test/server'
import { mockEndpoints, mockToken } from '@/test/handlers'
import { useAuthStore } from '@/lib/authStore'
import { renderWithProviders } from '@/test/renderWithProviders'
import type { Project, ProjectIntegration } from '@/types/project'
import type { IntegrationContract, SourceEnvironments } from '@/types/sourceEnvironments'
import type { Endpoint } from '@/types/endpoint'
import { toast } from 'sonner'

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}))

const API = 'http://localhost:8000/api'

const project: Project = {
  id: '01JRTEST00000000PROJECT01',
  name: 'PMS',
  description: null,
  base_url: null,
  default_auth_type: 'none',
  default_auth_config: null,
  my_role: 'owner',
  my_can_edit: true,
  member_count: 1,
  is_verified: false,
  created_at: '2026-01-01T00:00:00.000000Z',
  updated_at: '2026-01-01T00:00:00.000000Z',
}

const editorProject: Project = { ...project, my_role: 'backend' }

const pms: ProjectIntegration = {
  id: '01JRTEST000000INTEGRATION1',
  project_id: project.id,
  key: 'pms',
  token_last_four: 'wxyz',
  last_synced_at: null,
  last_status: null,
  last_summary: null,
  last_source: null,
  last_error: null,
  created_at: '2026-09-28T00:00:00.000000Z',
  updated_at: '2026-09-28T00:00:00.000000Z',
}

const issuedToken = `pbi_${'A'.repeat(36)}9abc`

const development: IntegrationContract = {
  id: '01JRTEST0000000CONTRACTDEV',
  environment: { id: '01JRTEST00000000ENVDEV001', name: 'development' },
  source: { sha: '9f2c1ab', branch: 'develop', app_url: 'https://dev.pms.test', author: 'ci' },
  summary: { added: 2, changed: 1, removed: 0, unchanged: 117 },
  synced_at: '2026-10-04T09:00:00.000000Z',
}

const manual: IntegrationContract = {
  id: '01JRTEST0000000CONTRACTMAN',
  environment: null,
  source: null,
  summary: { added: 0, changed: 0, removed: 0, unchanged: 120 },
  synced_at: '2026-10-01T09:00:00.000000Z',
}

/** An imported endpoint row of this project with the given `source.key`. */
function imported(key: string, removedAt: string | null = null): Endpoint {
  return { ...mockEndpoints[0], id: `01JRTESTENDPOINT${key.replace(/\W/g, '')}`, project_id: project.id, source: { key, removed_at: removedAt } }
}

function mockEndpointRows(rows: Endpoint[]) {
  server.use(http.get(`${API}/projects/${project.id}/endpoints`, () => HttpResponse.json({ data: rows })))
}

function mockSources(sources: SourceEnvironments) {
  server.use(http.get(`${API}/projects/${project.id}/source-environments`, () => HttpResponse.json({ data: sources })))
}

function renderTab(viewedProject: Project = project) {
  useAuthStore.setState({ token: mockToken, user: null })
  return renderWithProviders(<IntegrationsTab project={viewedProject} />)
}

function mockList(rows: ProjectIntegration[]) {
  server.use(http.get(`${API}/projects/${project.id}/integrations`, () => HttpResponse.json({ data: rows })))
}

describe('IntegrationsTab', () => {
  it('shows a skeleton while loading', () => {
    server.use(http.get(`${API}/projects/${project.id}/integrations`, () => new Promise(() => {})))
    renderTab()

    expect(screen.getAllByRole('status', { name: 'Loading' }).length).toBeGreaterThan(0)
  })

  it('shows the empty state', async () => {
    mockList([])
    renderTab()

    await waitFor(() => expect(screen.getByText('No integrations yet.')).toBeInTheDocument())
  })

  it('shows an error when the list fails to load', async () => {
    server.use(
      http.get(`${API}/projects/${project.id}/integrations`, () =>
        HttpResponse.json({ message: 'Server Error' }, { status: 500 }),
      ),
    )
    renderTab()

    await waitFor(() => expect(screen.getByText("Couldn't load integrations.")).toBeInTheDocument())
  })

  it('lists integrations with the token ending and push URL, never the token', async () => {
    mockList([{ ...pms, last_synced_at: '2026-09-28T10:00:00.000000Z' }])
    renderTab()

    await waitFor(() => expect(screen.getByText('pms')).toBeInTheDocument())
    expect(screen.getByText('wxyz')).toBeInTheDocument()
    expect(
      screen.getByText((_, el) => el?.tagName === 'P' && (el.textContent ?? '').includes('· Last push ')),
    ).toBeInTheDocument()
    expect(screen.getByText(`PUT ${API}/integrations/pms/sync`)).toBeInTheDocument()
    expect(screen.queryByText(/^pbi_/)).not.toBeInTheDocument()
  })

  it('shows when the last push arrived as relative text, with the exact time on hover', async () => {
    const iso = new Date(Date.now() - 5 * 60 * 1000).toISOString()
    mockList([{ ...pms, last_synced_at: iso }])
    renderTab()

    const time = await screen.findByText('5 minutes ago')
    expect(time.tagName).toBe('TIME')
    expect(time).toHaveAttribute('datetime', iso)
    expect(time).toHaveAttribute('title', formatExactTime(iso))
  })

  it('shows the last push readably: outcome, counts and the source it came from', async () => {
    mockList([{
      ...pms,
      last_synced_at: '2026-09-30T12:00:00.000000Z',
      last_status: 'applied',
      last_summary: { added: 3, changed: 1, removed: 2, unchanged: 114 },
      last_source: { sha: 'abc123', generator: 'dedoc/scramble', branch: null },
    }])
    renderTab(editorProject)

    await waitFor(() => expect(screen.getByText('Applied')).toBeInTheDocument())
    expect(screen.getByText('· 3 added · 1 changed · 2 removed · 114 unchanged')).toBeInTheDocument()
    const pushedFrom = screen.getByRole('group', { name: 'Pushed from' })
    expect(within(pushedFrom).getByText('sha')).toBeInTheDocument()
    expect(within(pushedFrom).getByText('abc123')).toBeInTheDocument()
    expect(within(pushedFrom).getByText('dedoc/scramble')).toBeInTheDocument()
    expect(within(pushedFrom).queryByText('branch')).not.toBeInTheDocument()
    expect(screen.queryByText(/[{}]/)).not.toBeInTheDocument()
  })

  it('shows a push that changed nothing as No changes, with its counts', async () => {
    mockList([{
      ...pms,
      last_synced_at: '2026-09-30T12:00:00.000000Z',
      last_status: 'unchanged',
      last_summary: { added: 0, changed: 0, removed: 0, unchanged: 120 },
      last_source: { generator: 'dedoc/scramble 0.13.46' },
    }])
    renderTab()

    await waitFor(() => expect(screen.getByText('No changes')).toBeInTheDocument())
    expect(screen.getByText('· 0 added · 0 changed · 0 removed · 120 unchanged')).toBeInTheDocument()
    expect(within(screen.getByRole('group', { name: 'Pushed from' })).getByText('dedoc/scramble 0.13.46')).toBeInTheDocument()
  })

  it('shows a failed push with its error and no counts', async () => {
    mockList([{
      ...pms,
      last_synced_at: '2026-09-30T12:00:00.000000Z',
      last_status: 'failed',
      last_source: { sha: 'bad' },
      last_error: 'ValidationException: The folder is nested too deeply.',
    }])
    renderTab()

    await waitFor(() => expect(screen.getByText('Failed')).toBeInTheDocument())
    expect(screen.getByText('ValidationException: The folder is nested too deeply.')).toBeInTheDocument()
    expect(screen.queryByText(/added/)).not.toBeInTheDocument()
  })

  it('shows nothing about a last push before the first one', async () => {
    mockList([pms])
    renderTab()

    await waitFor(() => expect(screen.getByText('pms')).toBeInTheDocument())
    expect(screen.getByText(/No pushes yet/)).toBeInTheDocument()
    expect(screen.queryByText(/Applied|No changes|Failed/)).not.toBeInTheDocument()
  })

  it('creates an integration and shows its token once until dismissed', async () => {
    let listed: ProjectIntegration[] = []
    server.use(
      http.get(`${API}/projects/${project.id}/integrations`, () => HttpResponse.json({ data: listed })),
      http.post(`${API}/projects/${project.id}/integrations`, async ({ request }) => {
        const body = (await request.json()) as { key: string }
        const created = { ...pms, key: body.key, token_last_four: '9abc' }
        listed = [created]
        return HttpResponse.json({ data: { ...created, token: issuedToken } }, { status: 201 })
      }),
    )
    const user = userEvent.setup()
    renderTab()

    await waitFor(() => expect(screen.getByText('No integrations yet.')).toBeInTheDocument())
    await user.type(screen.getByLabelText('Add integration'), 'pms-landlord')
    await user.click(screen.getByRole('button', { name: 'Add' }))

    const panel = await screen.findByRole('status')
    expect(within(panel).queryByText(issuedToken)).not.toBeInTheDocument()
    expect(within(panel).getByText(/^pbi_•+9abc$/)).toBeInTheDocument()
    await user.click(within(panel).getByRole('button', { name: 'Show token' }))
    expect(within(panel).getByText(issuedToken)).toBeInTheDocument()
    expect(within(panel).getByRole('button', { name: 'Copy token' })).toBeInTheDocument()
    expect(within(panel).getByText(/won.t be shown again/)).toBeInTheDocument()
    await waitFor(() => expect(screen.getByText('pms-landlord', { selector: 'p' })).toBeInTheDocument())
    expect(screen.queryByLabelText('Add integration')).not.toBeInTheDocument()

    await user.click(within(panel).getByRole('button', { name: 'Done' }))
    expect(screen.queryByText(issuedToken)).not.toBeInTheDocument()
  })

  it('shows a rejected key inline', async () => {
    mockList([])
    server.use(
      http.post(`${API}/projects/${project.id}/integrations`, () =>
        HttpResponse.json(
          { message: 'This key is already in use.', errors: { key: ['This key is already in use.'] } },
          { status: 422 },
        ),
      ),
    )
    const user = userEvent.setup()
    renderTab()

    await waitFor(() => expect(screen.getByText('No integrations yet.')).toBeInTheDocument())
    await user.type(screen.getByLabelText('Add integration'), 'pms')
    await user.click(screen.getByRole('button', { name: 'Add' }))

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('This key is already in use.'))
    expect(screen.getByLabelText('Add integration')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('rotates a token after confirmation and shows the new one', async () => {
    mockList([pms])
    server.use(
      http.post(`${API}/integrations/${pms.id}/rotate-token`, () =>
        HttpResponse.json({ data: { ...pms, token_last_four: '9abc', token: issuedToken } }),
      ),
    )
    const user = userEvent.setup()
    renderTab()

    await waitFor(() => expect(screen.getByText('pms')).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Rotate token for pms' }))
    await waitFor(() => expect(screen.getByText('Rotate token?')).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Rotate' }))

    const panel = await screen.findByRole('status')
    await user.click(within(panel).getByRole('button', { name: 'Show token' }))
    expect(within(panel).getByText(issuedToken)).toBeInTheDocument()
  })

  it('closes the confirmation on Cancel without sending anything', async () => {
    let requests = 0
    mockList([pms])
    server.use(
      http.post(`${API}/integrations/${pms.id}/rotate-token`, () => {
        requests++
        return HttpResponse.json({ data: { ...pms, token: issuedToken } })
      }),
      http.delete(`${API}/integrations/${pms.id}`, () => {
        requests++
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const user = userEvent.setup()
    renderTab()

    await waitFor(() => expect(screen.getByText('pms')).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Rotate token for pms' }))
    await user.click(await screen.findByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByText('Rotate token?')).not.toBeInTheDocument())

    await user.click(screen.getByRole('button', { name: 'Delete integration pms' }))
    await user.click(await screen.findByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByText('Delete integration?')).not.toBeInTheDocument())
    expect(requests).toBe(0)
  })

  it('disables the rotate confirmation while the request is in flight', async () => {
    let requests = 0
    const pending: Array<() => void> = []
    mockList([pms])
    server.use(
      http.post(`${API}/integrations/${pms.id}/rotate-token`, async () => {
        requests++
        await new Promise<void>((resolve) => pending.push(resolve))
        return HttpResponse.json({ data: { ...pms, token: issuedToken } })
      }),
    )
    const user = userEvent.setup()
    renderTab()

    await waitFor(() => expect(screen.getByText('pms')).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Rotate token for pms' }))
    const confirm = await screen.findByRole('button', { name: 'Rotate' })
    await user.click(confirm)
    await waitFor(() => expect(confirm).toBeDisabled())
    await user.click(confirm)
    expect(requests).toBe(1)

    pending.forEach((resolve) => resolve())
    await screen.findByRole('status')
  })

  it('keeps Add disabled for a whitespace-only key', async () => {
    let requests = 0
    mockList([])
    server.use(
      http.post(`${API}/projects/${project.id}/integrations`, () => {
        requests++
        return HttpResponse.json({ data: pms }, { status: 201 })
      }),
    )
    const user = userEvent.setup()
    renderTab()

    await waitFor(() => expect(screen.getByText('No integrations yet.')).toBeInTheDocument())
    await user.type(screen.getByLabelText('Add integration'), '   {Enter}')

    expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled()
    expect(requests).toBe(0)
  })

  it('deletes an integration after confirmation, dropping its just-issued token', async () => {
    let deleted = false
    let listed = [pms]
    server.use(
      http.get(`${API}/projects/${project.id}/integrations`, () => HttpResponse.json({ data: listed })),
      http.post(`${API}/integrations/${pms.id}/rotate-token`, () =>
        HttpResponse.json({ data: { ...pms, token_last_four: '9abc', token: issuedToken } }),
      ),
      http.delete(`${API}/integrations/${pms.id}`, () => {
        deleted = true
        listed = []
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const user = userEvent.setup()
    renderTab()

    await waitFor(() => expect(screen.getByText('pms')).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Rotate token for pms' }))
    await user.click(await screen.findByRole('button', { name: 'Rotate' }))
    await screen.findByRole('button', { name: 'Show token' })
    await user.click(screen.getByRole('button', { name: 'Delete integration pms' }))
    await waitFor(() => expect(screen.getByText('Delete integration?')).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Delete' }))

    await waitFor(() => expect(screen.getByText('No integrations yet.')).toBeInTheDocument())
    expect(deleted).toBe(true)
    expect(screen.queryByRole('button', { name: 'Show token' })).not.toBeInTheDocument()
    expect(screen.getByLabelText('Add integration')).toBeInTheDocument()
  })

  it('hides Add integration once the project has one', async () => {
    mockList([pms])
    renderTab()

    await waitFor(() => expect(screen.getByText('pms')).toBeInTheDocument())
    expect(screen.queryByLabelText('Add integration')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete integration pms' })).toBeInTheDocument()
  })

  it('is read-only for a member who is not the owner', async () => {
    mockList([pms])
    renderTab(editorProject)

    await waitFor(() => expect(screen.getByText('pms')).toBeInTheDocument())
    expect(screen.getByText(/Only the project owner can add integrations/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Rotate token for pms' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete integration pms' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Add integration')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copy push URL for pms' })).toBeInTheDocument()
  })
  it("lists each environment's stored contract readably, the manual push included", async () => {
    mockList([{ ...pms, last_synced_at: '2026-10-04T09:00:00.000000Z' }])
    mockSources({ contracts: [development, manual], endpoints: [] })
    renderTab(editorProject)

    const list = await screen.findByRole('list', { name: 'Pushes by environment' })
    const [dev, man] = within(list).getAllByRole('listitem')
    expect(within(dev).getByText('development')).toBeInTheDocument()
    expect(within(dev).getByText('2 added · 1 changed · 0 removed · 117 unchanged')).toBeInTheDocument()
    const from = within(dev).getByLabelText('development pushed from')
    expect(within(from).getByText('9f2c1ab')).toBeInTheDocument()
    expect(within(from).getByText('develop')).toBeInTheDocument()
    expect(within(from).getByText('app URL')).toBeInTheDocument()
    expect(within(from).getByText('https://dev.pms.test')).toBeInTheDocument()
    expect(within(from).queryByText('ci')).not.toBeInTheDocument()
    expect(within(man).getByText('Manual push')).toBeInTheDocument()
    expect(within(man).getByText('0 added · 0 changed · 0 removed · 120 unchanged')).toBeInTheDocument()
    expect(screen.queryByText(/[{}]/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Remove the/ })).not.toBeInTheDocument()
  })

  it('shows no environment list before any push stored a contract', async () => {
    mockList([pms])
    renderTab()

    await waitFor(() => expect(screen.getByText('pms')).toBeInTheDocument())
    await waitFor(() => expect(screen.queryByRole('status', { name: 'Loading' })).not.toBeInTheDocument())
    expect(screen.queryByText('Pushes by environment')).not.toBeInTheDocument()
  })

  it('says so when the environment list fails to load', async () => {
    mockList([pms])
    server.use(
      http.get(`${API}/projects/${project.id}/source-environments`, () =>
        HttpResponse.json({ message: 'Server Error' }, { status: 500 }),
      ),
    )
    renderTab()

    await waitFor(() => expect(screen.getByText("Couldn't load the pushes by environment.")).toBeInTheDocument())
  })

  it('removes a contract after a confirmation that says what it marks', async () => {
    let removed: string | null = null
    let sources: SourceEnvironments = {
      contracts: [development, manual],
      endpoints: [
        { key: 'GET /a', contracts: [{ id: development.id, compare_hash: 'h1' }] },
        { key: 'GET /b', contracts: [{ id: development.id, compare_hash: 'h1' }] },
        { key: 'GET /c', contracts: [{ id: development.id, compare_hash: 'h1' }, { id: manual.id, compare_hash: 'h1' }] },
        { key: 'GET /d', contracts: [{ id: manual.id, compare_hash: 'h1' }] },
      ],
    }
    mockList([pms])
    mockEndpointRows([imported('GET /a'), imported('GET /b'), imported('GET /c'), imported('GET /d')])
    server.use(
      http.get(`${API}/projects/${project.id}/source-environments`, () => HttpResponse.json({ data: sources })),
      http.delete(`${API}/integrations/${pms.id}/contracts/:contract`, ({ params }) => {
        removed = params.contract as string
        sources = { contracts: [manual], endpoints: [] }
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const user = userEvent.setup()
    renderTab()

    await user.click(await screen.findByRole('button', { name: 'Remove the development contract' }))
    const dialog = await screen.findByRole('dialog', { name: 'Remove the development contract?' })
    expect(within(dialog).getByText(/2 endpoints only it has are marked Removed from source; nothing is deleted\./)).toBeInTheDocument()
    expect(within(dialog).getByText(/The development environment and its variables stay/)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Remove' }))

    await waitFor(() => expect(removed).toBe(development.id))
    await waitFor(() => expect(screen.queryByText('development')).not.toBeInTheDocument())
    expect(screen.getByText('Manual push')).toBeInTheDocument()
  })

  it('says nothing is marked when removing the only contract, or one whose endpoints another push has', async () => {
    mockList([pms])
    mockEndpointRows([imported('GET /a')])
    mockSources({
      contracts: [development, manual],
      endpoints: [{ key: 'GET /a', contracts: [{ id: development.id, compare_hash: 'h1' }, { id: manual.id, compare_hash: 'h2' }] }],
    })
    const user = userEvent.setup()
    const { unmount } = renderTab()

    await user.click(await screen.findByRole('button', { name: 'Remove the Manual push contract' }))
    expect(await screen.findByText(/No endpoint is only in this push, so none is marked removed\./)).toBeInTheDocument()
    expect(screen.getByText(/A push without an environment stores a new one\./)).toBeInTheDocument()
    unmount()

    mockSources({ contracts: [development], endpoints: [{ key: 'GET /a', contracts: [{ id: development.id, compare_hash: 'h1' }] }] })
    renderTab()
    await user.click(await screen.findByRole('button', { name: 'Remove the development contract' }))
    expect(await screen.findByText(/It is the only one stored, so no endpoint is marked removed\./)).toBeInTheDocument()
  })
  it('counts only endpoints that still exist and are not already marked', async () => {
    mockList([pms])
    mockEndpointRows([imported('GET /a'), imported('GET /b', '2026-10-01T00:00:00.000000Z')])
    mockSources({
      contracts: [development, manual],
      endpoints: [
        { key: 'GET /a', contracts: [{ id: development.id, compare_hash: 'h1' }] },
        { key: 'GET /b', contracts: [{ id: development.id, compare_hash: 'h1' }] },
        { key: 'GET /deleted', contracts: [{ id: development.id, compare_hash: 'h1' }] },
      ],
    })
    const user = userEvent.setup()
    renderTab()

    await user.click(await screen.findByRole('button', { name: 'Remove the development contract' }))
    expect(await screen.findByText(/1 endpoint only it has is marked Removed from source/)).toBeInTheDocument()
  })

  it('shows a skeleton while the environment list loads', async () => {
    mockList([pms])
    server.use(http.get(`${API}/projects/${project.id}/source-environments`, () => new Promise(() => {})))
    renderTab()

    await waitFor(() => expect(screen.getByText('pms')).toBeInTheDocument())
    expect(screen.getAllByRole('status', { name: 'Loading' }).length).toBeGreaterThan(0)
    expect(screen.queryByText('Pushes by environment')).not.toBeInTheDocument()
  })

  it('reports a failed removal and keeps the contract listed', async () => {
    vi.mocked(toast.error).mockClear()
    mockList([pms])
    mockSources({ contracts: [development, manual], endpoints: [] })
    server.use(
      http.delete(`${API}/integrations/${pms.id}/contracts/:contract`, () =>
        HttpResponse.json({ message: 'No query results for model.' }, { status: 404 }),
      ),
    )
    const user = userEvent.setup()
    renderTab()

    await user.click(await screen.findByRole('button', { name: 'Remove the development contract' }))
    const dialog = await screen.findByRole('dialog', { name: 'Remove the development contract?' })
    await user.click(within(dialog).getByRole('button', { name: 'Remove' }))

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('404 — No query results for model.', expect.anything()))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(within(screen.getByRole('list', { name: 'Pushes by environment' })).getByText('development')).toBeInTheDocument()
  })

  it('disables Remove while the removal is in flight', async () => {
    let requests = 0
    const pending: Array<() => void> = []
    mockList([pms])
    mockSources({ contracts: [development, manual], endpoints: [] })
    server.use(
      http.delete(`${API}/integrations/${pms.id}/contracts/:contract`, async () => {
        requests++
        await new Promise<void>((resolve) => pending.push(resolve))
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const user = userEvent.setup()
    renderTab()

    await user.click(await screen.findByRole('button', { name: 'Remove the development contract' }))
    const confirm = within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remove' })
    await user.click(confirm)
    await waitFor(() => expect(confirm).toBeDisabled())
    await user.click(confirm)
    expect(requests).toBe(1)

    pending.forEach((resolve) => resolve())
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })
})
