import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { toast } from 'sonner'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { resetUIStore } from '@/lib/store'
import { useAuthStore } from '@/lib/authStore'
import { mockToken, mockUser } from '@/test/handlers'
import { AuthTab } from './AuthTab'
import type { Project } from '@/types/project'

function makeProject(overrides: Partial<Project> = {}): Project {
  return {
    id: '01JRTEST00000000PROJECT01',
    name: 'RX',
    description: null,
    base_url: null,
    default_auth_type: 'oauth2',
    default_auth_config: { type: 'oauth2', token_url: 'https://auth.test/token', client_id: 'app' },
    my_role: 'owner',
    my_can_edit: true,
    member_count: 1,
    is_verified: false,
    created_at: '2026-01-01T00:00:00.000000Z',
    updated_at: '2026-01-01T00:00:00.000000Z',
    ...overrides,
  }
}

describe('AuthTab — OAuth 2.0 Default Auth', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: mockToken, user: mockUser })
  })

  it('shows the OAuth 2.0 editor to a member who can edit', () => {
    renderWithProviders(<AuthTab project={makeProject()} />)

    expect(screen.getByRole('combobox', { name: 'OAuth2 token URL' })).toHaveValue('https://auth.test/token')
    expect(screen.getByRole('button', { name: 'Get new token' })).toBeInTheDocument()
  })

  it('shows a read-only member the type and the token controls, but no fields to edit', () => {
    renderWithProviders(<AuthTab project={makeProject({ my_role: 'qa', my_can_edit: false })} />)

    expect(screen.getByText('OAuth 2.0')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Get new token' })).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'OAuth2 token URL' })).not.toBeInTheDocument()
  })

  describe('saving', () => {
    afterEach(() => vi.restoreAllMocks())

    it('confirms a saved default auth with a toast (UX-settings-save-feedback)', async () => {
      const project = makeProject()
      server.use(
        http.patch(`http://localhost:8000/api/projects/${project.id}`, () => HttpResponse.json({ data: project })),
      )
      const toastSuccess = vi.spyOn(toast, 'success')
      const user = userEvent.setup()
      renderWithProviders(<AuthTab project={project} />)

      await user.type(screen.getByRole('combobox', { name: 'OAuth2 token URL' }), '/v2')
      await user.click(screen.getByRole('button', { name: 'Save' }))

      await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('Default auth saved'))
    })
  })
})
