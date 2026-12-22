import { beforeEach, describe, expect, it } from 'vitest'
import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { useSidebarFoldersStore } from '@/lib/sidebarFolders'
import { mockFolders, mockEndpoints, mockProjects, mockUser } from '@/test/handlers'
import { FolderTreePanel } from './FolderTreePanel'

const API = 'http://localhost:8000/api'
const PROJECT_ID = mockProjects[0].id
const usersFolder = mockFolders[0]
const adminFolder = mockFolders[1]
const STORAGE_KEY = `postboy:open-folders:${mockUser.id}`

const endpointInAdmin = {
  ...mockEndpoints[0],
  id: '01JRTEST000000ENDP00000DEEP',
  folder_id: adminFolder.id,
  path: '/admin/users',
  name: null,
}

function renderPanel() {
  return renderWithProviders(<FolderTreePanel projectId={PROJECT_ID} canEdit={true} />)
}

function storedOpen() {
  const raw = localStorage.getItem(STORAGE_KEY)
  return raw ? JSON.parse(raw)[PROJECT_ID] : undefined
}

describe('FolderTreePanel open folders', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    useSidebarFoldersStore.setState({ openByKey: {} })
    localStorage.clear()
    server.use(
      http.get(`${API}/projects/${PROJECT_ID}/folders`, () => HttpResponse.json({ data: mockFolders })),
      http.get(`${API}/projects/${PROJECT_ID}/endpoints`, () => HttpResponse.json({ data: [endpointInAdmin] })),
    )
  })

  it('a folder opened stays open after unmount and remount', async () => {
    const user = userEvent.setup()
    const { unmount } = renderPanel()
    await waitFor(() => expect(screen.getByText(usersFolder.name)).toBeInTheDocument())
    await user.click(screen.getByRole('treeitem', { name: /^users$/i }))
    expect(screen.getByRole('treeitem', { name: /^users$/i })).toHaveAttribute('aria-expanded', 'true')
    expect(storedOpen()).toEqual([usersFolder.id])

    unmount()
    useSidebarFoldersStore.setState({ openByKey: {} })
    renderPanel()
    await waitFor(() =>
      expect(screen.getByRole('treeitem', { name: /^users$/i })).toHaveAttribute('aria-expanded', 'true'),
    )
    expect(screen.getByText(adminFolder.name)).toBeInTheDocument()
  })

  it('Collapse all closes every folder, empties storage, stays closed after remount, one treeitem tab stop', async () => {
    const user = userEvent.setup()
    const { unmount } = renderPanel()
    await waitFor(() => expect(screen.getByText(usersFolder.name)).toBeInTheDocument())
    await user.click(screen.getByRole('treeitem', { name: /^users$/i }))
    expect(screen.getByRole('treeitem', { name: /^users$/i })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText(adminFolder.name)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /collapse all folders/i }))
    expect(screen.getByRole('treeitem', { name: /^users$/i })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText(adminFolder.name)).not.toBeInTheDocument()
    expect(storedOpen()).toEqual([])

    unmount()
    useSidebarFoldersStore.setState({ openByKey: {} })
    renderPanel()
    await waitFor(() =>
      expect(screen.getByRole('treeitem', { name: /^users$/i })).toHaveAttribute('aria-expanded', 'false'),
    )
    expect(storedOpen()).toEqual([])
    const tabStops = screen
      .getAllByRole('treeitem')
      .filter((el) => el.getAttribute('tabindex') === '0')
    expect(tabStops).toHaveLength(1)
  })

  it('typing a filter and clearing it leaves the stored list as it was, button disabled while filtering', async () => {
    const user = userEvent.setup()
    renderPanel()
    await waitFor(() => expect(screen.getByText(usersFolder.name)).toBeInTheDocument())
    await user.click(screen.getByRole('treeitem', { name: /^users$/i }))
    expect(screen.getByRole('treeitem', { name: /^users$/i })).toHaveAttribute('aria-expanded', 'true')
    expect(storedOpen()).toEqual([usersFolder.id])

    await user.type(screen.getByRole('textbox', { name: /filter endpoints/i }), 'users')
    expect(screen.getByRole('button', { name: /collapse all folders/i })).toBeDisabled()
    expect(storedOpen()).toEqual([usersFolder.id])

    await user.keyboard('{Escape}')
    expect(screen.getByRole('textbox', { name: /filter endpoints/i })).toHaveValue('')
    expect(storedOpen()).toEqual([usersFolder.id])
  })

  it('an active endpoint tab two levels deep opens both ancestors', async () => {
    useUIStore.setState({ activeTabId: endpointInAdmin.id })
    renderPanel()
    await waitFor(() => expect(screen.getByText('/admin/users')).toBeInTheDocument())
    expect(screen.getByRole('treeitem', { name: /^users$/i })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('treeitem', { name: /^admin$/i })).toHaveAttribute('aria-expanded', 'true')
  })

  async function renderWithActiveEndpoint() {
    useUIStore.setState({ activeTabId: endpointInAdmin.id })
    const view = renderPanel()
    await waitFor(() => expect(screen.getByText('/admin/users')).toBeInTheDocument())
    return view
  }

  it('Collapse all survives typing a filter and clearing it with an endpoint tab active', async () => {
    const user = userEvent.setup()
    await renderWithActiveEndpoint()
    await user.click(screen.getByRole('button', { name: /collapse all folders/i }))
    expect(storedOpen()).toEqual([])

    await user.type(screen.getByRole('textbox', { name: /filter endpoints/i }), 'a')
    await user.keyboard('{Escape}')
    expect(storedOpen()).toEqual([])
    expect(screen.getByRole('treeitem', { name: /^users$/i })).toHaveAttribute('aria-expanded', 'false')
  })

  it('Collapse all survives a refetch that brings changed endpoint data', async () => {
    const user = userEvent.setup()
    const { queryClient } = await renderWithActiveEndpoint()
    await user.click(screen.getByRole('button', { name: /collapse all folders/i }))
    server.use(
      http.get(`${API}/projects/${PROJECT_ID}/endpoints`, () =>
        HttpResponse.json({ data: [{ ...endpointInAdmin, path: '/admin/changed' }] }),
      ),
    )
    await act(() => queryClient.refetchQueries())
    expect(storedOpen()).toEqual([])
  })

  it('switching tabs never closes folders, and switching back to the endpoint opens them again', async () => {
    const user = userEvent.setup()
    await renderWithActiveEndpoint()
    act(() => useUIStore.setState({ activeTabId: 'some-other-tab' }))
    expect(screen.getByText('/admin/users')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /collapse all folders/i }))
    expect(screen.queryByText('/admin/users')).not.toBeInTheDocument()
    act(() => useUIStore.setState({ activeTabId: endpointInAdmin.id }))
    expect(screen.getByText('/admin/users')).toBeInTheDocument()
  })

  it('Collapse all is disabled while a readiness filter is set', async () => {
    await renderWithActiveEndpoint()
    const button = screen.getByRole('button', { name: /collapse all folders/i })
    expect(button).toBeEnabled()
    act(() =>
      useUIStore
        .getState()
        .setSidebarReadinessFilter(PROJECT_ID, { label: 'Missing', ids: [endpointInAdmin.id], capped: false }),
    )
    expect(button).toBeDisabled()
  })
})
