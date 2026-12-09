import { StrictMode } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore } from '@/lib/store'
import { mockEndpoints, mockProjects, mockUser } from '@/test/handlers'
import { FolderTreePanel } from './FolderTreePanel'
import { SidebarReadinessChip } from './SidebarReadinessChip'

const PROJECT_ID = mockProjects[0].id
const [listedEndpoint] = mockEndpoints

const LABEL = '1 no description'

/** What the Integrations tab's count click stores before the panel mounts. */
function applyFilter(ids: string[] = [listedEndpoint.id], label = LABEL) {
  useUIStore.setState({
    sidebarReadinessFilters: { [PROJECT_ID]: { label, ids, capped: false } },
  })
}

function renderPanel() {
  return renderWithProviders(<FolderTreePanel projectId={PROJECT_ID} canEdit />)
}

describe('FolderTreePanel readiness filter', () => {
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
      sidebarFilterQueries: {},
      sidebarReadinessFilters: {},
    })
  })

  it('only the listed endpoints show', async () => {
    applyFilter()
    renderPanel()

    expect(await screen.findByRole('treeitem', { name: /open get \/users/i })).toBeInTheDocument()
    expect(screen.queryByRole('treeitem', { name: /open post \/users/i })).not.toBeInTheDocument()
    expect(screen.getByText(LABEL)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Clear gap filter' })).toBeInTheDocument()
  })

  it("the chip's X restores the tree and clears the store", async () => {
    const user = userEvent.setup()
    applyFilter()
    renderPanel()
    await screen.findByRole('treeitem', { name: /open get \/users/i })

    await user.click(screen.getByRole('button', { name: 'Clear gap filter' }))

    expect(await screen.findByRole('treeitem', { name: /open post \/users/i })).toBeInTheDocument()
    expect(screen.queryByText(LABEL)).not.toBeInTheDocument()
    expect(useUIStore.getState().sidebarReadinessFilters[PROJECT_ID]).toBeUndefined()
  })

  it('combines with the typed filter', async () => {
    const user = userEvent.setup()
    applyFilter()
    renderPanel()
    await screen.findByRole('treeitem', { name: /open get \/users/i })

    await user.type(screen.getByRole('textbox', { name: 'Filter endpoints' }), 'post')

    expect(screen.queryByRole('treeitem', { name: /open get \/users/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('treeitem', { name: /open post \/users/i })).not.toBeInTheDocument()
    expect(screen.getByText(/No endpoints match/)).toBeInTheDocument()
  })

  it('ids that match nothing say so', async () => {
    const user = userEvent.setup()
    applyFilter(['nope'], 'Nothing here')
    renderPanel()

    const message = await screen.findByText(/No endpoints match/)
    expect(message).toHaveTextContent('Nothing here')
    expect(screen.queryByRole('treeitem', { name: /open get \/users/i })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Clear filter' }))

    expect(await screen.findByRole('treeitem', { name: /open get \/users/i })).toBeInTheDocument()
    expect(screen.getByRole('treeitem', { name: /open post \/users/i })).toBeInTheDocument()
    expect(useUIStore.getState().sidebarReadinessFilters[PROJECT_ID]).toBeUndefined()
  })

  it('unmounting the panel drops the filter', async () => {
    applyFilter()
    const { unmount } = renderPanel()
    await screen.findByRole('treeitem', { name: /open get \/users/i })

    unmount()

    await waitFor(() => expect(useUIStore.getState().sidebarReadinessFilters[PROJECT_ID]).toBeUndefined())
  })

  // The filter is set from another screen, so the panel can mount with it already in the store.
  // StrictMode's development remount runs the chip's cleanup straight away; the deferred clear
  // must not delete a filter set before this mount.
  it('keeps a filter set before the panel opened under React StrictMode', async () => {
    applyFilter()
    renderWithProviders(
      <StrictMode>
        <SidebarReadinessChip projectId={PROJECT_ID} />
      </StrictMode>,
    )

    expect(await screen.findByText(LABEL)).toBeInTheDocument()
    expect(useUIStore.getState().sidebarReadinessFilters[PROJECT_ID]).toEqual({
      label: LABEL,
      ids: [listedEndpoint.id],
      capped: false,
    })
  })
})
