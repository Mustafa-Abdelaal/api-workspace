import { describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { formatExactTime } from '@/lib/formatTime'
import { IntegrationsTab } from './IntegrationsTab'
import { useRemoveProjectMember } from '@/features/projects/queries/useProjectMemberMutations'
import { server } from '@/test/server'
import { mockToken, mockUser } from '@/test/handlers'
import { useAuthStore } from '@/lib/authStore'
import { renderWithProviders } from '@/test/renderWithProviders'
import type { IntegrationUserToken, Project, ProjectIntegration } from '@/types/project'
import type { ContractRemovalPreview, IntegrationContract, SourceEnvironments } from '@/types/sourceEnvironments'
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
  is_official: false,
  owner_name: 'Test User',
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

function mockSources(sources: SourceEnvironments) {
  server.use(http.get(`${API}/projects/${project.id}/source-environments`, () => HttpResponse.json({ data: sources })))
}

function mockPreview(preview: ContractRemovalPreview) {
  server.use(http.get(`${API}/integrations/${pms.id}/contracts/:contract/removal-preview`, () => HttpResponse.json({ data: preview })))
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

  it('counts the endpoints a push deleted', async () => {
    mockList([pms])
    mockSources({ contracts: [{ ...manual, summary: { added: 0, changed: 0, removed: 3, unchanged: 117, deleted: 3, detached_steps: 1 } }], endpoints: [] })
    renderTab(editorProject)

    const list = await screen.findByRole('list', { name: 'Pushes by environment' })
    expect(within(list).getByText('0 added · 0 changed · 3 removed · 117 unchanged · 3 deleted')).toBeInTheDocument()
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

  it('removes a contract after a confirmation that counts what it deletes', async () => {
    let removed: string | null = null
    let removedUrl = ''
    let sources: SourceEnvironments = { contracts: [development, manual], endpoints: [] }
    mockList([pms])
    mockPreview({
      deleted: [{ key: 'GET /a', name: 'A' }, { key: 'GET /b', name: 'B' }],
      detached_steps: [{ step_id: 's1', label: 'Create', workflow_id: 'w1', workflow: 'Checkout', endpoint: 'GET /a' }],
      synced: 40,
      mass_delete: false,
    })
    server.use(
      http.get(`${API}/projects/${project.id}/source-environments`, () => HttpResponse.json({ data: sources })),
      http.delete(`${API}/integrations/${pms.id}/contracts/:contract`, ({ params, request }) => {
        removed = params.contract as string
        removedUrl = request.url
        sources = { contracts: [manual], endpoints: [] }
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const user = userEvent.setup()
    renderTab()

    await user.click(await screen.findByRole('button', { name: 'Remove the development contract' }))
    const dialog = await screen.findByRole('dialog', { name: 'Remove the development contract?' })
    expect(await within(dialog).findByText(/2 endpoints no other push has are permanently deleted, with their examples and request history; Resources and folders the sync created that nothing uses any more go too\./)).toBeInTheDocument()
    expect(within(dialog).getByText(/A Login Token Automation that logs in through one of them switches off/)).toBeInTheDocument()
    expect(within(dialog).getByText(/1 Workflow step bound to them keeps sending its own request, unlinked\./)).toBeInTheDocument()
    expect(within(dialog).getByText(/The development environment and its variables stay/)).toBeInTheDocument()
    expect(within(dialog).queryByRole('checkbox')).not.toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Remove' }))

    await waitFor(() => expect(removed).toBe(development.id))
    expect(removedUrl).not.toContain('allow_mass_delete')
    await waitFor(() => expect(screen.queryByText('development')).not.toBeInTheDocument())
    expect(screen.getByText('Manual push')).toBeInTheDocument()
  })

  it('says nothing is deleted when removing the only contract, or one whose endpoints another push has', async () => {
    mockList([pms])
    mockSources({ contracts: [development, manual], endpoints: [] })
    const user = userEvent.setup()
    const { unmount } = renderTab()

    await user.click(await screen.findByRole('button', { name: 'Remove the Manual push contract' }))
    expect(await screen.findByText(/Every endpoint it has is in another push too, so none is deleted\./)).toBeInTheDocument()
    expect(screen.getByText(/A push without an environment stores a new one\./)).toBeInTheDocument()
    unmount()

    mockSources({ contracts: [development], endpoints: [] })
    renderTab()
    await user.click(await screen.findByRole('button', { name: 'Remove the development contract' }))
    expect(await screen.findByText(/It is the only one stored, so no endpoint is deleted\./)).toBeInTheDocument()
  })

  it('asks the owner to confirm a removal past the safety net and sends allow_mass_delete', async () => {
    let removedUrl = ''
    mockList([pms])
    mockSources({ contracts: [development, manual], endpoints: [] })
    mockPreview({
      deleted: Array.from({ length: 11 }, (_, i) => ({ key: `GET /${i}`, name: `E${i}` })),
      detached_steps: [],
      synced: 12,
      mass_delete: true,
    })
    server.use(
      http.delete(`${API}/integrations/${pms.id}/contracts/:contract`, ({ request }) => {
        removedUrl = request.url
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const user = userEvent.setup()
    renderTab()

    await user.click(await screen.findByRole('button', { name: 'Remove the development contract' }))
    const dialog = await screen.findByRole('dialog', { name: 'Remove the development contract?' })
    expect(await within(dialog).findByText(/This deletes 11 of the project's 12 synced endpoints, more than a quarter of them\./)).toBeInTheDocument()
    // Part of the dialog's description, so screen readers announce it with the rest.
    expect(dialog).toHaveAccessibleDescription(/This deletes 11 of the project's 12 synced endpoints/)
    const remove = within(dialog).getByRole('button', { name: 'Remove' })
    expect(remove).toBeDisabled()

    await user.click(within(dialog).getByRole('checkbox', { name: 'Delete 11 endpoints permanently' }))
    expect(remove).toBeEnabled()
    await user.click(remove)

    await waitFor(() => expect(removedUrl).toContain('allow_mass_delete=1'))
  })

  it('keeps Remove off while counting, and lets the server decide when counting fails', async () => {
    mockList([pms])
    mockSources({ contracts: [development, manual], endpoints: [] })
    server.use(http.get(`${API}/integrations/${pms.id}/contracts/:contract/removal-preview`, () => new Promise(() => {})))
    const user = userEvent.setup()
    const { unmount } = renderTab()

    await user.click(await screen.findByRole('button', { name: 'Remove the development contract' }))
    const dialog = await screen.findByRole('dialog', { name: 'Remove the development contract?' })
    expect(within(dialog).getByText(/Counting the endpoints it deletes/)).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Remove' })).toBeDisabled()
    unmount()

    server.use(
      http.get(`${API}/integrations/${pms.id}/contracts/:contract/removal-preview`, () =>
        HttpResponse.json({ message: 'Server Error' }, { status: 500 }),
      ),
    )
    renderTab()
    await user.click(await screen.findByRole('button', { name: 'Remove the development contract' }))
    const failed = await screen.findByRole('dialog', { name: 'Remove the development contract?' })
    expect(await within(failed).findByText(/Postboy couldn't count them\./)).toBeInTheDocument()
    expect(within(failed).getByRole('button', { name: 'Remove' })).toBeEnabled()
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

// ── Personal codes (ADR 037 §2) ──────────────────────────────────────────────

const issuedPersonal = `pbu_${'B'.repeat(36)}5def`

function personalCode(overrides: Partial<IntegrationUserToken> = {}): IntegrationUserToken {
  return {
    id: '01JRTEST0000000USERTOKEN01',
    project_integration_id: pms.id,
    user: { id: mockUser.id, name: mockUser.name, email: mockUser.email },
    token_last_four: 'm1n2',
    last_used_at: null,
    created_at: '2026-10-17T00:00:00.000000Z',
    updated_at: '2026-10-17T00:00:00.000000Z',
    ...overrides,
  }
}

const teammateCode = personalCode({
  id: '01JRTEST0000000USERTOKEN02',
  user: { id: '01JRTEST00000000TEAMMATE01', name: 'Sara Backend', email: 'sara@example.test' },
  token_last_four: 'q7r8',
  last_used_at: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
})

function mockCodes(rows: IntegrationUserToken[]) {
  server.use(http.get(`${API}/integrations/${pms.id}/user-tokens`, () => HttpResponse.json({ data: rows })))
}

function renderPersonal(viewedProject: Project = project) {
  mockList([pms])
  useAuthStore.setState({ token: mockToken, user: mockUser })
  return renderWithProviders(<IntegrationsTab project={viewedProject} />)
}

describe('IntegrationsTab personal codes', () => {
  it('shows a skeleton while the codes load', async () => {
    server.use(http.get(`${API}/integrations/${pms.id}/user-tokens`, () => new Promise(() => {})))
    renderPersonal()

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Personal codes' })).toBeInTheDocument())
    expect(screen.getAllByRole('status', { name: 'Loading' }).length).toBeGreaterThan(0)
  })

  it('says so when the codes fail to load', async () => {
    server.use(
      http.get(`${API}/integrations/${pms.id}/user-tokens`, () => HttpResponse.json({ message: 'Server Error' }, { status: 500 })),
    )
    renderPersonal()

    expect(await screen.findByText("Couldn't load personal codes.")).toBeInTheDocument()
  })

  it('shows no personal codes section before the project has an integration', async () => {
    mockList([])
    useAuthStore.setState({ token: mockToken, user: mockUser })
    renderWithProviders(<IntegrationsTab project={project} />)

    await waitFor(() => expect(screen.getByText('No integrations yet.')).toBeInTheDocument())
    expect(screen.queryByRole('heading', { name: 'Personal codes' })).not.toBeInTheDocument()
  })

  it('generates your code and shows it once, masked behind its prefix until revealed', async () => {
    mockCodes([])
    server.use(
      http.post(`${API}/integrations/${pms.id}/user-tokens`, () => {
        mockCodes([personalCode({ token_last_four: '5def' })])
        return HttpResponse.json({ data: personalCode({ token_last_four: '5def', token: issuedPersonal }) }, { status: 201 })
      }),
    )
    const user = userEvent.setup()
    renderPersonal(editorProject)

    expect(await screen.findByText('You have no personal code yet.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Generate personal code' }))

    const panel = await screen.findByRole('status')
    expect(within(panel).getByText(`pbu_${'•'.repeat(12)}5def`)).toBeInTheDocument()
    await user.click(within(panel).getByRole('button', { name: 'Show personal code' }))
    expect(within(panel).getByText(issuedPersonal)).toBeInTheDocument()
    expect(within(panel).getByRole('button', { name: 'Copy personal code' })).toBeInTheDocument()

    await waitFor(() => expect(screen.getByText('5def')).toBeInTheDocument())
    await user.click(within(panel).getByRole('button', { name: 'Done' }))
    expect(screen.queryByText(issuedPersonal)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Generate personal code' })).not.toBeInTheDocument()
  })

  it('shows your code with when it was last used and a push request that names local', async () => {
    mockCodes([personalCode({ last_used_at: new Date(Date.now() - 5 * 60 * 1000).toISOString() })])
    renderPersonal(editorProject)

    expect(await screen.findByText('m1n2')).toBeInTheDocument()
    expect(screen.getByText('5 minutes ago')).toBeInTheDocument()
    const snippet = screen.getByText((_, el) => el?.tagName === 'PRE')
    expect(snippet.textContent).toContain(`PUT ${API}/integrations/pms/sync`)
    expect(snippet.textContent).toContain('"environment": "local"')
    expect(screen.getByRole('button', { name: 'Copy personal push request' })).toBeInTheDocument()
    expect(screen.queryByText(/^pbu_/)).not.toBeInTheDocument()
  })

  it('rotates your code after confirmation and shows the new one', async () => {
    mockCodes([personalCode()])
    server.use(
      http.post(`${API}/user-tokens/${personalCode().id}/rotate`, () =>
        HttpResponse.json({ data: personalCode({ token_last_four: '5def', token: issuedPersonal }) }),
      ),
    )
    const user = userEvent.setup()
    renderPersonal(editorProject)

    await user.click(await screen.findByRole('button', { name: 'Rotate your personal code' }))
    expect(await screen.findByText('Rotate your personal code?')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Rotate' }))

    const panel = await screen.findByRole('status')
    await user.click(within(panel).getByRole('button', { name: 'Show personal code' }))
    expect(within(panel).getByText(issuedPersonal)).toBeInTheDocument()
  })

  it('revokes your code after confirmation', async () => {
    let revoked = false
    mockCodes([personalCode()])
    server.use(
      http.delete(`${API}/user-tokens/${personalCode().id}`, () => {
        revoked = true
        mockCodes([])
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const user = userEvent.setup()
    renderPersonal(editorProject)

    await user.click(await screen.findByRole('button', { name: 'Revoke your personal code' }))
    expect(await screen.findByText('Revoke your personal code?')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Revoke' }))

    expect(await screen.findByText('You have no personal code yet.')).toBeInTheDocument()
    expect(revoked).toBe(true)
  })

  it("lists other members' codes for the owner, without the secret, and revokes one", async () => {
    let revokedId: string | null = null
    mockCodes([personalCode(), teammateCode])
    server.use(
      http.delete(`${API}/user-tokens/:id`, ({ params }) => {
        revokedId = params.id as string
        mockCodes([personalCode()])
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const user = userEvent.setup()
    renderPersonal()

    const list = await screen.findByRole('list', { name: "Members' personal codes" })
    expect(within(list).getByText('Sara Backend')).toBeInTheDocument()
    expect(within(list).getByText('q7r8')).toBeInTheDocument()
    expect(within(list).getByText('2 hours ago')).toBeInTheDocument()
    expect(within(list).queryByText('m1n2')).not.toBeInTheDocument()

    await user.click(within(list).getByRole('button', { name: "Revoke Sara Backend's personal code" }))
    expect(await screen.findByText("Revoke Sara Backend's personal code?")).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Revoke' }))

    expect(await screen.findByText('No other member has a personal code.')).toBeInTheDocument()
    expect(revokedId).toBe(teammateCode.id)
  })

  it('reports a failed generate and keeps offering it', async () => {
    vi.mocked(toast.error).mockClear()
    mockCodes([])
    server.use(
      http.post(`${API}/integrations/${pms.id}/user-tokens`, () =>
        HttpResponse.json({ message: 'Server Error' }, { status: 500 }),
      ),
    )
    const user = userEvent.setup()
    renderPersonal(editorProject)

    await user.click(await screen.findByRole('button', { name: 'Generate personal code' }))

    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    expect(screen.getByRole('button', { name: 'Generate personal code' })).toBeInTheDocument()
  })

  it('offers no code to a member who may not edit, and no member list', async () => {
    mockCodes([])
    renderPersonal({ ...project, my_role: 'qa', my_can_edit: false })

    expect(await screen.findByText('Members who can edit this project can generate a personal code.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Generate personal code' })).not.toBeInTheDocument()
    expect(screen.queryByText("Members' personal codes")).not.toBeInTheDocument()
  })

  it("drops a removed member's code from the owner's list, since removal revokes it", async () => {
    mockCodes([personalCode(), teammateCode])
    server.use(
      http.delete(`${API}/members/:id`, () => {
        mockCodes([personalCode()])
        return new HttpResponse(null, { status: 204 })
      }),
    )
    function RemoveTeammate() {
      const removeMember = useRemoveProjectMember(project.id)
      return <button type="button" onClick={() => removeMember.mutate('01JRTEST0000000MEMBERSARA1')}>Remove Sara</button>
    }
    const user = userEvent.setup()
    mockList([pms])
    useAuthStore.setState({ token: mockToken, user: mockUser })
    renderWithProviders(<><IntegrationsTab project={project} /><RemoveTeammate /></>)

    expect(await screen.findByText('Sara Backend')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Remove Sara' }))

    expect(await screen.findByText('No other member has a personal code.')).toBeInTheDocument()
    expect(screen.queryByText('Sara Backend')).not.toBeInTheDocument()
  })

  it('lets a member who lost the edit right revoke, but not rotate, their code', async () => {
    mockCodes([personalCode()])
    renderPersonal({ ...project, my_role: 'qa', my_can_edit: false })

    expect(await screen.findByText('m1n2')).toBeInTheDocument()
    expect(screen.getByText(/so your code stops working while that lasts/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Revoke your personal code' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Rotate your personal code' })).not.toBeInTheDocument()
    expect(screen.queryByText((_, el) => el?.tagName === 'PRE')).not.toBeInTheDocument()
    expect(screen.queryByText('Members who can edit this project can generate a personal code.')).not.toBeInTheDocument()
  })
})
