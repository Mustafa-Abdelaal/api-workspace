import { beforeEach, describe, expect, it } from 'vitest'
import { fireEvent, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { resetUIStore, useUIStore } from '@/lib/store'
import { resetExecutionStore, useExecutionStore } from '@/stores/executionStore'
import { mockProjects, mockUser } from '@/test/handlers'
import { TabBar } from '@/components/workspace/TabBar'
import { ScratchpadPanel } from '../ScratchpadPanel'
import { SaveScratchpadDialog } from '../SaveScratchpadDialog'

const draft = (url: string) => ({ method: 'GET' as const, url, headers: [], body: '' })

/** Two quick requests, each with its own address. */
function openTwo() {
  const first = useUIStore.getState().openScratchpad()
  const second = useUIStore.getState().openScratchpad()
  useUIStore.getState().replaceDraft(first, draft('https://one.example.com'))
  useUIStore.getState().replaceDraft(second, draft('https://two.example.com'))
  return { first, second }
}

describe('several quick-request tabs', () => {
  beforeEach(() => {
    resetUIStore()
    resetExecutionStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('opens a new tab each time, each with its own address and response', () => {
    const { first, second } = openTwo()
    useExecutionStore.getState().setError(first, 'only the first failed')

    const { openTabs, activeTabId, requestDrafts } = useUIStore.getState()
    expect(first).toBe('scratchpad')
    expect(second).not.toBe(first)
    expect(openTabs.map((t) => [t.type, t.id])).toEqual([['scratchpad', first], ['scratchpad', second]])
    expect(activeTabId).toBe(second)
    expect(requestDrafts[first].url).toBe('https://one.example.com')
    expect(requestDrafts[second].url).toBe('https://two.example.com')
    expect(useExecutionStore.getState().tabs[second]).toBeUndefined()
  })

  it('closing one keeps the other, and a new tab does not take over the closed request', () => {
    const { first, second } = openTwo()

    useUIStore.getState().closeTab(first)
    expect(useUIStore.getState().openTabs.map((t) => t.id)).toEqual([second])

    const third = useUIStore.getState().openScratchpad()
    expect([first, second]).not.toContain(third)
    expect(useUIStore.getState().requestDrafts[third].url).toBe('')
    expect(useUIStore.getState().requestDrafts[second].url).toBe('https://two.example.com')
  })

  it('a panel shows its own tab’s request', async () => {
    const { first, second } = openTwo()
    const view = renderWithProviders(<ScratchpadPanel tabId={second} />)

    expect(await screen.findByRole('combobox', { name: 'Request URL' })).toHaveValue('https://two.example.com')
    view.unmount()

    renderWithProviders(<ScratchpadPanel tabId={first} />)
    expect(await screen.findByRole('combobox', { name: 'Request URL' })).toHaveValue('https://one.example.com')
  })

  it('Save saves the request of the tab it was opened from', async () => {
    server.use(http.get('http://localhost:8000/api/projects', () => HttpResponse.json({ data: [mockProjects[0]] })))
    const { second } = openTwo()
    useUIStore.setState({ selectedProjectId: mockProjects[0].id })
    renderWithProviders(<SaveScratchpadDialog tabId={second} open onOpenChange={() => {}} />)

    const dialog = await screen.findByRole('dialog', { name: 'Save as Endpoint' })
    expect(await within(dialog).findByText(/two\.example\.com/, { selector: 'span.text-foreground' })).toBeInTheDocument()
    expect(within(dialog).queryByText(/one\.example\.com/)).not.toBeInTheDocument()
    await userEvent.setup().click(within(dialog).getByRole('button', { name: 'Cancel' }))
  })

  it('each tab is named by its method and address, in the strip, the overflow list and its filter', async () => {
    const { first } = openTwo()
    useUIStore.getState().replaceDraft(first, { ...draft('https://one.example.com/users?token=abc'), method: 'POST' })
    useUIStore.getState().openScratchpad()
    renderWithProviders(<TabBar />)

    const [one, two, empty] = screen.getAllByRole('tab')
    expect(one).toHaveAccessibleName(/^POST\s*one\.example\.com\/users$/)
    expect(two).toHaveAccessibleName(/^GET\s*two\.example\.com$/)
    expect(empty).toHaveAccessibleName('Scratchpad')
    expect(screen.getByRole('button', { name: 'Close POST one.example.com/users' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Close GET two.example.com' })).toBeInTheDocument()

    const tablist = screen.getByRole('tablist')
    Object.defineProperty(tablist, 'clientWidth', { value: 100, configurable: true })
    Object.defineProperty(tablist, 'scrollWidth', { value: 400, configurable: true })
    fireEvent.scroll(tablist)
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: '3 open tabs — show all' }))
    await user.type(screen.getByRole('textbox', { name: 'Filter open tabs' }), 'users')

    const rows = within(screen.getByRole('list', { name: 'Open tabs' }))
    expect(rows.getAllByRole('listitem')).toHaveLength(1)
    expect(rows.getByText('one.example.com/users')).toBeInTheDocument()
    expect(rows.getByRole('button', { name: 'Close POST one.example.com/users' })).toBeInTheDocument()
  })

  it('no quick request is kept for a reload', () => {
    openTwo()
    const stored = Object.keys(localStorage).map((key) => localStorage.getItem(key) ?? '').join()
    expect(stored).not.toContain('one.example.com')
    expect(stored).not.toContain('"type":"scratchpad"')
  })
})
