import { describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { IntegrationsTab } from './IntegrationsTab'
import { server } from '@/test/server'
import { mockToken, mockUser } from '@/test/handlers'
import { useAuthStore } from '@/lib/authStore'
import { renderWithProviders } from '@/test/renderWithProviders'
import type { IntegrationUserToken, Project, ProjectIntegration } from '@/types/project'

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

const ownCode: IntegrationUserToken = {
  id: '01JRTEST0000000USERTOKEN01',
  project_integration_id: pms.id,
  user: { id: mockUser.id, name: mockUser.name, email: mockUser.email },
  token_last_four: 'm1n2',
  last_used_at: null,
  created_at: '2026-10-17T00:00:00.000000Z',
  updated_at: '2026-10-17T00:00:00.000000Z',
}

function mockList(rows: ProjectIntegration[]) {
  server.use(http.get(`${API}/projects/${project.id}/integrations`, () => HttpResponse.json({ data: rows })))
}

function renderTab() {
  useAuthStore.setState({ token: mockToken, user: mockUser })
  return renderWithProviders(<IntegrationsTab project={project} />)
}

describe('IntegrationsTab words', () => {
  it('opens with one line and keeps the long explanation behind How it works', async () => {
    mockList([])
    const user = userEvent.setup()
    renderTab()

    expect(await screen.findByText('Your backend pushes its OpenAPI contract here.')).toBeInTheDocument()
    const toggle = screen.getByRole('button', { name: 'How it works' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText(/A backend can push its OpenAPI contract/)).not.toBeInTheDocument()

    await user.click(toggle)

    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText(/A backend can push its OpenAPI contract/)).toBeInTheDocument()
  })

  it('offers closed push scripts on the pms row that open with this project\'s sync URL', async () => {
    mockList([pms])
    const user = userEvent.setup()
    renderTab()

    const toggle = await screen.findByRole('button', { name: 'Push from your pipeline' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('group', { name: 'Push scripts for pms' })).not.toBeInTheDocument()

    await user.click(toggle)

    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    const panel = screen.getByRole('group', { name: 'Push scripts for pms' })
    expect(within(panel).getAllByRole('tab')).toHaveLength(6)
    const code = within(panel).getByText((_, element) => element?.tagName === 'PRE')
    expect(code.textContent).toContain('/api/integrations/pms/sync')
  })

  it('puts the personal-codes explanation in a tip and drops the stale dry-run note', async () => {
    mockList([pms])
    server.use(http.get(`${API}/integrations/${pms.id}/user-tokens`, () => HttpResponse.json({ data: [ownCode] })))
    renderTab()

    expect(await screen.findByText('Push your local work as you.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'About personal codes' })).toBeInTheDocument()
    expect(screen.queryByText(/private local environments/)).not.toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/aren.t available yet/)

    const snippet = await screen.findByText((_, el) => el?.tagName === 'PRE')
    expect(snippet.textContent).toContain('"environment": "local"')
    expect(snippet.textContent).not.toContain('dry_run')
  })

  it('shows the key rule only as the error, with a short placeholder', async () => {
    mockList([])
    server.use(
      http.post(`${API}/projects/${project.id}/integrations`, () =>
        HttpResponse.json(
          { message: 'The key must be lowercase.', errors: { key: ['The key must be lowercase.'] } },
          { status: 422 },
        ),
      ),
    )
    const user = userEvent.setup()
    renderTab()

    const input = await screen.findByLabelText('Add integration')
    expect(input).toHaveAttribute('placeholder', 'key, e.g. pms')
    expect(screen.getByRole('button', { name: 'About the integration key' })).toBeInTheDocument()
    expect(screen.queryByText(/e\.g\. pms\. Lowercase/)).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(input).not.toHaveAttribute('aria-describedby')

    await user.type(input, 'PMS')
    await user.click(screen.getByRole('button', { name: 'Add' }))

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('The key must be lowercase.'))
    expect(input).toHaveAttribute('aria-describedby', 'integration-key-error')
  })
})
