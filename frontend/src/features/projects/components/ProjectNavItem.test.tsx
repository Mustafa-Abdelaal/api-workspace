import { useState } from 'react'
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
  onSelect = vi.fn() as (id: string) => void,
  onDeleted = vi.fn() as (id: string) => void,
}: {
  project?: Project
  isSelected?: boolean
  onSelect?: (id: string) => void
  onDeleted?: (id: string) => void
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

  it('shows a verified badge when the project is verified', () => {
    renderItem({ project: { ...mockProject, is_verified: true } })
    expect(screen.getByTitle('Verified project — this is the canonical version')).toBeInTheDocument()
  })

  it('does not show a verified badge when the project is not verified', () => {
    renderItem({ project: { ...mockProject, is_verified: false } })
    expect(screen.queryByTitle('Verified project — this is the canonical version')).not.toBeInTheDocument()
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
    screen.getByRole('button', { name: `Select project ${mockProject.name}` }).focus()
    await user.keyboard('{Enter}')
    expect(onSelect).toHaveBeenCalledWith(mockProject.id)
  })

  it('calls onSelect when Space is pressed on the focused row', async () => {
    const user = userEvent.setup()
    const { onSelect } = renderItem()
    screen.getByRole('button', { name: `Select project ${mockProject.name}` }).focus()
    await user.keyboard('{ }')
    expect(onSelect).toHaveBeenCalledWith(mockProject.id)
  })

  it('does not nest the expand/settings/delete buttons inside the select button (WCAG 4.1.2 — no interactive-in-interactive)', () => {
    renderItem()
    const row = screen.getByTestId('project-row')
    expect(row).not.toHaveAttribute('role', 'button')
    const selectButton = screen.getByRole('button', { name: `Select project ${mockProject.name}` })
    expect(selectButton.contains(screen.getByRole('button', { name: 'Expand endpoints' }))).toBe(false)
    expect(selectButton.contains(screen.getByRole('button', { name: `Open settings for ${mockProject.name}` }))).toBe(false)
    expect(selectButton.contains(screen.getByRole('button', { name: `Delete ${mockProject.name}` }))).toBe(false)
  })

  // ── Settings button ──────────────────────────────────────────────────────

  it('shows a settings button in the hover area', () => {
    renderItem()
    expect(screen.getByRole('button', { name: `Open settings for ${mockProject.name}` })).toBeInTheDocument()
  })

  // ── Rename — entering edit mode via double-click ──────────────────────────

  it('switches to edit mode when the project name is double-clicked', async () => {
    const user = userEvent.setup()
    renderItem()
    await user.dblClick(screen.getByText(mockProject.name))
    expect(screen.getByRole('textbox', { name: 'Project name' })).toBeInTheDocument()
  })

  it('does not enter edit mode on double-click for a non-owner, even one who can edit (renaming is the owner\'s)', async () => {
    const user = userEvent.setup()
    renderItem({ project: { ...mockProject, my_role: 'backend', my_can_edit: true } })
    await user.dblClick(screen.getByText(mockProject.name))
    expect(screen.queryByRole('textbox', { name: 'Project name' })).not.toBeInTheDocument()
  })

  it('pre-fills the rename input with the current project name', async () => {
    const user = userEvent.setup()
    renderItem()
    await user.dblClick(screen.getByText(mockProject.name))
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
    await user.dblClick(screen.getByText(mockProject.name))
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
    await user.dblClick(screen.getByText(mockProject.name))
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
    await user.dblClick(screen.getByText(mockProject.name))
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
    await user.dblClick(screen.getByText(mockProject.name))
    const input = screen.getByRole('textbox', { name: 'Project name' })
    await user.clear(input)
    await user.type(input, 'About To Cancel')
    await user.keyboard('{Escape}')

    expect(input).not.toBeInTheDocument()
    expect(callCount).toBe(0)
    expect(screen.getByRole('button', { name: `Select project ${mockProject.name}` })).toHaveFocus()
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
    await user.dblClick(screen.getByText(mockProject.name))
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
    await user.dblClick(screen.getByText(mockProject.name))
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
    await user.dblClick(screen.getByText(mockProject.name))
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

  it('Escape cancels the delete confirmation, and the buttons say Delete and Cancel', async () => {
    const user = userEvent.setup()
    renderItem()
    await user.click(screen.getByRole('button', { name: `Delete ${mockProject.name}` }))

    expect(screen.getByRole('button', { name: 'Confirm delete' })).toHaveTextContent('Delete')
    expect(screen.getByRole('button', { name: 'Cancel delete' })).toHaveTextContent('Cancel')

    await user.keyboard('{Escape}')

    expect(screen.queryByRole('button', { name: 'Confirm delete' })).not.toBeInTheDocument()
    expect(screen.getByText(mockProject.name)).toBeInTheDocument()
  })

  it('keeps keyboard focus on the row through the delete confirmation and its cancellation', async () => {
    // Regression (Phase 7 A2): the confirmation replaces the row, so the Delete button that
    // opened it unmounted and focus fell to <body> — both on opening and on cancelling.
    const user = userEvent.setup()
    renderItem()
    screen.getByRole('button', { name: `Delete ${mockProject.name}` }).focus()
    await user.keyboard('{Enter}')

    expect(screen.getByRole('button', { name: 'Cancel delete' })).toHaveFocus()

    await user.keyboard('{Enter}')

    expect(screen.queryByRole('button', { name: 'Confirm delete' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: `Select project ${mockProject.name}` })).toHaveFocus()
  })

  // ── Delete — success ─────────────────────────────────────────────────────

  it('calls onDeleted with the project id after a successful delete', async () => {
    const user = userEvent.setup()
    const { onDeleted } = renderItem()
    await user.click(screen.getByRole('button', { name: `Delete ${mockProject.name}` }))
    await user.click(screen.getByRole('button', { name: 'Confirm delete' }))

    await waitFor(() => expect(onDeleted).toHaveBeenCalledWith(mockProject.id))
  })

  it('does not move focus onto a row whose project was just deleted', async () => {
    // The row re-renders until the project list refetch drops it; returning focus there would
    // let Enter select the deleted project.
    const user = userEvent.setup()
    const { onDeleted } = renderItem()
    await user.click(screen.getByRole('button', { name: `Delete ${mockProject.name}` }))
    await user.click(screen.getByRole('button', { name: 'Confirm delete' }))

    await waitFor(() => expect(onDeleted).toHaveBeenCalledWith(mockProject.id))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Confirm delete' })).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: `Select project ${mockProject.name}` })).not.toHaveFocus()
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

  // ── Accordion expand / collapse ───────────────────────────────────────────
  //
  // Each ProjectNavItem manages its own isExpanded state independently of which
  // project is "selected". Expansion and selection are orthogonal — multiple
  // projects may be expanded simultaneously (VS Code / Postman behaviour).

  it('renders the endpoint list immediately when isSelected is true on mount', () => {
    renderItem({ isSelected: true })
    // EndpointPanel renders the "Endpoints" section header synchronously
    expect(screen.getByText('Endpoints')).toBeInTheDocument()
  })

  it('does not render the endpoint list when isSelected is false on mount', () => {
    renderItem({ isSelected: false })
    expect(screen.queryByText('Endpoints')).not.toBeInTheDocument()
  })

  it('expands the endpoint list when isSelected transitions from false to true', () => {
    const { rerender } = renderItem({ isSelected: false })
    expect(screen.queryByText('Endpoints')).not.toBeInTheDocument()

    rerender(
      <ProjectNavItem
        project={mockProject}
        isSelected={true}
        onSelect={vi.fn()}
        onDeleted={vi.fn()}
      />,
    )

    expect(screen.getByText('Endpoints')).toBeInTheDocument()
  })

  it('collapses the endpoint list when the chevron button is clicked', async () => {
    const user = userEvent.setup()
    renderItem({ isSelected: true })
    expect(screen.getByText('Endpoints')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Collapse endpoints' }))

    expect(screen.queryByText('Endpoints')).not.toBeInTheDocument()
  })

  it('keeps the project row highlighted (selected) after the chevron collapses the list', async () => {
    const user = userEvent.setup()
    renderItem({ isSelected: true })
    const row = screen.getByTestId('project-row')

    await user.click(screen.getByRole('button', { name: 'Collapse endpoints' }))

    // Visual selection indicator must survive the collapse
    expect(row).toHaveClass('bg-accent')
    expect(screen.queryByText('Endpoints')).not.toBeInTheDocument()
  })

  it('re-expands the endpoint list when the chevron is clicked a second time', async () => {
    const user = userEvent.setup()
    renderItem({ isSelected: true })

    await user.click(screen.getByRole('button', { name: 'Collapse endpoints' }))
    expect(screen.queryByText('Endpoints')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Expand endpoints' }))
    expect(screen.getByText('Endpoints')).toBeInTheDocument()
  })

  it('auto-expands when re-selected after being collapsed via the chevron', async () => {
    const user = userEvent.setup()
    const { rerender } = renderItem({ isSelected: true })

    // Step 1: collapse with the chevron (sets isExpanded=false)
    await user.click(screen.getByRole('button', { name: 'Collapse endpoints' }))
    expect(screen.queryByText('Endpoints')).not.toBeInTheDocument()

    // Step 2: deselect (another project was selected)
    rerender(
      <ProjectNavItem
        project={mockProject}
        isSelected={false}
        onSelect={vi.fn()}
        onDeleted={vi.fn()}
      />,
    )

    // Step 3: re-select — isSelected transitions false→true, triggering the
    // useEffect that calls setIsExpanded(true)
    rerender(
      <ProjectNavItem
        project={mockProject}
        isSelected={true}
        onSelect={vi.fn()}
        onDeleted={vi.fn()}
      />,
    )

    expect(screen.getByText('Endpoints')).toBeInTheDocument()
  })

  // ── Multi-expand regression guard ─────────────────────────────────────────
  //
  // Selecting a second project must NOT collapse the first.
  // This test was introduced after a bug where the endpoint list was gated on
  // `isSelected && isExpanded` — causing project 1 to collapse as soon as
  // project 2 was selected. Keep this test to prevent the regression.

  it('keeps project 1 expanded when project 2 is selected — multi-expand regression guard', async () => {
    const user = userEvent.setup()

    function TwoProjects() {
      const [selectedId, setSelectedId] = useState<string | null>(null)
      return (
        <>
          <ProjectNavItem
            project={mockProjects[0]}
            isSelected={selectedId === mockProjects[0].id}
            onSelect={setSelectedId}
            onDeleted={vi.fn()}
          />
          <ProjectNavItem
            project={mockProjects[1]}
            isSelected={selectedId === mockProjects[1].id}
            onSelect={setSelectedId}
            onDeleted={vi.fn()}
          />
        </>
      )
    }
    renderWithProviders(<TwoProjects />)

    // Expand project 1
    await user.click(screen.getByText(mockProjects[0].name))
    await waitFor(() => expect(screen.getAllByText('Endpoints')).toHaveLength(1))

    // Select project 2 — project 1 must remain expanded
    await user.click(screen.getByText(mockProjects[1].name))

    // Both panels are now expanded: project 1 (still expanded) + project 2 (auto-expanded)
    await waitFor(() => expect(screen.getAllByText('Endpoints')).toHaveLength(2))
  })
})
