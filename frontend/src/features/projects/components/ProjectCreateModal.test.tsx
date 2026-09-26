import { beforeEach, describe, it, expect, vi } from 'vitest'
import { screen, waitFor, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { mockUser, mockCreatedProjectId } from '@/test/handlers'
import { ProjectCreateModal } from './ProjectCreateModal'

const API = 'http://localhost:8000/api'

describe('ProjectCreateModal', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('renders "New Project" title', () => {
    renderWithProviders(
      <ProjectCreateModal open onOpenChange={vi.fn()} onCreated={vi.fn()} />,
    )
    expect(screen.getByText('New Project')).toBeInTheDocument()
  })

  it('focuses the project name field when it opens', async () => {
    renderWithProviders(
      <ProjectCreateModal open onOpenChange={vi.fn()} onCreated={vi.fn()} />,
    )
    await waitFor(() => expect(screen.getByLabelText('Project name')).toHaveFocus())
  })

  it('Create button is disabled when name is empty', () => {
    renderWithProviders(
      <ProjectCreateModal open onOpenChange={vi.fn()} onCreated={vi.fn()} />,
    )
    expect(screen.getByRole('button', { name: /create/i })).toBeDisabled()
  })

  it('Create button stays disabled for a whitespace-only name', () => {
    renderWithProviders(
      <ProjectCreateModal open onOpenChange={vi.fn()} onCreated={vi.fn()} />,
    )
    fireEvent.change(screen.getByLabelText('Project name'), { target: { value: '   ' } })
    expect(screen.getByRole('button', { name: /create/i })).toBeDisabled()
  })

  it('submitting creates a project, calls onCreated, and closes the modal', async () => {
    const onCreated = vi.fn()
    const onOpenChange = vi.fn()
    renderWithProviders(
      <ProjectCreateModal open onOpenChange={onOpenChange} onCreated={onCreated} />,
    )
    fireEvent.change(screen.getByLabelText('Project name'), {
      target: { value: 'Storefront API' },
    })
    fireEvent.click(screen.getByRole('button', { name: /create/i }))
    await waitFor(() => {
      expect(onCreated).toHaveBeenCalledWith(
        expect.objectContaining({ id: mockCreatedProjectId, name: 'Storefront API' }),
      )
    })
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('cancel closes the modal without creating a project', () => {
    const onOpenChange = vi.fn()
    const onCreated = vi.fn()
    renderWithProviders(
      <ProjectCreateModal open onOpenChange={onOpenChange} onCreated={onCreated} />,
    )
    fireEvent.click(screen.getByRole('button', { name: /cancel/i }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(onCreated).not.toHaveBeenCalled()
  })

  it('shows validation error message from API', async () => {
    server.use(
      http.post(`${API}/projects`, () =>
        HttpResponse.json(
          { message: 'Name taken.', errors: { name: ['Name taken.'] } },
          { status: 422 },
        ),
      ),
    )
    renderWithProviders(
      <ProjectCreateModal open onOpenChange={vi.fn()} onCreated={vi.fn()} />,
    )
    fireEvent.change(screen.getByLabelText('Project name'), { target: { value: 'Dup' } })
    fireEvent.click(screen.getByRole('button', { name: /create/i }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Name taken.'))
  })

  it('shows "Creating…" while the create request is in flight', async () => {
    const user = userEvent.setup()
    let resolve!: () => void
    server.use(
      http.post(`${API}/projects`, () =>
        new Promise<Response>((res) => {
          resolve = () =>
            res(
              HttpResponse.json(
                { data: { id: mockCreatedProjectId, name: 'NewProj', description: null, base_url: null, default_auth_type: 'none', default_auth_config: null, my_role: 'owner', my_can_edit: true, member_count: 1, created_at: '', updated_at: '' } },
                { status: 201 },
              ) as unknown as Response,
            )
        }),
      ),
    )

    renderWithProviders(
      <ProjectCreateModal open onOpenChange={vi.fn()} onCreated={vi.fn()} />,
    )

    fireEvent.change(screen.getByLabelText('Project name'), { target: { value: 'NewProj' } })
    await user.click(screen.getByRole('button', { name: /create/i }))

    expect(screen.getByText('Creating…')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /cancel/i })).toBeDisabled()

    resolve()
    await waitFor(() => expect(screen.queryByText('Creating…')).not.toBeInTheDocument())
  })

  it('clears the previous error and draft when the modal is closed and reopened', async () => {
    server.use(
      http.post(`${API}/projects`, () =>
        HttpResponse.json(
          { message: 'Server error', errors: { name: ['Name already taken.'] } },
          { status: 422 },
        ),
      ),
    )

    const onOpenChange = vi.fn()
    const { rerender } = renderWithProviders(
      <ProjectCreateModal open onOpenChange={onOpenChange} onCreated={vi.fn()} />,
    )

    fireEvent.change(screen.getByLabelText('Project name'), { target: { value: 'Dup' } })
    fireEvent.click(screen.getByRole('button', { name: /create/i }))
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument())

    rerender(
      <ProjectCreateModal open={false} onOpenChange={onOpenChange} onCreated={vi.fn()} />,
    )
    rerender(
      <ProjectCreateModal open onOpenChange={onOpenChange} onCreated={vi.fn()} />,
    )

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Project name')).toHaveValue('')
  })
})
