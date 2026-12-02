import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { toast } from 'sonner'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { mockFolders, mockUser } from '@/test/handlers'
import { playEffect } from '@/lib/sakuga'
import { FolderRow } from './FolderRow'
import type { Folder } from '@/types/folder'

vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(() => Promise.resolve()), stopEffects: vi.fn() }))

const API = 'http://localhost:8000/api'
const PROJECT_ID = mockFolders[0].project_id
const rootFolder = mockFolders[0]
const subFolder = mockFolders[1]

function childrenOf(parentId: string): Folder[] {
  return [rootFolder, subFolder].filter((f) => f.parent_id === parentId)
}

function renderRow(folder: Folder = rootFolder) {
  return renderWithProviders(
    <FolderRow
      folder={folder}
      depth={0}
      childrenOf={childrenOf}
      endpointsInFolder={() => []}
      allFolders={[rootFolder, subFolder]}
      invalidDropIds={new Set()}
      dragOverFolderId={null}
      dragOverPosition={null}
      activeTabId={null}
      projectId={PROJECT_ID}
      canEdit
      onOpenEndpoint={vi.fn()}
      onEditEndpoint={vi.fn()}
      onEndpointDeleted={vi.fn()}
      onAddEndpoint={vi.fn()}
      activeTreeitemId={folder.id}
      onFocusTreeitem={vi.fn()}
    />,
  )
}

function calls(kind: string) {
  return vi.mocked(playEffect).mock.calls.filter((call) => call[1] === kind)
}

function row(): HTMLElement {
  return screen.getByTestId('folder-row')
}

describe('FolderRow anime effects', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    vi.mocked(playEffect).mockClear()
  })

  it('folder-toggle plays on the row, telling whether it opens or closes', async () => {
    const user = userEvent.setup()
    renderRow()
    const toggle = screen.getByRole('treeitem', { name: /^users$/i })
    await user.click(toggle)
    await user.click(toggle)
    expect(calls('folder-toggle').map((call) => [call[0], call[2]])).toEqual([
      [row(), { open: true }],
      [row(), { open: false }],
    ])
  })

  it('a folder opened by the active tab, not by the user, plays nothing', () => {
    renderRow()
    expect(calls('folder-toggle')).toHaveLength(0)
  })

  it('tree-hover plays on the row for a mouse entering it, never for a touch or a held button', () => {
    renderRow()
    fireEvent.pointerEnter(row(), { pointerType: 'mouse', buttons: 0 })
    fireEvent.pointerEnter(row(), { pointerType: 'touch', buttons: 0 })
    fireEvent.pointerEnter(row(), { pointerType: 'mouse', buttons: 1 })
    expect(calls('tree-hover')).toHaveLength(1)
    expect(calls('tree-hover')[0][0]).toBe(row())
  })

  it('delete plays on the row after the folder was deleted, while the row is still on screen', async () => {
    const user = userEvent.setup()
    const connected: boolean[] = []
    vi.mocked(playEffect).mockImplementation((target, kind) => {
      if (kind === 'delete') connected.push(target instanceof Element && target.isConnected)
      return Promise.resolve()
    })
    renderRow()
    fireEvent.contextMenu(screen.getByRole('treeitem', { name: /^users$/i }))
    await user.click(await screen.findByRole('menuitem', { name: /^delete$/i }))
    expect(calls('delete')).toHaveLength(0)
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /^delete/i }))
    await waitFor(() => expect(calls('delete')).toHaveLength(1))
    expect(calls('delete')[0][0]).toBe(row())
    expect(connected).toEqual([true])
    vi.mocked(playEffect).mockImplementation(() => Promise.resolve())
  })

  it('rename plays on the input once the new name is saved', async () => {
    const user = userEvent.setup()
    server.use(http.put(`${API}/folders/${rootFolder.id}`, () => HttpResponse.json({ data: { ...rootFolder, name: 'Renamed' } })))
    renderRow()
    await user.dblClick(screen.getByText('Users'))
    const input = screen.getByRole('textbox', { name: /rename folder/i })
    await user.clear(input)
    await user.type(input, 'Renamed')
    await user.keyboard('{Enter}')
    await waitFor(() => expect(calls('rename')).toHaveLength(1))
    expect(calls('rename')[0][0]).toBe(input)
  })

  it('the Undo on the move toast plays undo on the pressed button', async () => {
    const user = userEvent.setup()
    const toastSuccessSpy = vi.spyOn(toast, 'success')
    server.use(http.put(`${API}/folders/${subFolder.id}`, () => HttpResponse.json({ data: { ...subFolder, parent_id: null } })))
    renderRow(subFolder)
    fireEvent.contextMenu(screen.getByRole('treeitem', { name: /^admin$/i }))
    await user.click(await screen.findByRole('menuitem', { name: /move to/i }))
    await user.click(await screen.findByText('None (root)'))
    await waitFor(() => expect(toastSuccessSpy).toHaveBeenCalled())
    const [, options] = toastSuccessSpy.mock.calls[0] as Parameters<typeof toast.success>
    const pressed = document.createElement('button')
    ;(options?.action as unknown as { onClick: (e: unknown) => void }).onClick({ currentTarget: pressed })
    expect(calls('undo')).toHaveLength(1)
    expect(calls('undo')[0][0]).toBe(pressed)
    toastSuccessSpy.mockRestore()
  })
})
