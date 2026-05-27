import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { mockUser, mockProjects } from '@/test/handlers'
import { ProjectNavItem } from './ProjectNavItem'
import type { Project } from '@/types/project'

const mockProject = mockProjects[0] // Alpha API — id: '01JRTEST000000PROJ0000001'
const API = 'http://localhost:8000/api'

function renderItem({
  project = mockProject,
  isSelected = false,
  onSelect = vi.fn(),
  onDeleted = vi.fn(),
}: {
  project?: Project
  isSelected?: boolean
  onSelect?: ReturnType<typeof vi.fn>
  onDeleted?: ReturnType<typeof vi.fn>
} = {}) {
  const result = renderWithProviders(
    <ProjectNavItem
      project={project}
      isSelected={isSelected}
      onSelect={onSelect}
      onDeleted={onDeleted}
    />,
  )
  return { ...result, onSelect, onDeleted }
}

describe('ProjectNavItem', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
    )
  })

  // ── Normal display ─────────────────────────────────────────────────────────

  it('renders the project name', () => {
    renderItem()
    expect(screen.getByText(mockProject.name)).toBeInTheDocument()
  })

  it('calls onSelect with the project id when the row is clicked', async () => {
    const user = userEvent.setup()
    const { onSelect } = renderItem()
    await user.click(screen.getByText(mockProject.name))
    expect(onSelect).toHaveBeenCalledWith(mockProject.id)
  })

  it('calls onSelect when Enter is pressed on the focused row', async () => {
    const user = userEvent.setup()
    const { onSelect } = renderItem()
    // Traverse from the name span up to the role="button" div
    const row = screen.getByText(mockProject.name).closest('[role="button"]') as HTMLElement
    row.focus()
    await user.keyboard('{Enter}')
    expect(onSelect).toHaveBeenCalledWith(mockProject.id)
  })

  it('calls onSelect when Space is pressed on the focused row', async () => {
    const user = userEvent.setup()
    const { onSelect } = renderItem()
    const row = screen.getByText(mockProject.name).closest('[role="button"]') as HTMLElement
    row.focus()
    await user.keyboard('{ }')
    expect(onSelect).toHaveBeenCalledWith(mockProject.id)
  })

  // ── Rename — entering edit mode ───────────────────────────────────────────

  it('switches to edit mode when the rename button is clicked', async () => {
    const user = userEvent.setup()
    renderItem()
    await user.click(screen.getByRole('button', { name: `Rename ${mockProject.name}` }))
    expect(screen.getByRole('textbox', { name: 'Project name' })).toBeInTheDocument()
  })

  it('pre-fills the rename input with the current project name', async () => {
    const user = userEvent.setup()
    renderItem()
    await user.click(screen.getByRole('button', { name: `Rename ${mockProject.name}` }))
    expect(screen.getByRole('textbox', { name: 'Project name' })).toHaveValue(mockProject.name)
  })

  // ── Rename — Enter key ────────────────────────────────────────────────────

  it('fires the update mutation and closes edit mode on Enter with a changed name', async () => {
    const user = userEvent.setup()
    let capturedName: string | undefined
    server.use(
      http.patch(`${API}/projects/${mockProject.id}`, async ({ request }) => {
        const body = (await request.json()) as { name?: string }
        capturedName = body.name
        return HttpResponse.json({ data: { ...mockProject, name: body.name ?? mockProject.name } })
      }),
    )
    renderItem()
    await user.click(screen.getByRole('button', { name: `Rename ${mockProject.name}` }))
    const input = screen.getByRole('textbox', { name: 'Project name' })
    await user.clear(input)
    await user.type(input, 'Renamed Project{Enter}')

    await waitFor(() => expect(capturedName).toBe('Renamed Project'))
    await waitFor(() =>
      expect(screen.queryByRole('textbox', { name: 'Project name' })).not.toBeInTheDocument(),
    )
  })

  it('closes edit mode without mutation on Enter when the name is unchanged', async () => {
    const user = userEvent.setup()
    let callCount = 0
    server.use(
      http.patch(`${API}/projects/${mockProject.id}`, () => {
        callCount++
        return HttpResponse.json({ data: mockProject })
      }),
    )
    renderItem()
    await user.click(screen.getByRole('button', { name: `Rename ${mockProject.name}` }))
    // Press Enter without changing the pre-filled name
    await user.keyboard('{Enter}')

    await waitFor(() =>
      expect(screen.queryByRole('textbox', { name: 'Project name' })).not.toBeInTheDocument(),
    )
    expect(callCount).toBe(0)
  })

  it('closes edit mode without mutation on Enter when the name is cleared to empty', async () => {
    const user = userEvent.setup()
    let callCount = 0
    server.use(
      http.patch(`${API}/projects/${mockProject.id}`, () => {
        callCount++
        return HttpResponse.json({ data: mockProject })
      }),
    )
    renderItem()
    await user.click(screen.getByRole('button', { name: `Rename ${mockProject.name}` }))
    const input = screen.getByRole('textbox', { name: 'Project name' })
    await user.clear(input)
    await user.keyboard('{Enter}')

    await waitFor(() =>
      expect(screen.queryByRole('textbox', { name: 'Project name' })).not.toBeInTheDocument(),
    )
    expect(callCount).toBe(0)
  })

  // ── Rename — Escape key ───────────────────────────────────────────────────

  it('aborts rename without mutation when Escape is pressed', async () => {
    const user = userEvent.setup()
    let callCount = 0
    server.use(
      http.patch(`${API}/projects/${mockProject.id}`, () => {
        callCount++
        return HttpResponse.json({ data: mockProject })
      }),
    )
    renderItem()
    await user.click(screen.getByRole('button', { name: `Rename ${mockProject.name}` }))
    const input = screen.getByRole('textbox', { name: 'Project name' })
    await user.clear(input)
    await user.type(input, 'About To Cancel')
    await user.keyboard('{Escape}')

    expect(input).not.toBeInTheDocument()
    expect(callCount).toBe(0)
  })

  // ── Rename — blur ─────────────────────────────────────────────────────────

  it('commits rename on blur when the name has changed', async () => {
    const user = userEvent.setup()
    let capturedName: string | undefined
    server.use(
      http.patch(`${API}/projects/${mockProject.id}`, async ({ request }) => {
        const body = (await request.json()) as { name?: string }
        capturedName = body.name
        return HttpResponse.json({ data: { ...mockProject, name: body.name ?? mockProject.name } })
      }),
    )
    renderItem()
    await user.click(screen.getByRole('button', { name: `Rename ${mockProject.name}` }))
    const input = screen.getByRole('textbox', { name: 'Project name' })
    await user.clear(input)
    await user.type(input, 'Blurred Rename')
    await user.tab() // triggers blur → handleRenameCommit

    await waitFor(() => expect(capturedName).toBe('Blurred Rename'))
  })

  it('closes edit mode without mutation on blur when the name is unchanged', async () => {
    const user = userEvent.setup()
    let callCount = 0
    server.use(
      http.patch(`${API}/projects/${mockProject.id}`, () => {
        callCount++
        return HttpResponse.json({ data: mockProject })
      }),
    )
    renderItem()
    await user.click(screen.getByRole('button', { name: `Rename ${mockProject.name}` }))
    await user.tab() // blur without changing value

    await waitFor(() =>
      expect(screen.queryByRole('textbox', { name: 'Project name' })).not.toBeInTheDocument(),
    )
    expect(callCount).toBe(0)
  })

  // ── Rename — error recovery ───────────────────────────────────────────────

  it('closes edit mode even when the rename API call fails (onSettled fires regardless)', async () => {
    const user = userEvent.setup()
    server.use(
      http.patch(`${API}/projects/${mockProject.id}`, () =>
        HttpResponse.json({ message: 'Server Error' }, { status: 500 }),
      ),
    )
    renderItem()
    await user.click(screen.getByRole('button', { name: `Rename ${mockProject.name}` }))
    const input = screen.getByRole('textbox', { name: 'Project name' })
    await user.clear(input)
    await user.type(input, 'Will Fail{Enter}')

    await waitFor(() =>
      expect(screen.queryByRole('textbox', { name: 'Project name' })).not.toBeInTheDocument(),
    )
  })

  // ── Delete — entering confirmation ────────────────────────────────────────

  it('shows the confirmation prompt when the delete button is clicked', async () => {
    const user = userEvent.setup()
    renderItem()
    await user.click(screen.getByRole('button', { name: `Delete ${mockProject.name}` }))
    expect(screen.getByRole('button', { name: 'Confirm delete' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancel delete' })).toBeInTheDocument()
  })

  it('displays the project name in the delete confirmation text', async () => {
    const user = userEvent.setup()
    renderItem()
    await user.click(screen.getByRole('button', { name: `Delete ${mockProject.name}` }))
    expect(screen.getByText(`Delete "${mockProject.name}"?`)).toBeInTheDocument()
  })

  // ── Delete — cancellation ─────────────────────────────────────────────────

  it('reverts to normal display when "No" is clicked', async () => {
    const user = userEvent.setup()
    renderItem()
    await user.click(screen.getByRole('button', { name: `Delete ${mockProject.name}` }))
    await user.click(screen.getByRole('button', { name: 'Cancel delete' }))

    expect(screen.getByText(mockProject.name)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Confirm delete' })).not.toBeInTheDocument()
  })

  // ── Delete — success ─────────────────────────────────────────────────────

  it('calls onDeleted with the project id after a successful delete', async () => {
    const user = userEvent.setup()
    const { onDeleted } = renderItem()
    await user.click(screen.getByRole('button', { name: `Delete ${mockProject.name}` }))
    await user.click(screen.getByRole('button', { name: 'Confirm delete' }))

    await waitFor(() => expect(onDeleted).toHaveBeenCalledWith(mockProject.id))
  })

  // ── Delete — error recovery ───────────────────────────────────────────────

  it('reverts the confirmation prompt when the delete API call fails', async () => {
    const user = userEvent.setup()
    server.use(
      http.delete(`${API}/projects/${mockProject.id}`, () =>
        HttpResponse.json({ message: 'Server Error' }, { status: 500 }),
      ),
    )
    renderItem()
    await user.click(screen.getByRole('button', { name: `Delete ${mockProject.name}` }))
    await user.click(screen.getByRole('button', { name: 'Confirm delete' }))

    // The confirmation UI should disappear — the row reverts so the user can retry
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Confirm delete' })).not.toBeInTheDocument(),
    )
    expect(screen.getByText(mockProject.name)).toBeInTheDocument()
  })
})
