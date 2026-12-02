import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { toast } from 'sonner'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { resetUIStore, useUIStore } from '@/lib/store'
import { mockFolders, mockEndpoints, mockProjects, mockUser } from '@/test/handlers'
import { playEffect } from '@/lib/sakuga'
import { FolderTreePanel } from './FolderTreePanel'
import type { Endpoint } from '@/types/endpoint'

vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(() => Promise.resolve()), stopEffects: vi.fn() }))

// jsdom lays nothing out, so dnd-kit's keyboard drag cannot find a row to move over. The panel's own
// drag handlers are the unit under test: keep the real DndContext's children and hand the handlers out.
const dnd = vi.hoisted(() => ({ props: null as null | Record<string, (event: unknown) => void> }))
vi.mock('@dnd-kit/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@dnd-kit/core')>()
  return {
    ...actual,
    DndContext: ({ children, ...props }: { children: React.ReactNode } & Record<string, never>) => {
      dnd.props = props
      return <>{children}</>
    },
  }
})

const API = 'http://localhost:8000/api'
const PROJECT_ID = mockProjects[0].id
const usersFolder = mockFolders[0]
const loose: Endpoint = { ...mockEndpoints[0], id: '01JRTEST000000ENDPSAKU001', folder_id: null, order: 0, name: 'Loose request' }
const sibling: Endpoint = { ...mockEndpoints[0], id: '01JRTEST000000ENDPSAKU002', folder_id: null, order: 1, name: 'Sibling request' }

function calls(kind: string) {
  return vi.mocked(playEffect).mock.calls.filter((call) => call[1] === kind)
}

function renderPanel() {
  return renderWithProviders(<FolderTreePanel projectId={PROJECT_ID} canEdit />)
}

describe('FolderTreePanel anime effects', () => {
  let patches: Record<string, unknown>[]

  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetUIStore()
    vi.mocked(playEffect).mockClear()
    patches = []
    let rows: Endpoint[] = [loose, sibling]
    server.use(
      http.get(`${API}/projects/${PROJECT_ID}/endpoints`, () => HttpResponse.json({ data: rows })),
      http.patch(`${API}/endpoints/:id`, async ({ params, request }) => {
        const body = (await request.json()) as Partial<Endpoint>
        patches.push(body)
        rows = rows.map((e) => (e.id === params.id ? { ...e, ...body } : e))
        return HttpResponse.json({ data: rows.find((e) => e.id === params.id) })
      }),
    )
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  const treeRow = (id: string) => document.querySelector<HTMLElement>(`[data-tree-row="${id}"]`)

  function dragEvent(activeId: string, overId: string | null) {
    return {
      active: { id: activeId, rect: { current: { initial: null, translated: null } } },
      over: overId ? { id: overId, rect: { top: 0, height: 28 } } : null,
    }
  }

  it('row-pickup plays on the picked-up row (the one carrying its tree-row marker; the overlay has none)', async () => {
    renderPanel()
    await screen.findByText('Loose request')
    act(() => dnd.props?.onDragStart(dragEvent(loose.id, null)))
    expect(calls('row-pickup')).toHaveLength(1)
    expect(calls('row-pickup')[0][0]).toBe(treeRow(loose.id))
  })

  it('sync-push plays when a refetch brings a synced endpoint the client had not seen, not on the first load', async () => {
    const { queryClient } = renderPanel()
    await screen.findByText('Loose request')
    expect(calls('sync-push')).toHaveLength(0)
    const pushed: Endpoint = { ...loose, id: '01JRTEST000000ENDPSAKU003', order: 2, name: 'Pushed request', source: {} as NonNullable<Endpoint['source']> }
    server.use(http.get(`${API}/projects/${PROJECT_ID}/endpoints`, () => HttpResponse.json({ data: [loose, sibling, pushed] })))
    await act(() => queryClient.invalidateQueries())
    await screen.findByText('Pushed request')
    await waitFor(() => expect(calls('sync-push')).toHaveLength(1))
    expect(calls('sync-push')[0][2]).toEqual({ rows: [treeRow(pushed.id)] })
  })

  it('row-drop plays on the row it was dropped on, once the move was sent', async () => {
    renderPanel()
    await screen.findByText('Loose request')
    act(() => dnd.props?.onDragStart(dragEvent(loose.id, null)))
    act(() => dnd.props?.onDragEnd(dragEvent(loose.id, sibling.id)))
    await waitFor(() => expect(patches).toHaveLength(1))
    expect(calls('row-drop')).toHaveLength(1)
    expect(calls('row-drop')[0][0]).toBe(treeRow(sibling.id))
  })

  it('a drop on nothing, or on the dragged row itself, drops nothing', async () => {
    renderPanel()
    await screen.findByText('Loose request')
    act(() => dnd.props?.onDragStart(dragEvent(loose.id, null)))
    act(() => dnd.props?.onDragEnd(dragEvent(loose.id, null)))
    act(() => dnd.props?.onDragEnd(dragEvent(loose.id, loose.id)))
    expect(calls('row-drop')).toHaveLength(0)
    expect(patches).toHaveLength(0)
  })

  it('a folder drag plays row-pickup and row-drop on the folder rows too', async () => {
    server.use(http.put(`${API}/folders/:id`, () => HttpResponse.json({ data: usersFolder })))
    renderPanel()
    await screen.findByRole('treeitem', { name: usersFolder.name })
    act(() => dnd.props?.onDragStart(dragEvent(usersFolder.id, null)))
    expect(calls('row-pickup')[0][0]).toBe(treeRow(usersFolder.id))
    act(() => dnd.props?.onDragEnd(dragEvent(usersFolder.id, '__root__')))
    // The root strip is no row: the effect lands on the dragged folder's own row.
    await waitFor(() => expect(calls('row-drop')).toHaveLength(1))
    expect(calls('row-drop')[0][0]).toBe(treeRow(usersFolder.id))
  })

  it('dropping an endpoint into a folder offers an Undo that plays undo on the pressed button', async () => {
    const toastSuccessSpy = vi.spyOn(toast, 'success')
    renderPanel()
    await screen.findByText('Loose request')
    act(() => dnd.props?.onDragStart(dragEvent(loose.id, null)))
    act(() => dnd.props?.onDragEnd(dragEvent(loose.id, usersFolder.id)))
    await waitFor(() => expect(toastSuccessSpy).toHaveBeenCalled())
    expect(patches[0]).toMatchObject({ folder_id: usersFolder.id })
    const [, options] = toastSuccessSpy.mock.calls[0] as Parameters<typeof toast.success>
    const pressed = document.createElement('button')
    ;(options?.action as unknown as { onClick: (e: unknown) => void }).onClick({ currentTarget: pressed })
    expect(calls('undo')).toHaveLength(1)
    expect(calls('undo')[0][0]).toBe(pressed)
  })

  it('dropping a folder into another folder offers an Undo that plays undo on the pressed button', async () => {
    const toastSuccessSpy = vi.spyOn(toast, 'success')
    server.use(http.put(`${API}/folders/:id`, () => HttpResponse.json({ data: mockFolders[1] })))
    renderPanel()
    await screen.findByRole('treeitem', { name: usersFolder.name })
    // Admin sits in Users; dropping it on the root strip re-parents it, which is what the toast undoes.
    fireEvent.click(screen.getByRole('treeitem', { name: usersFolder.name }))
    await screen.findByRole('treeitem', { name: mockFolders[1].name })
    act(() => dnd.props?.onDragStart(dragEvent(mockFolders[1].id, null)))
    act(() => dnd.props?.onDragEnd(dragEvent(mockFolders[1].id, '__root__')))
    await waitFor(() => expect(toastSuccessSpy).toHaveBeenCalled())
    const [, options] = toastSuccessSpy.mock.calls[0] as Parameters<typeof toast.success>
    const pressed = document.createElement('button')
    ;(options?.action as unknown as { onClick: (e: unknown) => void }).onClick({ currentTarget: pressed })
    expect(calls('undo')).toHaveLength(1)
    expect(calls('undo')[0][0]).toBe(pressed)
  })

  it('asks for a tree-hover play on every one of 20 pointer entries across different rows within 400 ms', async () => {
    renderPanel()
    await screen.findByText('Loose request')
    const rows = [treeRow(usersFolder.id), treeRow(loose.id), treeRow(sibling.id)] as HTMLElement[]
    expect(rows.every(Boolean)).toBe(true)
    for (let i = 0; i < 20; i++) fireEvent.pointerEnter(rows[i % rows.length], { pointerType: 'mouse', buttons: 0 })
    expect(calls('tree-hover')).toHaveLength(20)
    expect(new Set(calls('tree-hover').map((call) => call[0])).size).toBe(3)
  })

  it('ArrowRight and ArrowLeft on a folder play folder-toggle for the opening and the closing', async () => {
    const user = userEvent.setup()
    renderPanel()
    const folder = await screen.findByRole('treeitem', { name: usersFolder.name })
    folder.focus()
    await user.keyboard('{ArrowRight}')
    await user.keyboard('{ArrowLeft}')
    expect(calls('folder-toggle').map((call) => call[2])).toEqual([{ open: true }, { open: false }])
    // Roving tabindex untouched: the one tab stop is still the focused folder.
    expect(folder).toHaveAttribute('tabindex', '0')
  })

  describe('scroll-bump on the wheel', () => {
    function scrollWrap(metrics: { scrollTop: number; scrollHeight: number; clientHeight: number }) {
      const tree = screen.getByRole('tree')
      let wrap = tree.parentElement as HTMLElement
      while (wrap.parentElement && wrap.parentElement !== document.body && wrap.parentElement.parentElement !== document.body) wrap = wrap.parentElement
      wrap.style.overflowY = 'auto'
      for (const [key, value] of Object.entries(metrics)) Object.defineProperty(wrap, key, { configurable: true, value })
      return wrap
    }

    beforeEach(() => useUIStore.setState({ animeLevel: 'bold' }))

    it('with effects and sound both off, a wheel at the edge asks for nothing; with only Sound on it still asks', async () => {
      renderPanel()
      await screen.findByText('Loose request')
      useUIStore.setState({ animeLevel: 'off', animeSound: false })
      scrollWrap({ scrollTop: 0, scrollHeight: 900, clientHeight: 300 })
      fireEvent.wheel(screen.getByRole('tree'), { deltaY: -40 })
      expect(calls('scroll-bump')).toHaveLength(0)
      useUIStore.setState({ animeSound: true })
      fireEvent.wheel(screen.getByRole('tree'), { deltaY: -40 })
      expect(calls('scroll-bump')).toHaveLength(1)
    })

    it('bumps the scrolling sidebar at the top edge and at the bottom edge, not in between', async () => {
      renderPanel()
      await screen.findByText('Loose request')
      const tree = screen.getByRole('tree')
      const wrap = scrollWrap({ scrollTop: 0, scrollHeight: 900, clientHeight: 300 })
      fireEvent.wheel(tree, { deltaY: -40 })
      expect(calls('scroll-bump')).toHaveLength(1)
      expect(calls('scroll-bump')[0][0]).toBe(wrap)
      expect(calls('scroll-bump')[0][2]).toEqual({ edge: 'top' })
      // Scrolling down from the top is no bump.
      fireEvent.wheel(tree, { deltaY: 40 })
      expect(calls('scroll-bump')).toHaveLength(1)
      Object.defineProperty(wrap, 'scrollTop', { configurable: true, value: 600 })
      fireEvent.wheel(tree, { deltaY: 40 })
      expect(calls('scroll-bump')).toHaveLength(2)
      expect(calls('scroll-bump')[1][2]).toEqual({ edge: 'bottom' })
      Object.defineProperty(wrap, 'scrollTop', { configurable: true, value: 300 })
      fireEvent.wheel(tree, { deltaY: 40 })
      fireEvent.wheel(tree, { deltaY: -40 })
      expect(calls('scroll-bump')).toHaveLength(2)
    })

    it('does nothing when nothing scrolls', async () => {
      renderPanel()
      await screen.findByText('Loose request')
      fireEvent.wheel(screen.getByRole('tree'), { deltaY: -40 })
      fireEvent.wheel(screen.getByRole('tree'), { deltaY: 40 })
      expect(calls('scroll-bump')).toHaveLength(0)
    })
  })
})
