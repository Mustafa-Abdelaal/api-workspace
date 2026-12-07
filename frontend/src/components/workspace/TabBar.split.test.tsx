import { beforeEach, describe, expect, it } from 'vitest'
import { screen, fireEvent, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { resetUIStore, useUIStore, type WorkspaceTab } from '@/lib/store'
import { resetExecutionStore } from '@/stores/executionStore'
import { mockUser, mockEndpoints, mockProjects } from '@/test/handlers'
import { endpointListQueryKey } from '@/features/endpoints/queries/useEndpointList'
import { TabBar } from './TabBar'

const projectId = mockProjects[0].id
const ep1 = mockEndpoints[0]
const ep2 = mockEndpoints[1]

function tab(endpoint: typeof ep1): WorkspaceTab {
  return { type: 'endpoint', id: endpoint.id, endpointId: endpoint.id, projectId }
}

function renderBars(...panes: Array<'first' | 'second' | undefined>) {
  const ui = (
    <>
      {panes.map((pane, i) => (
        <TabBar key={i} pane={pane} />
      ))}
    </>
  )
  const rendered = renderWithProviders(ui)
  rendered.queryClient.setQueryData(endpointListQueryKey(projectId), mockEndpoints)
  rendered.rerender(ui)
  return rendered
}

describe('TabBar: split view', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetExecutionStore()
    useUIStore.setState({ openTabs: [tab(ep1), tab(ep2)], activeTabId: ep1.id })
  })

  it('"Split Right" and "Split Down" in the context menu open a second pane with that tab', async () => {
    renderBars(undefined)
    fireEvent.contextMenu(screen.getAllByRole('tab')[1])
    expect(await screen.findByRole('menuitem', { name: 'Split Down' })).not.toHaveAttribute('aria-disabled', 'true')
    await userEvent.setup().click(await screen.findByRole('menuitem', { name: 'Split Right' }))
    const { split } = useUIStore.getState()
    expect(split?.direction).toBe('right')
    expect(split?.secondIds).toEqual([ep2.id])
  })

  it('the split items are disabled while only one tab is open', async () => {
    useUIStore.setState({ openTabs: [tab(ep1)], activeTabId: ep1.id })
    renderBars(undefined)
    fireEvent.contextMenu(screen.getAllByRole('tab')[0])
    expect(await screen.findByRole('menuitem', { name: 'Split Right' })).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('menuitem', { name: 'Split Down' })).toHaveAttribute('aria-disabled', 'true')
  })

  it('each pane lists only its own tabs and shows its own active tab', () => {
    useUIStore.getState().splitTab(ep2.id, 'right')
    renderBars('first', 'second')
    const left = screen.getByRole('tablist', { name: 'Open endpoints, left pane' })
    const right = screen.getByRole('tablist', { name: 'Open endpoints, right pane' })
    expect(within(left).getAllByRole('tab')).toHaveLength(1)
    expect(within(right).getAllByRole('tab')).toHaveLength(1)
    expect(within(left).getByRole('tab')).toHaveAttribute('aria-selected', 'true')
    expect(within(right).getByRole('tab')).toHaveAttribute('aria-selected', 'true')
  })

  it('with a split open the menu moves the tab to the other pane instead', async () => {
    useUIStore.setState({ openTabs: [tab(ep1), tab(ep2), { ...tab(ep1), id: 'third', endpointId: ep1.id }], activeTabId: ep1.id })
    useUIStore.getState().splitTab(ep2.id, 'down')
    renderBars('first', 'second')
    const top = screen.getByRole('tablist', { name: 'Open endpoints, top pane' })
    fireEvent.contextMenu(within(top).getAllByRole('tab')[0])
    await userEvent.setup().click(await screen.findByRole('menuitem', { name: 'Move to Other Pane' }))
    expect(useUIStore.getState().split?.secondIds).toContain(ep1.id)
  })
})
