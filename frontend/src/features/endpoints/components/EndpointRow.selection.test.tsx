import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore } from '@/lib/store'
import { useEndpointSelection } from '@/lib/endpointSelectionStore'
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
})
