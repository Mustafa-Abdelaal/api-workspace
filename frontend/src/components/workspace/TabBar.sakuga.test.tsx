import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { mockEndpoints, mockProjects, mockUser } from '@/test/handlers'
import { playEffect } from '@/lib/sakuga'
import { TabBar } from './TabBar'

vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(() => Promise.resolve()), stopEffects: vi.fn() }))

const projectId = mockProjects[0].id
const [ep1, ep2] = mockEndpoints

function tab(endpoint: typeof ep1) {
  return { type: 'endpoint' as const, id: endpoint.id, endpointId: endpoint.id, projectId }
}

function calls(kind: string) {
  return vi.mocked(playEffect).mock.calls.filter((call) => call[1] === kind)
}

/** The × buttons, in tab order (their names depend on what the endpoint list has loaded). */
function closeButtons(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>('[data-tab-close]'))
}

function shellOf(id: string): HTMLElement {
  const shell = document.querySelector<HTMLElement>(`[data-tab-id="${id}"]`)
  if (!shell) throw new Error(`no tab ${id}`)
  return shell
}

describe('TabBar anime effects', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    useUIStore.setState({ openTabs: [tab(ep1), tab(ep2)], activeTabId: ep1.id })
    vi.mocked(playEffect).mockClear()
  })

  it('tab-switch plays on the new tab with the old tab as from, and only for a different tab', async () => {
    const user = userEvent.setup()
    renderWithProviders(<TabBar />)
    await user.click(screen.getAllByRole('tab')[1])
    expect(calls('tab-switch')).toHaveLength(1)
    const [target, , options] = calls('tab-switch')[0]
    expect(target).toBe(shellOf(ep2.id))
    expect(options?.from).toBe(shellOf(ep1.id))
    expect(useUIStore.getState().activeTabId).toBe(ep2.id)
    // The tab that is already active plays nothing.
    await user.click(screen.getAllByRole('tab')[1])
    expect(calls('tab-switch')).toHaveLength(1)
  })

  it('tab-switch plays for a switch made outside the strip (a shortcut or a sidebar click)', () => {
    renderWithProviders(<TabBar />)
    act(() => useUIStore.getState().setActiveTab(ep2.id))
    expect(calls('tab-switch')).toHaveLength(1)
    expect(calls('tab-switch')[0][0]).toBe(shellOf(ep2.id))
    expect(calls('tab-switch')[0][2]?.from).toBe(shellOf(ep1.id))
  })

  it('tab-switch does not play on the first render, a remount, or when the active tab is closed', () => {
    const first = renderWithProviders(<TabBar />)
    expect(calls('tab-switch')).toHaveLength(0)
    first.unmount()
    renderWithProviders(<TabBar />)
    expect(calls('tab-switch')).toHaveLength(0)
    // The neighbour that takes over after a close is not a switch the user made.
    act(() => useUIStore.getState().closeTab(ep1.id))
    expect(useUIStore.getState().activeTabId).toBe(ep2.id)
    expect(calls('tab-switch')).toHaveLength(0)
  })

  it('tab-switch is wired once for every kind of tab item (a scratchpad tab here too)', async () => {
    useUIStore.setState({ openTabs: [tab(ep1), { type: 'scratchpad', id: 'scratchpad', endpointId: '', projectId: '' }], activeTabId: ep1.id })
    const user = userEvent.setup()
    renderWithProviders(<TabBar />)
    await user.click(screen.getAllByRole('tab')[1])
    expect(calls('tab-switch').map((c) => c[0])).toEqual([shellOf('scratchpad')])
  })

  it('tab-open plays for a tab that was not there before, not for the first render', () => {
    renderWithProviders(<TabBar />)
    expect(calls('tab-open')).toHaveLength(0)
    act(() => useUIStore.getState().openTab({ type: 'scratchpad', id: 'scratchpad', endpointId: '', projectId: '' }))
    expect(calls('tab-open')).toHaveLength(1)
    expect(calls('tab-open')[0][0]).toBe(shellOf('scratchpad'))
    // Opening does not also count as a switch the user made.
    expect(calls('tab-switch')).toHaveLength(0)
  })

  it('tab-open does not replay when the tabs are only reordered', () => {
    renderWithProviders(<TabBar />)
    act(() => useUIStore.getState().reorderTabs(ep2.id, ep1.id))
    expect(calls('tab-open')).toHaveLength(0)
  })

  it('tab-close plays while the tab is still in the strip, before closeTab runs', async () => {
    const user = userEvent.setup()
    const seen: { connected: boolean; tabsOpen: number }[] = []
    vi.mocked(playEffect).mockImplementation((target, kind) => {
      if (kind === 'tab-close') {
        seen.push({ connected: (target as Element).isConnected, tabsOpen: useUIStore.getState().openTabs.length })
      }
      return Promise.resolve()
    })
    renderWithProviders(<TabBar />)
    const doomed = shellOf(ep2.id)
    await user.click(closeButtons()[1])
    expect(calls('tab-close')[0][0]).toBe(doomed)
    expect(seen).toEqual([{ connected: true, tabsOpen: 2 }])
    expect(useUIStore.getState().openTabs).toHaveLength(1)
  })

  it('tab-close also plays for a middle click', () => {
    renderWithProviders(<TabBar />)
    fireEvent(shellOf(ep2.id), new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 }))
    expect(calls('tab-close')).toHaveLength(1)
  })

  it('Enter on the close button closes the tab, plays tab-close and does not switch tabs', async () => {
    const user = userEvent.setup()
    renderWithProviders(<TabBar />)
    closeButtons()[1].focus()
    await user.keyboard('{Enter}')
    expect(calls('tab-close')).toHaveLength(1)
    expect(calls('tab-switch')).toHaveLength(0)
  })

  it('a tab with unsaved edits plays no tab-close when the dialog opens or is cancelled', async () => {
    useUIStore.setState({ saveStatus: { [ep2.id]: 'unsaved' } })
    const user = userEvent.setup()
    renderWithProviders(<TabBar />)
    await user.click(closeButtons()[1])
    expect(await screen.findByText('Unsaved changes')).toBeInTheDocument()
    expect(calls('tab-close')).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(calls('tab-close')).toHaveLength(0)
  })

  it('plays tab-close when the unsaved-changes dialog confirms Discard, while the tab is still there', async () => {
    useUIStore.setState({ saveStatus: { [ep2.id]: 'unsaved' } })
    const seen: boolean[] = []
    vi.mocked(playEffect).mockImplementation((target, kind) => {
      if (kind === 'tab-close') seen.push((target as Element).isConnected && useUIStore.getState().openTabs.length === 2)
      return Promise.resolve()
    })
    const user = userEvent.setup()
    renderWithProviders(<TabBar />)
    await user.click(closeButtons()[1])
    await user.click(await screen.findByRole('button', { name: 'Discard changes' }))
    expect(seen).toEqual([true])
    expect(useUIStore.getState().openTabs).toHaveLength(1)
  })
})
