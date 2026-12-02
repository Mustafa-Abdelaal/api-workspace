import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { KeyboardEvent as ReactKeyboardEvent } from 'react'
import { act, fireEvent, renderHook, screen, waitFor } from '@testing-library/react'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore } from '@/lib/store'
import { useEndpointSelection } from '@/lib/endpointSelectionStore'
import { useDoubleShift } from '@/hooks/useDoubleShift'
import { mockEndpoints, mockUser, syncedProjectIntegrationsHandler } from '@/test/handlers'
import { EndpointRow } from './EndpointRow'

const endpoint = mockEndpoints[0]

function renderRow(ep: typeof endpoint, overrides?: { canEdit?: boolean; onOpen?: (e: typeof ep) => void }) {
  const onOpen = overrides?.onOpen ?? vi.fn()
  return renderWithProviders(
    <div role="tree" aria-label="tree">
      <EndpointRow
        endpoint={ep}
        isActive={false}
        canEdit={overrides?.canEdit ?? true}
        onOpen={onOpen}
        onEdit={vi.fn()}
        onDeleted={vi.fn()}
        treeLevel={1}
      />
    </div>,
  )
}

function renderTree(
  rows: Array<{ ep: typeof endpoint; canEdit?: boolean }>,
  onKeyDown?: (e: ReactKeyboardEvent<HTMLDivElement>) => void,
) {
  return renderWithProviders(
    <div role="tree" aria-label="tree" onKeyDown={onKeyDown}>
      {rows.map(({ ep, canEdit }) => (
        <EndpointRow
          key={ep.id}
          endpoint={ep}
          isActive={false}
          canEdit={canEdit ?? true}
          onOpen={vi.fn()}
          onEdit={vi.fn()}
          onDeleted={vi.fn()}
          treeLevel={1}
        />
      ))}
    </div>,
  )
}

describe('EndpointRow selection', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    useUIStore.setState({ openTabs: [], activeTabId: null, favoriteEndpoints: [] })
    useEndpointSelection.setState({ ids: [], anchorId: null })
    localStorage.setItem('auth-storage', JSON.stringify({ state: { token: 'valid-token', user: mockUser } }))
  })

  it('Ctrl+click selects the row, does not call onOpen, and marks aria-selected', () => {
    const onOpen = vi.fn()
    renderRow(endpoint, { onOpen })
    const btn = screen.getByRole('treeitem', { name: /Open GET \/users/i })
    fireEvent.click(btn, { ctrlKey: true })
    expect(onOpen).not.toHaveBeenCalled()
    expect(useEndpointSelection.getState().ids).toEqual([endpoint.id])
    expect(btn).toHaveAttribute('aria-selected', 'true')
  })

  it('Shift+click selects every movable row between anchor and clicked, skipping non-movable', async () => {
    server.use(syncedProjectIntegrationsHandler())
    const synced = { ...mockEndpoints[1], id: '01JRTEST000000ENDPSYNCED01', path: '/posts', source: { key: 'GET /posts', removed_at: null } }
    const middle = { ...mockEndpoints[0], id: '01JRTEST000000ENDPMID00001', path: '/middle', name: null }
    const second = { ...mockEndpoints[1], id: '01JRTEST000000ENDP0000002' }
    renderWithProviders(
      <div role="tree" aria-label="tree">
        <EndpointRow endpoint={endpoint} isActive={false} canEdit onOpen={vi.fn()} onEdit={vi.fn()} onDeleted={vi.fn()} treeLevel={1} />
        <EndpointRow endpoint={synced} isActive={false} canEdit onOpen={vi.fn()} onEdit={vi.fn()} onDeleted={vi.fn()} treeLevel={1} />
        <EndpointRow endpoint={middle} isActive={false} canEdit onOpen={vi.fn()} onEdit={vi.fn()} onDeleted={vi.fn()} treeLevel={1} />
        <EndpointRow endpoint={second} isActive={false} canEdit onOpen={vi.fn()} onEdit={vi.fn()} onDeleted={vi.fn()} treeLevel={1} />
      </div>,
    )
    // wait for integrations to resolve so synced row counts as managed
    await waitFor(() => expect(screen.getByRole('button', { name: `Delete /posts (managed by sync)` })).toBeInTheDocument())
    const firstBtn = screen.getByRole('treeitem', { name: /Open GET \/users/i })
    const lastBtn = screen.getByRole('treeitem', { name: /Open POST \/users/i })
    fireEvent.click(firstBtn, { ctrlKey: true })
    fireEvent.click(lastBtn, { shiftKey: true })
    const ids = useEndpointSelection.getState().ids
    expect(ids).toEqual([endpoint.id, middle.id, second.id])
    expect(ids).not.toContain(synced.id)
  })

  it('a plain click while a selection exists clears it and calls onOpen once', () => {
    const onOpen = vi.fn()
    useEndpointSelection.getState().toggle(endpoint.id)
    renderRow(endpoint, { onOpen })
    const btn = screen.getByRole('treeitem', { name: /Open GET \/users/i })
    fireEvent.click(btn)
    expect(onOpen).toHaveBeenCalledTimes(1)
    expect(useEndpointSelection.getState().ids).toEqual([])
  })

  it('with canEdit false, Ctrl+click selects nothing and opens the endpoint', () => {
    const onOpen = vi.fn()
    renderRow(endpoint, { canEdit: false, onOpen })
    const btn = screen.getByRole('treeitem', { name: /Open GET \/users/i })
    fireEvent.click(btn, { ctrlKey: true })
    expect(useEndpointSelection.getState().ids).toEqual([])
    expect(onOpen).toHaveBeenCalled()
  })

  it('a plain click with no selection calls onOpen and leaves the store empty', () => {
    const onOpen = vi.fn()
    renderRow(endpoint, { onOpen })
    const btn = screen.getByRole('treeitem', { name: /Open GET \/users/i })
    fireEvent.click(btn)
    expect(onOpen).toHaveBeenCalled()
    expect(useEndpointSelection.getState().ids).toEqual([])
  })

  it('Shift+ArrowDown from a row with no selection picks it and the next movable row and moves focus there', () => {
    const second = { ...mockEndpoints[0], id: '01JRTEST000000ENDPMID00001', path: '/middle', name: null }
    const third = { ...mockEndpoints[1], id: '01JRTEST000000ENDP0000003' }
    renderTree([{ ep: endpoint }, { ep: second }, { ep: third }])
    const firstBtn = screen.getByRole('treeitem', { name: /Open GET \/users/i })
    const secondBtn = screen.getByRole('treeitem', { name: /Open GET \/middle/i })
    firstBtn.focus()
    fireEvent.keyDown(firstBtn, { key: 'ArrowDown', shiftKey: true })
    expect(useEndpointSelection.getState().ids).toEqual([endpoint.id, second.id])
    expect(useEndpointSelection.getState().anchorId).toBe(endpoint.id)
    expect(document.activeElement).toBe(secondBtn)
    expect(secondBtn).toHaveAttribute('aria-selected', 'true')
  })

  it('Shift+ArrowDown skips a synced row, and Shift+ArrowUp shrinks the range back toward the anchor', async () => {
    server.use(syncedProjectIntegrationsHandler())
    const synced = { ...mockEndpoints[1], id: '01JRTEST000000ENDPSYNCED01', path: '/posts', source: { key: 'GET /posts', removed_at: null } }
    const middle = { ...mockEndpoints[0], id: '01JRTEST000000ENDPMID00001', path: '/middle', name: null }
    const last = { ...mockEndpoints[1], id: '01JRTEST000000ENDP0000003' }
    renderTree([{ ep: endpoint }, { ep: synced }, { ep: middle }, { ep: last }])
    // Wait for the integration to resolve so the synced row stops counting as movable.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Delete /posts (managed by sync)' })).toBeInTheDocument())
    const firstBtn = screen.getByRole('treeitem', { name: /Open GET \/users/i })
    const middleBtn = screen.getByRole('treeitem', { name: /Open GET \/middle/i })
    const lastBtn = screen.getByRole('treeitem', { name: /Open POST \/users/i })
    firstBtn.focus()
    fireEvent.keyDown(firstBtn, { key: 'ArrowDown', shiftKey: true })
    expect(document.activeElement).toBe(middleBtn)
    fireEvent.keyDown(middleBtn, { key: 'ArrowDown', shiftKey: true })
    expect(useEndpointSelection.getState().ids).toEqual([endpoint.id, middle.id, last.id])
    fireEvent.keyDown(lastBtn, { key: 'ArrowUp', shiftKey: true })
    expect(useEndpointSelection.getState().ids).toEqual([endpoint.id, middle.id])
    expect(document.activeElement).toBe(middleBtn)
  })

  it("a handled Shift+ArrowDown does not reach the tree's keydown handler", () => {
    const spy = vi.fn()
    const second = { ...mockEndpoints[0], id: '01JRTEST000000ENDPMID00001', path: '/middle', name: null }
    renderTree([{ ep: endpoint }, { ep: second }], spy)
    const firstBtn = screen.getByRole('treeitem', { name: /Open GET \/users/i })
    firstBtn.focus()
    fireEvent.keyDown(firstBtn, { key: 'ArrowDown', shiftKey: true })
    expect(spy).not.toHaveBeenCalled()
    expect(useEndpointSelection.getState().ids).toEqual([endpoint.id, second.id])
  })

  it('Shift+ArrowUp on the first movable row selects only that row and keeps focus', () => {
    const spy = vi.fn()
    const second = { ...mockEndpoints[0], id: '01JRTEST000000ENDPMID00001', path: '/middle', name: null }
    renderTree([{ ep: endpoint }, { ep: second }], spy)
    const firstBtn = screen.getByRole('treeitem', { name: /Open GET \/users/i })
    firstBtn.focus()
    fireEvent.keyDown(firstBtn, { key: 'ArrowUp', shiftKey: true })
    expect(useEndpointSelection.getState().ids).toEqual([endpoint.id])
    expect(document.activeElement).toBe(firstBtn)
    expect(spy).not.toHaveBeenCalled()
  })

  it('with canEdit false, Shift+ArrowDown falls through and only a movable row picks a range', () => {
    const spy = vi.fn()
    const second = { ...mockEndpoints[0], id: '01JRTEST000000ENDPMID00001', path: '/middle', name: null }
    renderTree([{ ep: endpoint, canEdit: false }, { ep: second }], spy)
    const viewOnlyBtn = screen.getByRole('treeitem', { name: /Open GET \/users/i })
    const movableBtn = screen.getByRole('treeitem', { name: /Open GET \/middle/i })
    viewOnlyBtn.focus()
    fireEvent.keyDown(viewOnlyBtn, { key: 'ArrowDown', shiftKey: true })
    expect(useEndpointSelection.getState().ids).toEqual([])
    expect(spy).toHaveBeenCalledTimes(1)

    spy.mockClear()
    movableBtn.focus()
    fireEvent.keyDown(movableBtn, { key: 'ArrowDown', shiftKey: true })
    expect(useEndpointSelection.getState().ids).toEqual([second.id])
    expect(spy).not.toHaveBeenCalled()
  })

  it('Shift+ArrowDown with Ctrl, Meta or Alt held selects nothing and falls through to the tree', () => {
    const spy = vi.fn()
    const second = { ...mockEndpoints[0], id: '01JRTEST000000ENDPMID00001', path: '/middle', name: null }
    renderTree([{ ep: endpoint }, { ep: second }], spy)
    const firstBtn = screen.getByRole('treeitem', { name: /Open GET \/users/i })
    firstBtn.focus()
    for (const modifier of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
      fireEvent.keyDown(firstBtn, { key: 'ArrowDown', shiftKey: true, ...modifier })
      expect(useEndpointSelection.getState().ids).toEqual([])
    }
    expect(spy).toHaveBeenCalledTimes(3)

    // The same press without another modifier is handled, so this test fails if any
    // guard clause is removed (or if no press is handled at all).
    fireEvent.keyDown(firstBtn, { key: 'ArrowDown', shiftKey: true })
    expect(useEndpointSelection.getState().ids).toEqual([endpoint.id, second.id])
    expect(spy).toHaveBeenCalledTimes(3)
  })

  it('two quick Shift+Down chords do not open Search Everywhere', () => {
    const onDoubleShift = vi.fn()
    renderHook(() => useDoubleShift(onDoubleShift))
    const second = { ...mockEndpoints[0], id: '01JRTEST000000ENDPMID00001', path: '/middle', name: null }
    renderTree([{ ep: endpoint }, { ep: second }])
    const firstBtn = screen.getByRole('treeitem', { name: /Open GET \/users/i })
    firstBtn.focus()
    for (let chord = 0; chord < 2; chord++) {
      fireEvent.keyDown(document, { key: 'Shift', shiftKey: true })
      fireEvent.keyDown(firstBtn, { key: 'ArrowDown', shiftKey: true })
      fireEvent.keyUp(document, { key: 'Shift' })
    }
    expect(useEndpointSelection.getState().ids).toEqual([endpoint.id, second.id])
    expect(onDoubleShift).not.toHaveBeenCalled()
  })

  it('Shift+Down with an empty selection anchors at the focused row, not at a stale anchor', () => {
    const middle = { ...mockEndpoints[0], id: '01JRTEST000000ENDPMID00001', path: '/middle', name: null }
    const last = { ...mockEndpoints[1], id: '01JRTEST000000ENDP0000003' }
    renderTree([{ ep: endpoint }, { ep: middle }, { ep: last }])
    const firstBtn = screen.getByRole('treeitem', { name: /Open GET \/users/i })
    const middleBtn = screen.getByRole('treeitem', { name: /Open GET \/middle/i })
    // Toggling the same row twice empties the selection but leaves it stored as the anchor.
    act(() => {
      useEndpointSelection.getState().toggle(last.id)
      useEndpointSelection.getState().toggle(last.id)
    })
    expect(useEndpointSelection.getState().ids).toEqual([])
    expect(useEndpointSelection.getState().anchorId).toBe(last.id)

    firstBtn.focus()
    fireEvent.keyDown(firstBtn, { key: 'ArrowDown', shiftKey: true })
    expect(useEndpointSelection.getState().anchorId).toBe(endpoint.id)
    expect(useEndpointSelection.getState().ids).toEqual([endpoint.id, middle.id])
    expect(document.activeElement).toBe(middleBtn)
  })
})
