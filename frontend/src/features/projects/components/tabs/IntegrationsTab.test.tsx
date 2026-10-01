import { describe, expect, it } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { IntegrationsTab } from './IntegrationsTab'
import { server } from '@/test/server'
import { mockToken } from '@/test/handlers'
import { useAuthStore } from '@/lib/authStore'
import { renderWithProviders } from '@/test/renderWithProviders'
import type { Project, ProjectIntegration } from '@/types/project'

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
})
