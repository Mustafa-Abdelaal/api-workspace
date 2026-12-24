import { beforeEach, describe, expect, it } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { resetExecutionStore } from '@/stores/executionStore'
import { resetJournalStore } from '@/stores/journalStore'
import { environmentListQueryKey } from '@/features/variables/queries/useEnvironments'
import { mockUser, mockProjects } from '@/test/handlers'
import { ScratchpadPanel } from '../ScratchpadPanel'

const TAB = 'scratchpad'
const API = 'http://localhost:8000/api'

function seed(url = 'https://example.com/live-test?page=1', method: 'GET' | 'POST' = 'GET') {
  useUIStore.setState({
    requestDrafts: { [TAB]: { method, url, headers: [], body: '' } },
    queryParamDrafts: { [TAB]: url.includes('?') ? [{ key: 'page', value: '1', enabled: true }] : [] },
    activeSubTab: { [TAB]: 'params' },
  })
}

async function renderPanel() {
  const view = renderWithProviders(<ScratchpadPanel tabId={TAB} />)
  await screen.findByRole('combobox', { name: 'HTTP method' })
  return view
}

const fullScreenButton = () => screen.getByRole('button', { name: /^(Exit full screen|Full screen)$/ })
const isFullScreen = () => useUIStore.getState().responseFullScreen[TAB] === true

describe('Scratchpad — full-screen response', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetUIStore()
    resetExecutionStore()
    resetJournalStore()
    localStorage.setItem('auth-storage', JSON.stringify({ state: { token: 'valid-token', user: mockUser } }))
    seed()
  })

  it('opens a labelled region, moves focus into it and keeps the method, address and Send in a slim bar', async () => {
    const user = userEvent.setup()
    await renderPanel()
    expect(screen.queryByRole('region', { name: 'Response full screen' })).not.toBeInTheDocument()

    await user.click(fullScreenButton())

    const region = screen.getByRole('region', { name: 'Response full screen' })
    await waitFor(() => expect(region).toHaveFocus())
    expect(isFullScreen()).toBe(true)
    expect(screen.getByRole('button', { name: 'Exit full screen' })).toBeInTheDocument()
    // Esc is in the button's tooltip, not on screen.
    expect(screen.getByRole('button', { name: 'Exit full screen' })).toHaveAttribute('title', 'Leave full screen (Esc)')
    expect(screen.queryByText('Esc to exit')).not.toBeInTheDocument()
    expect(within(region).getByRole('combobox', { name: 'HTTP method' })).toBeInTheDocument()
    expect(within(region).getByRole('combobox', { name: 'Request URL' })).toHaveValue('https://example.com/live-test?page=1')
    expect(within(region).getByRole('button', { name: 'Send request' })).toBeInTheDocument()
    // The slim bar drops the "Scratchpad — not saved" row; the empty state fills the response.
    expect(screen.queryByText('Scratchpad — not saved')).not.toBeInTheDocument()
    expect(screen.getByText('No response yet')).toBeInTheDocument()
  })

  it('shows Params, Headers, Body, Auth and Settings once, in the side menu, and no Extractions', async () => {
    const user = userEvent.setup()
    await renderPanel()
    expect(screen.getAllByRole('tablist', { name: 'Request sections' })).toHaveLength(1)

    await user.click(fullScreenButton())

    const menu = screen.getByRole('complementary', { name: 'Request editors' })
    const strips = screen.getAllByRole('tablist', { name: 'Request sections' })
    expect(strips).toHaveLength(1)
    expect(menu).toContainElement(strips[0])
    expect(within(strips[0]).getAllByRole('tab').map((t) => t.textContent?.replace(/\d+$/, ''))).toEqual(['Params', 'Headers', 'Body', 'Auth', 'Settings'])
    // The Run view's rows are not duplicated by a second visible editor.
    expect(screen.getAllByDisplayValue('page')).toHaveLength(1)
  })

  it('leaves with the same button, puts focus back on it and shows the editors in the pane again', async () => {
    const user = userEvent.setup()
    await renderPanel()
    await user.click(fullScreenButton())

    await user.click(screen.getByRole('button', { name: 'Exit full screen' }))

    expect(isFullScreen()).toBe(false)
    expect(screen.queryByRole('region', { name: 'Response full screen' })).not.toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Full screen' })).toHaveFocus())
    expect(screen.getAllByRole('tablist', { name: 'Request sections' })).toHaveLength(1)
    expect(screen.queryByRole('complementary', { name: 'Request editors' })).not.toBeInTheDocument()
    expect(screen.getByText('Scratchpad — not saved')).toBeInTheDocument()
  })

  it('leaves on Esc and puts focus back on the button', async () => {
    const user = userEvent.setup()
    await renderPanel()
    await user.click(fullScreenButton())

    await user.keyboard('{Escape}')

    expect(isFullScreen()).toBe(false)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Full screen' })).toHaveFocus())
  })

  it('uses the first Esc in a field only to leave the field, and the next one to leave full screen', async () => {
    const user = userEvent.setup()
    await renderPanel()
    await user.click(fullScreenButton())
    const url = screen.getByRole('combobox', { name: 'Request URL' })
    await user.click(url)
    expect(url).toHaveFocus()

    await user.keyboard('{Escape}')

    expect(isFullScreen()).toBe(true)
    expect(url).not.toHaveFocus()
    expect(screen.getByRole('region', { name: 'Response full screen' })).toHaveFocus()

    await user.keyboard('{Escape}')

    expect(isFullScreen()).toBe(false)
  })

  it('hides the All Requests bar in full screen and brings it back on leaving', async () => {
    const user = userEvent.setup()
    await renderPanel()
    expect(screen.getByText('All Requests')).toBeInTheDocument()

    await user.click(fullScreenButton())
    expect(screen.queryByText('All Requests')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Exit full screen' }))
    expect(screen.getByText('All Requests')).toBeInTheDocument()
  })

  it('ignores Esc while a dialog is open, and when an Esc was already used', async () => {
    const user = userEvent.setup()
    await renderPanel()
    await user.click(fullScreenButton())

    const dialog = document.createElement('div')
    dialog.setAttribute('role', 'dialog')
    document.body.appendChild(dialog)
    await user.keyboard('{Escape}')
    expect(isFullScreen()).toBe(true)
    dialog.remove()

    const input = screen.getByRole('combobox', { name: 'Request URL' })
    input.addEventListener('keydown', (e) => e.preventDefault())
    await user.click(input)
    await user.keyboard('{Escape}')
    expect(isFullScreen()).toBe(true)
  })

  it('shares the side menu toggle with the endpoint tabs and returns focus to it on closing the menu', async () => {
    const user = userEvent.setup()
    await renderPanel()
    await user.click(fullScreenButton())

    const toggle = screen.getByRole('button', { name: 'Request editors' })
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await user.click(toggle)
    expect(screen.queryByRole('complementary', { name: 'Request editors' })).not.toBeInTheDocument()
    expect(useUIStore.getState().responseSideMenuOpen).toBe(false)

    await user.click(screen.getByRole('button', { name: 'Exit full screen' }))
    await user.click(fullScreenButton())
    expect(screen.queryByRole('complementary', { name: 'Request editors' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Request editors' }))
    await user.click(screen.getByRole('button', { name: 'Close request editors' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Request editors' })).toHaveFocus())
  })

  it('keeps the open sub-tab and the draft when entering and leaving', async () => {
    const user = userEvent.setup()
    await renderPanel()
    await user.click(fullScreenButton())

    await user.click(screen.getByRole('tab', { name: 'Headers' }))
    expect(useUIStore.getState().activeSubTab[TAB]).toBe('headers')
    await user.click(screen.getByRole('button', { name: 'Exit full screen' }))

    expect(screen.getByRole('tab', { name: 'Headers' })).toHaveAttribute('aria-selected', 'true')
    expect(useUIStore.getState().requestDrafts[TAB].url).toBe('https://example.com/live-test?page=1')
  })

  it('sends the request as edited in the side menu and shows the new response without leaving', async () => {
    const user = userEvent.setup()
    const seen: string[] = []
    server.use(
      http.get('https://example.com/live-test', ({ request }) => {
        const page = new URL(request.url).searchParams.get('page') ?? ''
        seen.push(page)
        return HttpResponse.json({ page })
      }),
    )
    await renderPanel()
    await user.click(fullScreenButton())
    await user.click(screen.getByRole('button', { name: 'Send request' }))
    await waitFor(() => expect(screen.getByLabelText('Response status code')).toHaveTextContent('200'))
    expect(seen).toEqual(['1'])

    const menu = screen.getByRole('complementary', { name: 'Request editors' })
    const valueInput = within(menu).getByDisplayValue('1') as HTMLInputElement
    expect(valueInput).toBeDefined()
    await user.clear(valueInput)
    await user.type(valueInput, '2')
    await user.click(screen.getByRole('button', { name: 'Send request' }))

    await waitFor(() => expect(seen).toEqual(['1', '2']))
    expect(isFullScreen()).toBe(true)
    expect(useUIStore.getState().requestDrafts[TAB].url).toBe('https://example.com/live-test?page=2')
    const region = screen.getByRole('region', { name: 'Response full screen' })
    await waitFor(() => expect(region.textContent).toMatch(/page.*2/))
  })

  it('sends with Ctrl+Enter from a side-menu input and stays in full screen', async () => {
    const user = userEvent.setup()
    const seen: string[] = []
    server.use(
      http.get('https://example.com/live-test', ({ request }) => {
        seen.push(new URL(request.url).searchParams.get('page') ?? '')
        return HttpResponse.json({ ok: true })
      }),
    )
    await renderPanel()
    await user.click(fullScreenButton())
    const menu = screen.getByRole('complementary', { name: 'Request editors' })
    const valueInput = within(menu).getByDisplayValue('1') as HTMLInputElement
    await user.click(valueInput)
    await user.keyboard('{Control>}{Enter}{/Control}')

    await waitFor(() => expect(seen).toEqual(['1']))
    expect(isFullScreen()).toBe(true)
  })

  it('still asks before a write Send at a production environment, and Esc then closes only the dialog', async () => {
    const projectId = mockProjects[0].id
    let dispatched = 0
    server.use(
      http.get(`${API}/projects/${projectId}/environments`, () =>
        HttpResponse.json({ data: [{ id: 'env-prod', project_id: projectId, name: 'prod-eu', is_active: true, created_at: '', updated_at: '' }] }),
      ),
      http.post('https://example.com/scratch', () => { dispatched += 1; return HttpResponse.json({ ok: true }) }),
    )
    seed('https://example.com/scratch', 'POST')
    useUIStore.setState({ selectedProjectId: projectId, activeEnvironmentId: 'env-prod' })
    const user = userEvent.setup()
    const { queryClient } = await renderPanel()
    await waitFor(() => expect(queryClient.getQueryData(environmentListQueryKey(projectId))).toBeDefined())
    await user.click(fullScreenButton())

    await user.click(screen.getByRole('button', { name: 'Send request' }))
    await screen.findByRole('dialog', { name: 'Send to a production environment?' })
    expect(dispatched).toBe(0)

    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Send to a production environment?' })).not.toBeInTheDocument())
    expect(isFullScreen()).toBe(true)
    expect(dispatched).toBe(0)

    // Sending again and confirming sends from full screen.
    await user.click(screen.getByRole('button', { name: 'Send request' }))
    const confirm = await screen.findByRole('dialog', { name: 'Send to a production environment?' })
    await user.click(within(confirm).getByRole('button', { name: 'Send to production' }))
    await waitFor(() => expect(dispatched).toBe(1))
    expect(isFullScreen()).toBe(true)
  })

  it('shows a failed Send inside the full-screen region', async () => {
    const user = userEvent.setup()
    server.use(http.get('https://example.com/live-test', () => HttpResponse.error()))
    await renderPanel()
    await user.click(fullScreenButton())

    await user.click(screen.getByRole('button', { name: 'Send request' }))

    const region = screen.getByRole('region', { name: 'Response full screen' })
    expect((await within(region).findAllByText(/request failed/i)).length).toBeGreaterThan(0)
    expect(within(region).queryByText('No response yet')).not.toBeInTheDocument()
    expect(isFullScreen()).toBe(true)
  })

  it('lays the side menu over the response in a narrow window, where the first Esc closes it and the second leaves', async () => {
    const original = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 800 })
    try {
      const user = userEvent.setup()
      await renderPanel()
      await user.click(fullScreenButton())
      expect(screen.getByRole('complementary', { name: 'Request editors' })).toHaveClass('absolute')

      await user.keyboard('{Escape}')
      expect(screen.queryByRole('complementary', { name: 'Request editors' })).not.toBeInTheDocument()
      expect(isFullScreen()).toBe(true)
      await waitFor(() => expect(screen.getByRole('button', { name: 'Request editors' })).toHaveFocus())

      await user.keyboard('{Escape}')
      expect(isFullScreen()).toBe(false)
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: original })
      act(() => { fireEvent(window, new Event('resize')) })
    }
  })

  it('cancels the cURL editor on Esc and stays in full screen, the side menu naming it', async () => {
    const user = userEvent.setup()
    await renderPanel()
    await user.click(fullScreenButton())
    await user.click(screen.getByRole('button', { name: 'cURL actions menu' }))
    await user.click(await screen.findByText('Edit as cURL'))
    const editor = await screen.findByRole('textbox', { name: 'Edit as cURL' })
    expect(screen.getByText(/being edited as cURL in the bar above/)).toBeInTheDocument()
    expect(screen.queryByRole('tablist', { name: 'Request sections' })).not.toBeInTheDocument()

    await user.click(editor)
    await user.keyboard('{Escape}')

    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Edit as cURL' })).not.toBeInTheDocument())
    expect(isFullScreen()).toBe(true)
  })

  it('does not show the full-screen controls of another tab', async () => {
    useUIStore.getState().setResponseFullScreen('some-other-tab', true)
    await renderPanel()
    expect(screen.queryByRole('region', { name: 'Response full screen' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Exit full screen' })).not.toBeInTheDocument()
  })
})
