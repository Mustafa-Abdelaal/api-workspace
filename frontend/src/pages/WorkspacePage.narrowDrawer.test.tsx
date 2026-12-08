import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useEndpointSelection } from '@/lib/endpointSelectionStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { mockEndpoints, mockUser, mockProjects } from '@/test/handlers'
import { WorkspacePage } from './WorkspacePage'

// UX-palette-narrow-window-drawer — on a narrow window the sidebar is a closed drawer, so
// New folder / New project must slide it open before the name input can be seen.
describe('WorkspacePage — narrow-window sidebar drawer', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
    )
  })

  it('opens the sidebar drawer for New project on a narrow window', async () => {
    const original = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 500 })
    try {
      renderWithProviders(<WorkspacePage />)

      act(() => useUIStore.getState().setIsCreatingProject(true))

      await screen.findByRole('complementary', { name: 'Sidebar' })
      const input = screen.getByRole('textbox', { name: 'New project name' })
      expect(input).toBeInTheDocument()
      expect(input).toHaveFocus()
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: original })
      act(() => { fireEvent(window, new Event('resize')) })
    }
  })

  it('opens the sidebar drawer for New folder on a narrow window', async () => {
    const original = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 500 })
    try {
      useUIStore.setState({ selectedProjectId: mockProjects[0].id })
      renderWithProviders(<WorkspacePage />)

      // The slim edge tab only renders once the shell has collapsed to the drawer.
      await screen.findByRole('button', { name: 'Open sidebar' })

      act(() => useUIStore.getState().requestNewFolder(mockProjects[0].id))

      await screen.findByRole('complementary', { name: 'Sidebar' })
      expect(await screen.findByRole('textbox', { name: 'New folder name' })).toBeInTheDocument()
      expect(useUIStore.getState().pendingNewFolderProjectId).toBeNull()
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: original })
      act(() => { fireEvent(window, new Event('resize')) })
    }
  })

  it('opens the drawer again for New project after it was dismissed', async () => {
    const original = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 500 })
    try {
      const { container } = renderWithProviders(<WorkspacePage />)

      act(() => useUIStore.getState().setIsCreatingProject(true))
      await screen.findByRole('complementary', { name: 'Sidebar' })

      // The backdrop is the aria-hidden overlay behind the drawer.
      const backdrop = container.querySelector('[aria-hidden="true"][class*="bg-black/25"]')
      expect(backdrop).not.toBeNull()
      fireEvent.click(backdrop!)
      await waitFor(() =>
        expect(screen.queryByRole('complementary', { name: 'Sidebar' })).not.toBeInTheDocument(),
      )

      act(() => useUIStore.getState().setIsCreatingProject(true))

      await screen.findByRole('complementary', { name: 'Sidebar' })
      expect(screen.getByRole('textbox', { name: 'New project name' })).toHaveFocus()
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: original })
      act(() => { fireEvent(window, new Event('resize')) })
    }
  })

  it('Escape clears the endpoint selection first and a second Escape closes the drawer', async () => {
    const user = userEvent.setup()
    const original = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 500 })
    try {
      useUIStore.setState({ selectedProjectId: mockProjects[0].id })
      useEndpointSelection.setState({ ids: [], anchorId: null })
      renderWithProviders(<WorkspacePage />)

      await user.click(await screen.findByRole('button', { name: 'Open sidebar' }))
      await screen.findByRole('complementary', { name: 'Sidebar' })
      await screen.findByRole('treeitem', { name: /open get \/users/i })

      act(() => {
        useEndpointSelection.getState().toggle(mockEndpoints[0].id)
        useEndpointSelection.getState().toggle(mockEndpoints[1].id)
      })
      await waitFor(() =>
        expect(screen.getByRole('toolbar', { name: 'Selected endpoints' })).toBeInTheDocument(),
      )

      const row = screen.getByRole('treeitem', { name: /open get \/users/i })
      act(() => row.focus())
      await user.keyboard('{Escape}')

      expect(useEndpointSelection.getState().ids).toEqual([])
      expect(screen.getByRole('complementary', { name: 'Sidebar' })).toBeInTheDocument()

      await user.keyboard('{Escape}')

      await waitFor(() =>
        expect(screen.queryByRole('complementary', { name: 'Sidebar' })).not.toBeInTheDocument(),
      )
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: original })
      act(() => { fireEvent(window, new Event('resize')) })
    }
  })

  it('Escape closes the drawer when nothing handled it', async () => {
    const user = userEvent.setup()
    const original = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 500 })
    try {
      useUIStore.setState({ selectedProjectId: mockProjects[0].id })
      useEndpointSelection.setState({ ids: [], anchorId: null })
      renderWithProviders(<WorkspacePage />)

      await user.click(await screen.findByRole('button', { name: 'Open sidebar' }))
      await screen.findByRole('complementary', { name: 'Sidebar' })

      // Nothing in the drawer consumes the Escape: focus the body, not a tree row or name input.
      act(() => (document.activeElement as HTMLElement | null)?.blur())
      await user.keyboard('{Escape}')

      await waitFor(() =>
        expect(screen.queryByRole('complementary', { name: 'Sidebar' })).not.toBeInTheDocument(),
      )
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: original })
      act(() => { fireEvent(window, new Event('resize')) })
    }
  })

  it('keeps the inline sidebar on a wide window', async () => {
    renderWithProviders(<WorkspacePage />)

    act(() => useUIStore.getState().setIsCreatingProject(true))

    expect(await screen.findByRole('textbox', { name: 'New project name' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Open sidebar' })).not.toBeInTheDocument()
    expect(screen.queryByRole('complementary', { name: 'Sidebar' })).not.toBeInTheDocument()
  })
})
