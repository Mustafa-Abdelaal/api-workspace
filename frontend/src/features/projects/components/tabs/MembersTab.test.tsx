import { describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { toast } from 'sonner'
import { MembersTab } from './MembersTab'
import { server } from '@/test/server'
import { mockToken } from '@/test/handlers'
import { useAuthStore } from '@/lib/authStore'
import { renderWithProviders } from '@/test/renderWithProviders'
import { playEffect } from '@/lib/sakuga'
import type { Project, ProjectMember } from '@/types/project'

vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(() => Promise.resolve()), stopEffects: vi.fn() }))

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
  is_official: false,
  owner_name: 'Test User',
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

const qaMember: ProjectMember = {
  id: '01JRTEST0000000MEMBER0003',
  project_id: project.id,
  user_id: '01JRTEST000000USER00000003',
  role: 'qa',
  can_edit: false,
  edit_override: null,
  user: { id: '01JRTEST000000USER00000003', name: 'Quinn QA', email: 'quinn@example.test', must_change_password: false },
  created_at: '2026-01-03T00:00:00.000000Z',
  updated_at: '2026-01-03T00:00:00.000000Z',
}

function renderMembersTab(viewedProject: Project = project) {
  useAuthStore.setState({ token: mockToken, user: null })
  return renderWithProviders(<MembersTab project={viewedProject} />)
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

  it('keeps the role explanation behind an info icon', async () => {
    server.use(
      http.get(`${API}/projects/${project.id}/members`, () => HttpResponse.json({ data: [ownerMember] })),
    )
    renderMembersTab()

    await waitFor(() => expect(screen.getByText('Owner User')).toBeInTheDocument())
    expect(screen.getByText('Roles')).toBeVisible()
    expect(screen.queryByRole('list', { name: 'What each role can do' })).not.toBeInTheDocument()
    expect(document.querySelector('[data-slot="tooltip-content"]')).toBeNull()
    expect(screen.getByText('O', { selector: 'div' })).toHaveClass('text-yellow-800')
  })

  it('describes the roles through the info icon: the intro and every role line', async () => {
    server.use(
      http.get(`${API}/projects/${project.id}/members`, () => HttpResponse.json({ data: [ownerMember] })),
    )
    const user = userEvent.setup()
    renderMembersTab()

    await waitFor(() => expect(screen.getByText('Owner User')).toBeInTheDocument())

    const trigger = screen.getByRole('button', { name: 'About roles' })
    await user.hover(trigger)
    await waitFor(() => expect(document.querySelector('[data-slot="tooltip-content"]')).not.toBeNull())
    const popup = document.querySelector('[data-slot="tooltip-content"]') as HTMLElement
    expect(popup).toHaveTextContent('Roles apply to this project only.')
    expect(trigger).toHaveAccessibleDescription(expect.stringContaining('Roles apply to this project only.'))
    for (const line of [
      'Owner manages members and always edits.',
      'Backend edits endpoints, contracts and variables by default.',
      'Frontend views everything, sends requests and runs workflows; read-only by default.',
      'QA views everything, sends requests and runs workflows; read-only by default.',
    ]) {
      expect(popup).toHaveTextContent(line)
      expect(trigger).toHaveAccessibleDescription(expect.stringContaining(line))
    }
  })

  it('copy-pop plays on the Copy password button after the password was copied', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn().mockResolvedValue(undefined) }, configurable: true })
    vi.mocked(playEffect).mockClear()
    server.use(
      http.get(`${API}/projects/${project.id}/members`, () =>
        HttpResponse.json({ data: [ownerMember, pendingMember] }),
      ),
    )
    const user = userEvent.setup()
    renderMembersTab()

    await waitFor(() => expect(screen.getByText(/Jordan Q/)).toBeInTheDocument())
    const copy = screen.getByRole('button', { name: 'Copy password' })
    await user.click(copy)
    await waitFor(() => expect(playEffect).toHaveBeenCalledTimes(1))
    expect(vi.mocked(playEffect).mock.calls[0][0]).toBe(copy)
    expect(vi.mocked(playEffect).mock.calls[0][1]).toBe('copy-pop')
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
    let postedRole: string | null = null
    server.use(
      http.get(`${API}/projects/${project.id}/members`, () =>
        HttpResponse.json({ data: [ownerMember] }),
      ),
      http.get(`${API}/users`, () => HttpResponse.json({ data: [] })),
      http.post(`${API}/projects/${project.id}/members`, async ({ request }) => {
        const body = (await request.json()) as { name: string; email: string; role: string }
        postedRole = body.role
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
    // No role is preselected, so the invite waits for one (UX-member-role-default).
    expect(screen.getByRole('button', { name: 'Invite newperson@example.test' })).toBeDisabled()
    await user.click(screen.getByRole('combobox', { name: 'Role for the new member' }))
    await user.click(await screen.findByRole('option', { name: 'QA' }))
    await user.click(screen.getByRole('button', { name: 'Invite newperson@example.test' }))
    await waitFor(() =>
      expect(screen.queryByText(/No existing account for/)).not.toBeInTheDocument(),
    )
    expect(postedRole).toBe('qa')
  })

  it("confirms a member's role change with a toast (UX-settings-save-feedback)", async () => {
    server.use(
      http.get(`${API}/projects/${project.id}/members`, () => HttpResponse.json({ data: [ownerMember, qaMember] })),
      http.put(`${API}/members/${qaMember.id}`, () =>
        HttpResponse.json({ data: { ...qaMember, role: 'backend', can_edit: true } }),
      ),
    )
    const toastSuccess = vi.spyOn(toast, 'success')
    const user = userEvent.setup()
    renderMembersTab()

    await user.click(await screen.findByRole('combobox', { name: 'Role of Quinn QA' }))
    await user.click(await screen.findByRole('option', { name: 'Backend' }))

    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('Quinn QA is now Backend'))
    toastSuccess.mockRestore()
  })

  it('adds an existing user only after a role is picked, with that role (UX-member-role-default)', async () => {
    let postedBody: { user_id?: string; role?: string } | null = null
    server.use(
      http.get(`${API}/projects/${project.id}/members`, () =>
        HttpResponse.json({ data: [ownerMember] }),
      ),
      http.get(`${API}/users`, () => HttpResponse.json({ data: [qaMember.user] })),
      http.post(`${API}/projects/${project.id}/members`, async ({ request }) => {
        postedBody = (await request.json()) as { user_id: string; role: string }
        return HttpResponse.json({ data: { ...qaMember, role: 'frontend' } }, { status: 201 })
      }),
    )
    const user = userEvent.setup()
    renderMembersTab()

    await waitFor(() => expect(screen.getByText('Owner User')).toBeInTheDocument())
    expect(screen.getByRole('combobox', { name: 'Role for the new member' })).toHaveTextContent('Pick a role')
    await user.type(screen.getByPlaceholderText('Search by name or email…'), 'Quinn')
    await user.click(await screen.findByRole('button', { name: /Quinn QA/ }))
    expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled()
    expect(screen.getByText('Pick a role to add them.')).toBeInTheDocument()

    await user.click(screen.getByRole('combobox', { name: 'Role for the new member' }))
    await user.click(await screen.findByRole('option', { name: 'Frontend' }))
    await user.click(screen.getByRole('button', { name: 'Add' }))

    await waitFor(() => expect(postedBody).toEqual({ user_id: qaMember.user.id, role: 'frontend' }))
    // The form resets to no role, so the next add is an explicit choice too.
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Role for the new member' })).toHaveTextContent('Pick a role'),
    )
  })

  describe('Can edit', () => {
    it('lets the owner grant edit to a QA member and marks the override as custom', async () => {
      let members = [ownerMember, qaMember]
      let sentBody: unknown = null
      server.use(
        http.get(`${API}/projects/${project.id}/members`, () => HttpResponse.json({ data: members })),
        http.put(`${API}/members/${qaMember.id}`, async ({ request }) => {
          sentBody = await request.json()
          const updated = { ...qaMember, can_edit: true, edit_override: true }
          members = [ownerMember, updated]
          return HttpResponse.json({ data: updated })
        }),
      )
      const user = userEvent.setup()
      renderMembersTab()

      const toggle = await screen.findByRole('checkbox', { name: 'Quinn QA can edit' })
      expect(toggle).not.toBeChecked()
      expect(screen.queryByText('custom')).not.toBeInTheDocument()

      await user.click(toggle)

      await waitFor(() => expect(screen.getByRole('checkbox', { name: 'Quinn QA can edit' })).toBeChecked())
      expect(sentBody).toEqual({ can_edit: true })
      expect(screen.getByText('custom')).toBeInTheDocument()
    })

    it('lets the owner revoke edit from a Backend member', async () => {
      const backendMember: ProjectMember = { ...qaMember, role: 'backend', can_edit: true, user: { ...qaMember.user, name: 'Blake Backend' } }
      let members = [ownerMember, backendMember]
      let sentBody: unknown = null
      server.use(
        http.get(`${API}/projects/${project.id}/members`, () => HttpResponse.json({ data: members })),
        http.put(`${API}/members/${backendMember.id}`, async ({ request }) => {
          sentBody = await request.json()
          const updated = { ...backendMember, can_edit: false, edit_override: false }
          members = [ownerMember, updated]
          return HttpResponse.json({ data: updated })
        }),
      )
      const user = userEvent.setup()
      renderMembersTab()

      const toggle = await screen.findByRole('checkbox', { name: 'Blake Backend can edit' })
      expect(toggle).toBeChecked()
      await user.click(toggle)

      await waitFor(() => expect(screen.getByRole('checkbox', { name: 'Blake Backend can edit' })).not.toBeChecked())
      expect(sentBody).toEqual({ can_edit: false })
      expect(screen.getByText('custom')).toBeInTheDocument()
    })

    it('lets the owner grant edit to a pending invitee', async () => {
      let sentBody: unknown = null
      server.use(
        http.get(`${API}/projects/${project.id}/members`, () => HttpResponse.json({ data: [ownerMember, pendingMember] })),
        http.put(`${API}/members/${pendingMember.id}`, async ({ request }) => {
          sentBody = await request.json()
          return HttpResponse.json({ data: { ...pendingMember, can_edit: true, edit_override: true } })
        }),
      )
      const user = userEvent.setup()
      renderMembersTab()

      await user.click(await screen.findByRole('checkbox', { name: 'Jordan Q can edit' }))

      await waitFor(() => expect(sentBody).toEqual({ can_edit: true }))
    })

    it("keeps the owner's own row checked and locked", async () => {
      server.use(
        http.get(`${API}/projects/${project.id}/members`, () => HttpResponse.json({ data: [ownerMember, qaMember] })),
      )
      renderMembersTab()

      const ownerToggle = await screen.findByRole('checkbox', { name: 'Owner User can edit' })
      expect(ownerToggle).toBeChecked()
      expect(ownerToggle).toHaveAttribute('aria-disabled', 'true')
    })

    it('shows each member’s edit right read-only to a member who is not the owner', async () => {
      server.use(
        http.get(`${API}/projects/${project.id}/members`, () =>
          HttpResponse.json({ data: [ownerMember, { ...qaMember, can_edit: true, edit_override: true }] }),
        ),
      )
      renderMembersTab({ ...project, my_role: 'qa', my_can_edit: true })

      const qaToggle = await screen.findByRole('checkbox', { name: 'Quinn QA can edit' })
      expect(qaToggle).toBeChecked()
      expect(qaToggle).toHaveAttribute('aria-disabled', 'true')
      expect(screen.queryByRole('button', { name: 'Remove Quinn QA' })).not.toBeInTheDocument()
    })

    it('reverts the checkbox and reports the error when the update fails', async () => {
      server.use(
        http.get(`${API}/projects/${project.id}/members`, () => HttpResponse.json({ data: [ownerMember, qaMember] })),
        http.put(`${API}/members/${qaMember.id}`, () => HttpResponse.json({ message: 'Server Error' }, { status: 500 })),
      )
      const toastErrorSpy = vi.spyOn(toast, 'error')
      const user = userEvent.setup()
      renderMembersTab()

      await user.click(await screen.findByRole('checkbox', { name: 'Quinn QA can edit' }))

      await waitFor(() => expect(toastErrorSpy).toHaveBeenCalledWith('500 — Server Error', expect.anything()))
      expect(screen.getByRole('checkbox', { name: 'Quinn QA can edit' })).not.toBeChecked()
      toastErrorSpy.mockRestore()
    })
  })
})
