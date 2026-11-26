import { beforeEach, describe, expect, it } from 'vitest'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore } from '@/lib/store'
import { useEndpointSelection } from '@/lib/endpointSelectionStore'
import { mockEndpoints, mockProjects, mockUser } from '@/test/handlers'
import { FolderTreePanel } from './FolderTreePanel'

const PROJECT_ID = mockProjects[0].id

function renderPanel(canEdit = true) {
  return renderWithProviders(<FolderTreePanel projectId={PROJECT_ID} canEdit={canEdit} />)
}

function focusItem(el: HTMLElement) {
  act(() => el.focus())
}

describe('FolderTreePanel Escape clears the endpoint selection', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    useUIStore.setState({
      openTabs: [],
      activeTabId: null,
      requestDrafts: {},
      theme: 'dark',
      shortcutsDialogTrigger: 0,
      sidebarSearchTrigger: 0,
      pendingNewFolderProjectId: null,
      selectedProjectId: null,
    })
    useEndpointSelection.setState({ ids: [], anchorId: null })
  })

  it('Escape on a focused endpoint row clears the selection', async () => {
    const user = userEvent.setup()
    useEndpointSelection.getState().toggle(mockEndpoints[0].id)
    useEndpointSelection.getState().toggle(mockEndpoints[1].id)
    renderPanel()
    await waitFor(() => expect(screen.getByRole('toolbar', { name: 'Selected endpoints' })).toBeInTheDocument())

    focusItem(screen.getByRole('treeitem', { name: /open get \/users/i }))
    await user.keyboard('{Escape}')

    expect(useEndpointSelection.getState().ids).toEqual([])
    expect(useEndpointSelection.getState().anchorId).toBeNull()
    expect(screen.queryByRole('toolbar', { name: 'Selected endpoints' })).not.toBeInTheDocument()
  })

  it('Escape in the filter box leaves the selection alone', async () => {
    const user = userEvent.setup()
    useEndpointSelection.getState().toggle(mockEndpoints[0].id)
    renderPanel()
    await waitFor(() => expect(screen.getByRole('toolbar', { name: 'Selected endpoints' })).toBeInTheDocument())

    const input = screen.getByRole('textbox', { name: /filter endpoints/i })
    await user.type(input, 'xyz')
    await user.keyboard('{Escape}')

    expect(useEndpointSelection.getState().ids).toEqual([mockEndpoints[0].id])
    expect(screen.getByRole('toolbar', { name: 'Selected endpoints' })).toBeInTheDocument()
  })

  it('Escape with nothing picked leaves the selection empty', async () => {
    const user = userEvent.setup()
    renderPanel()
    await waitFor(() => expect(screen.getByText('Users')).toBeInTheDocument())

    focusItem(screen.getByRole('treeitem', { name: /open get \/users/i }))
    await user.keyboard('{Escape}')

    expect(useEndpointSelection.getState().ids).toEqual([])
    expect(useEndpointSelection.getState().anchorId).toBeNull()
    expect(screen.queryByRole('toolbar', { name: 'Selected endpoints' })).not.toBeInTheDocument()
  })

  it('Escape in a rename field keeps the selection', async () => {
    useEndpointSelection.getState().toggle(mockEndpoints[0].id)
    renderPanel()
    await waitFor(() => expect(screen.getByRole('toolbar', { name: 'Selected endpoints' })).toBeInTheDocument())

    // F2 opens the row's rename input (a plain click would clear the selection first).
    const row = screen.getByRole('treeitem', { name: /open get \/users/i })
    focusItem(row)
    fireEvent.keyDown(row, { key: 'F2' })
    const input = await screen.findByRole('textbox', { name: 'Rename endpoint' })

    fireEvent.keyDown(input, { key: 'Escape' })

    expect(useEndpointSelection.getState().ids).toEqual([mockEndpoints[0].id])
    expect(screen.getByRole('toolbar', { name: 'Selected endpoints' })).toBeInTheDocument()
  })
})