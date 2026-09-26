import { describe, expect, it } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MembersTab } from './MembersTab'
import { server } from '@/test/server'
import { mockToken } from '@/test/handlers'
import { useAuthStore } from '@/lib/authStore'
import { renderWithProviders } from '@/test/renderWithProviders'
import type { Project, ProjectMember } from '@/types/project'

const API = 'http://localhost:8000/api'

const project: Project = {
  id: '01JRTEST00000000PROJECT01',
  name: 'RX',
  description: null,
  base_url: null,
  default_auth_type: 'none',
  default_auth_config: null,
  my_role: 'owner',
  my_can_edit: true,
  member_count: 2,
  is_verified: false,
  created_at: '2026-01-01T00:00:00.000000Z',
  updated_at: '2026-01-01T00:00:00.000000Z',
}

const ownerMember: ProjectMember = {
  id: '01JRTEST0000000MEMBER0001',
  project_id: project.id,
  user_id: '01JRTEST000000USER00000001',
  role: 'owner',
  can_edit: true,
  edit_override: null,
  user: { id: '01JRTEST000000USER00000001', name: 'Owner User', email: 'owner@example.com', must_change_password: false },
  created_at: '2026-01-01T00:00:00.000000Z',
  updated_at: '2026-01-01T00:00:00.000000Z',
}

const pendingMember: ProjectMember = {
  id: '01JRTEST0000000MEMBER0002',
  project_id: project.id,
  user_id: '01JRTEST000000USER00000002',
  role: 'qa',
  can_edit: false,
  edit_override: null,
  user: { id: '01JRTEST000000USER00000002', name: 'Jordan Q', email: 'jordan.q@example.test', must_change_password: true },
  temp_password: 'temporary-pass1',
  created_at: '2026-01-02T00:00:00.000000Z',
  updated_at: '2026-01-02T00:00:00.000000Z',
}

function renderMembersTab() {
  useAuthStore.setState({ token: mockToken, user: null })
  return renderWithProviders(<MembersTab project={project} />)
}

describe('MembersTab', () => {
  it('renders active and pending members in separate sections', async () => {
    server.use(
      http.get(`${API}/projects/${project.id}/members`, () =>
        HttpResponse.json({ data: [ownerMember, pendingMember] }),
      ),
    )
    renderMembersTab()

    await waitFor(() => expect(screen.getByText('Owner User')).toBeInTheDocument())
    expect(screen.getByText('Pending — not yet signed in')).toBeInTheDocument()
    expect(screen.getByText(/Jordan Q/)).toBeInTheDocument()
    expect(screen.getByText('jordan.q@example.test')).toBeInTheDocument()
  })

  it('reveals the temporary password only after clicking show', async () => {
    server.use(
      http.get(`${API}/projects/${project.id}/members`, () =>
        HttpResponse.json({ data: [ownerMember, pendingMember] }),
      ),
    )
    const user = userEvent.setup()
    renderMembersTab()

    await waitFor(() => expect(screen.getByText(/Jordan Q/)).toBeInTheDocument())
    expect(screen.queryByText('temp orar y-pa ss1')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Show password' }))
    expect(screen.getByText('temp orar y-pa ss1')).toBeInTheDocument()
  })

  it('cancels a pending invite via the confirmation dialog', async () => {
    server.use(
      http.get(`${API}/projects/${project.id}/members`, () =>
        HttpResponse.json({ data: [ownerMember, pendingMember] }),
      ),
      http.delete(`${API}/members/${pendingMember.id}`, () => new HttpResponse(null, { status: 204 })),
    )
    const user = userEvent.setup()
    renderMembersTab()

    await waitFor(() => expect(screen.getByText(/Jordan Q/)).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: `Cancel invite for ${pendingMember.user.name}` }))
    await waitFor(() => expect(screen.getByText('Cancel invite?')).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Cancel invite' }))
    await waitFor(() => expect(screen.queryByText('Cancel invite?')).not.toBeInTheDocument())
  })

  it('offers to invite a new user by name and email when search returns nothing', async () => {
    server.use(
      http.get(`${API}/projects/${project.id}/members`, () =>
        HttpResponse.json({ data: [ownerMember] }),
      ),
      http.get(`${API}/users`, () => HttpResponse.json({ data: [] })),
      http.post(`${API}/projects/${project.id}/members`, async ({ request }) => {
        const body = (await request.json()) as { name: string; email: string; role: string }
        return HttpResponse.json({
          data: {
            ...pendingMember,
            user: { ...pendingMember.user, name: body.name, email: body.email },
          },
        }, { status: 201 })
      }),
    )
    const user = userEvent.setup()
    renderMembersTab()

    await waitFor(() => expect(screen.getByText('Owner User')).toBeInTheDocument())
    await user.type(screen.getByPlaceholderText('Search by name or email…'), 'newperson@example.test')
    await waitFor(() =>
      expect(screen.getByText(/No existing account for/)).toBeInTheDocument(),
    )
    await user.type(screen.getByLabelText('Name'), 'New Person')
    await user.click(screen.getByRole('button', { name: 'Invite newperson@example.test' }))
    await waitFor(() =>
      expect(screen.queryByText(/No existing account for/)).not.toBeInTheDocument(),
    )
  })
})
