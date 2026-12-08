import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { mockFolders, mockEndpoints, mockUser } from '@/test/handlers'
import { FolderRow } from './FolderRow'
import type { Folder } from '@/types/folder'
import type { Endpoint } from '@/types/endpoint'

const PROJECT_ID = mockFolders[0].project_id
const root = mockFolders[0]
const makeFolder = (id: string, parentId: string, name: string, order: number): Folder => ({
  id,
  project_id: PROJECT_ID,
  parent_id: parentId,
  name,
  order,
  created_at: '2026-01-03T00:00:00.000000Z',
  updated_at: '2026-01-03T00:00:00.000000Z',
})
// root → [first (→ nested), second]; "second" is listed after "first" and its subtree.
const first = makeFolder('01JRTEST000000FOLD0000011', root.id, 'First', 0)
const nested = makeFolder('01JRTEST000000FOLD0000012', first.id, 'Nested', 0)
const second = makeFolder('01JRTEST000000FOLD0000013', root.id, 'Second', 1)
const allFolders = [root, first, nested, second]

const endpointNamed = (id: string, name: string): Endpoint => ({ ...mockEndpoints[0], id, name })
const inRoot = endpointNamed('ep-root', 'In root')
const inFirst = endpointNamed('ep-first', 'In first')
const inNested = endpointNamed('ep-nested', 'In nested')
const inSecond = endpointNamed('ep-second', 'In second')
const byFolder: Record<string, Endpoint[]> = {
  [root.id]: [inRoot],
  [first.id]: [inFirst],
  [nested.id]: [inNested],
  [second.id]: [inSecond],
}

function renderRow(endpointsByFolder: Record<string, Endpoint[]> = byFolder, canEdit = true) {
  return renderWithProviders(
    <FolderRow
      folder={root}
      depth={0}
      childrenOf={(parentId) => allFolders.filter((f) => f.parent_id === parentId).sort((a, b) => a.order - b.order)}
      endpointsInFolder={(folderId) => endpointsByFolder[folderId] ?? []}
      allFolders={allFolders}
      invalidDropIds={new Set()}
      dragOverFolderId={null}
      dragOverPosition={null}
      activeTabId={null}
      projectId={PROJECT_ID}
      canEdit={canEdit}
      onOpenEndpoint={vi.fn()}
      onEditEndpoint={vi.fn()}
      onEndpointDeleted={vi.fn()}
      onAddEndpoint={vi.fn()}
      activeTreeitemId={root.id}
      onFocusTreeitem={vi.fn()}
    />,
  )
}

function expectWorkflowTabSeededFromFolder() {
  const { openTabs, activeTabId, activeScenarioTabViewMode, pendingScenarioSeed } = useUIStore.getState()
  const tab = openTabs.find((t) => t.id === activeTabId)!
  expect(tab.type).toBe('scenario')
  expect(tab.projectId).toBe(PROJECT_ID)
  expect(activeTabId).toBe(tab.id)
  expect(activeScenarioTabViewMode[tab.id]).toBe('edit')
  expect(pendingScenarioSeed[tab.id]).toEqual({
    // The order the sidebar draws: each folder's subfolders first (depth-first), then its own endpoints.
    initialEndpoints: [inNested, inFirst, inSecond, inRoot],
    initialName: root.name,
  })
}

describe('FolderRow — New workflow from folder', () => {
  beforeEach(() => {
    resetUIStore()
  })

  it('right-click → "New workflow from folder" opens a new Workflow tab seeded with every endpoint under the folder', async () => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    renderRow()
    fireEvent.contextMenu(screen.getByRole('treeitem', { name: /^users$/i }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'New workflow from folder' }))
    expectWorkflowTabSeededFromFolder()
  })

  it('the "More actions" menu offers the same item', async () => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    renderRow()
    await userEvent.click(screen.getByLabelText(`More actions for ${root.name}`))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'New workflow from folder' }))
    expectWorkflowTabSeededFromFolder()
  })

  it('a member who cannot edit still gets the item, and none of the edit items', async () => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    renderRow(byFolder, false)
    fireEvent.contextMenu(screen.getByRole('treeitem', { name: /^users$/i }))
    expect(await screen.findByRole('menuitem', { name: 'New workflow from folder' })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: /rename|new subfolder|move to|delete/i })).not.toBeInTheDocument()
  })

  it('a member who cannot edit sees no menu on a folder with no endpoints', () => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    renderRow({}, false)
    expect(screen.queryByLabelText(`More actions for ${root.name}`)).not.toBeInTheDocument()
  })

  it('is hidden when neither the folder nor any subfolder holds an endpoint', async () => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    renderRow({})
    fireEvent.contextMenu(screen.getByRole('treeitem', { name: /^users$/i }))
    expect(await screen.findByRole('menuitem', { name: /new subfolder/i })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'New workflow from folder' })).not.toBeInTheDocument()
  })

  it('"Check folder" is offered to a member who cannot edit, and reopening focuses the same tab', async () => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    renderRow(byFolder, false)
    fireEvent.contextMenu(screen.getByRole('treeitem', { name: /^users$/i }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Check folder' }))
    await userEvent.click(screen.getByLabelText(`More actions for ${root.name}`))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Check folder' }))

    const { openTabs, activeTabId } = useUIStore.getState()
    expect(openTabs).toEqual([{ type: 'folder-check', id: `folder-check:${root.id}`, endpointId: '', folderId: root.id, label: root.name, projectId: PROJECT_ID }])
    expect(activeTabId).toBe(`folder-check:${root.id}`)
  })

  it('"Check folder" is hidden when nothing under the folder is a GET', async () => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    renderRow({ [nested.id]: [{ ...inNested, method: 'POST' }] })
    fireEvent.contextMenu(screen.getByRole('treeitem', { name: /^users$/i }))
    expect(await screen.findByRole('menuitem', { name: 'New workflow from folder' })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Check folder' })).not.toBeInTheDocument()
  })

  it('is offered when only a nested subfolder holds endpoints', async () => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    renderRow({ [nested.id]: [inNested] })
    fireEvent.contextMenu(screen.getByRole('treeitem', { name: /^users$/i }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'New workflow from folder' }))
    const { openTabs, activeTabId, pendingScenarioSeed } = useUIStore.getState()
    const tab = openTabs.find((t) => t.id === activeTabId)!
    expect(pendingScenarioSeed[tab.id].initialEndpoints).toEqual([inNested])
  })
})
