import { beforeEach, describe, expect, it } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import type { WorkspaceTab } from '@/lib/store'
import { resetExecutionStore } from '@/stores/executionStore'
import { mockUser, mockEndpoints, mockProjects } from '@/test/handlers'
import { RequestPanel } from '../RequestPanel'

const projectId = mockProjects[0].id
const ep = mockEndpoints[0] // GET /users
const tab: WorkspaceTab = { type: 'endpoint', id: ep.id, endpointId: ep.id, projectId }

function seed(url = 'https://example.com/live-test?page=1') {
  useUIStore.setState({
    requestDrafts: { [ep.id]: { method: 'GET', url, headers: [], body: '' } },
    queryParamDrafts: { [ep.id]: url.includes('?') ? [{ key: 'page', value: '1', enabled: true }] : [] },
    activeSubTab: { [ep.id]: 'params' },
  })
}

async function renderPanel() {
  const view = renderWithProviders(<RequestPanel canEdit tab={tab} />)
  await screen.findByRole('combobox', { name: 'HTTP method' })
  return view
}

const fullScreenButton = () => screen.getByRole('button', { name: /^(Exit full screen|Full screen)$/ })
const isFullScreen = () => useUIStore.getState().responseFullScreen[ep.id] === true

describe('Full-screen response', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetUIStore()
    resetExecutionStore()
    localStorage.setItem('auth-storage', JSON.stringify({ state: { token: 'valid-token', user: mockUser } }))
    seed()
  })

  it('opens a labelled region, moves focus into it and offers the way out', async () => {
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
    // The slim bar keeps the method, the address and Send.
    expect(within(region).getByRole('combobox', { name: 'HTTP method' })).toBeInTheDocument()
    expect(within(region).getByRole('button', { name: 'Send request' })).toBeInTheDocument()
  })

  it('shows the request editors once, in the side menu', async () => {
    const user = userEvent.setup()
    await renderPanel()
    expect(screen.getAllByRole('tablist', { name: 'Request sections' })).toHaveLength(1)

    await user.click(fullScreenButton())

    const menu = screen.getByRole('complementary', { name: 'Request editors' })
    const strips = screen.getAllByRole('tablist', { name: 'Request sections' })
    expect(strips).toHaveLength(1)
    expect(menu).toContainElement(strips[0])
    // The Run view's row is not duplicated by an unmounted-but-visible second editor.
    expect(screen.getAllByDisplayValue('page')).toHaveLength(1)
  })

  it('shows the empty state while nothing has been sent', async () => {
    const user = userEvent.setup()
    await renderPanel()
    await user.click(fullScreenButton())
    expect(screen.getByText('No response yet')).toBeInTheDocument()
  })

  it('leaves with the same button and puts focus back on it', async () => {
    const user = userEvent.setup()
    await renderPanel()
    await user.click(fullScreenButton())

    await user.click(screen.getByRole('button', { name: 'Exit full screen' }))

    expect(isFullScreen()).toBe(false)
    expect(screen.queryByRole('region', { name: 'Response full screen' })).not.toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Full screen' })).toHaveFocus())
    // The Run view has its editors back, still once.
    expect(screen.getAllByRole('tablist', { name: 'Request sections' })).toHaveLength(1)
    expect(screen.queryByRole('complementary', { name: 'Request editors' })).not.toBeInTheDocument()
  })

  it('leaves on Esc and puts focus back on the button', async () => {
    const user = userEvent.setup()
    await renderPanel()
    await user.click(fullScreenButton())

    await user.keyboard('{Escape}')

    expect(isFullScreen()).toBe(false)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Full screen' })).toHaveFocus())
  })

  it('ignores Esc while a dialog or menu is open, and when an Esc was already used', async () => {
    const user = userEvent.setup()
    await renderPanel()
    await user.click(fullScreenButton())

    const dialog = document.createElement('div')
    dialog.setAttribute('role', 'dialog')
    document.body.appendChild(dialog)
    await user.keyboard('{Escape}')
    expect(isFullScreen()).toBe(true)
    dialog.remove()

    // A suggestion list or an inline editor that closes on Esc calls preventDefault first.
    const input = screen.getByRole('combobox', { name: 'Request URL' })
    input.addEventListener('keydown', (e) => e.preventDefault())
    await user.click(input)
    await user.keyboard('{Escape}')
    expect(isFullScreen()).toBe(true)
  })

  it('leaves focus alone when Esc is pressed in a field of an open dialog: the dialog owns it', async () => {
    const user = userEvent.setup()
    await renderPanel()
    await user.click(fullScreenButton())
    const region = screen.getByRole('region', { name: 'Response full screen' })

    const dialog = document.createElement('div')
    dialog.setAttribute('role', 'dialog')
    const field = document.createElement('input')
    field.setAttribute('aria-label', 'Example name')
    dialog.appendChild(field)
    document.body.appendChild(dialog)
    field.focus()
    await user.keyboard('{Escape}')

    // Not pulled out to the region behind the dialog, and full screen is not left.
    expect(field).toHaveFocus()
    expect(region).not.toHaveFocus()
    expect(isFullScreen()).toBe(true)
    dialog.remove()
  })

  it('leaves on Esc from a checkbox or radio, but only leaves the field from a text input', async () => {
    const user = userEvent.setup()
    await renderPanel()
    await user.click(fullScreenButton())
    const region = screen.getByRole('region', { name: 'Response full screen' })

    const text = document.createElement('input')
    text.type = 'text'
    region.appendChild(text)
    text.focus()
    await user.keyboard('{Escape}')
    expect(isFullScreen()).toBe(true)
    expect(region).toHaveFocus()

    for (const type of ['checkbox', 'radio']) {
      const control = document.createElement('input')
      control.type = type
      region.appendChild(control)
      control.focus()
      await user.keyboard('{Escape}')
      expect(isFullScreen(), type).toBe(false)
      await user.click(fullScreenButton())
    }
    text.remove()
  })

  it('keeps the side menu open or closed across leaving and entering again', async () => {
    const user = userEvent.setup()
    await renderPanel()
    await user.click(fullScreenButton())

    const toggle = screen.getByRole('button', { name: 'Request editors' })
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await user.click(toggle)
    expect(screen.queryByRole('complementary', { name: 'Request editors' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Request editors' })).toHaveAttribute('aria-expanded', 'false')
    expect(useUIStore.getState().responseSideMenuOpen).toBe(false)

    await user.click(screen.getByRole('button', { name: 'Exit full screen' }))
    await user.click(fullScreenButton())
    expect(screen.queryByRole('complementary', { name: 'Request editors' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Request editors' }))
    expect(screen.getByRole('complementary', { name: 'Request editors' })).toBeInTheDocument()
    // The close button inside the menu does the same.
    await user.click(screen.getByRole('button', { name: 'Close request editors' }))
    expect(useUIStore.getState().responseSideMenuOpen).toBe(false)
    // The X unmounted with the menu, so focus lands on the toggle instead of dropping to the page.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Request editors' })).toHaveFocus())
  })

  it('keeps the open sub-tab and the draft when entering and leaving', async () => {
    const user = userEvent.setup()
    await renderPanel()
    await user.click(fullScreenButton())

    await user.click(screen.getByRole('tab', { name: 'Headers' }))
    expect(useUIStore.getState().activeSubTab[ep.id]).toBe('headers')
    await user.click(screen.getByRole('button', { name: 'Exit full screen' }))

    expect(screen.getByRole('tab', { name: 'Headers' })).toHaveAttribute('aria-selected', 'true')
    expect(useUIStore.getState().requestDrafts[ep.id].url).toBe('https://example.com/live-test?page=1')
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
    const valueInput = within(menu).getAllByRole('combobox').find((el) => (el as HTMLInputElement).value === '1') as HTMLInputElement
    expect(valueInput).toBeDefined()
    await user.clear(valueInput)
    await user.type(valueInput, '2')
    await user.click(screen.getByRole('button', { name: 'Send request' }))

    await waitFor(() => expect(seen).toEqual(['1', '2']))
    expect(isFullScreen()).toBe(true)
    const region = screen.getByRole('region', { name: 'Response full screen' })
    await waitFor(() => expect(region.textContent).toMatch(/page.*2/))
  })

  it('opens the side menu when a Send note links to an editor tab', async () => {
    const user = userEvent.setup()
    seed('https://example.com/:id')
    await renderPanel()
    await user.click(fullScreenButton())
    await user.click(screen.getByRole('button', { name: 'Request editors' }))
    expect(useUIStore.getState().responseSideMenuOpen).toBe(false)

    await user.click(screen.getByRole('button', { name: 'Send request' }))
    const link = await screen.findByRole('button', { name: ':id' })
    await user.click(link)

    expect(useUIStore.getState().responseSideMenuOpen).toBe(true)
    expect(screen.getByRole('complementary', { name: 'Request editors' })).toBeInTheDocument()
  })

  it('lays the side menu over the response in a narrow window', async () => {
    const original = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 800 })
    try {
      const user = userEvent.setup()
      await renderPanel()
      await user.click(fullScreenButton())
      expect(screen.getByRole('complementary', { name: 'Request editors' })).toHaveClass('absolute')
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: original })
      act(() => { fireEvent(window, new Event('resize')) })
    }
  })

  it('shows an address edited while the side menu was closed in Params, and keeps it when a row changes', async () => {
    const user = userEvent.setup()
    useUIStore.setState({
      queryParamDrafts: { [ep.id]: [{ key: 'page', value: '1', enabled: true }, { key: 'debug', value: '1', enabled: false }] },
    })
    await renderPanel()
    await user.click(fullScreenButton())
    await user.click(screen.getByRole('button', { name: 'Request editors' }))
    expect(screen.queryByRole('complementary', { name: 'Request editors' })).not.toBeInTheDocument()

    // The slim bar's address, changed while Params is not mounted.
    act(() => { useUIStore.getState().setDraftUrl(ep.id, 'https://example.com/live-test?page=2&sort=name') })
    await user.click(screen.getByRole('button', { name: 'Request editors' }))

    const menu = screen.getByRole('complementary', { name: 'Request editors' })
    expect(within(menu).getByDisplayValue('2')).toBeInTheDocument()
    expect(within(menu).getByDisplayValue('sort')).toBeInTheDocument()
    expect(within(menu).queryByDisplayValue('1')).toBeInTheDocument() // the disabled debug row is kept
    expect(useUIStore.getState().queryParamDrafts[ep.id]).toEqual([
      { key: 'page', value: '2', enabled: true },
      { key: 'sort', value: 'name', enabled: true },
      { key: 'debug', value: '1', enabled: false },
    ])

    const nameInput = within(menu).getByDisplayValue('name')
    await user.type(nameInput, 'x')
    expect(useUIStore.getState().requestDrafts[ep.id].url).toBe('https://example.com/live-test?page=2&sort=namex')
  })

  it('moves focus to the Request editors button when the menu is closed with Esc in a narrow window', async () => {
    const original = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 800 })
    try {
      const user = userEvent.setup()
      await renderPanel()
      await user.click(fullScreenButton())
      expect(screen.getByRole('complementary', { name: 'Request editors' })).toBeInTheDocument()

      // The first Esc closes the overlay lying over the response, the second leaves full screen.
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

  it('leaves full screen on the first Esc in a wide window even with the side menu open', async () => {
    const user = userEvent.setup()
    await renderPanel()
    await user.click(fullScreenButton())
    expect(screen.getByRole('complementary', { name: 'Request editors' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(isFullScreen()).toBe(false)
  })

  it('cancels the cURL editor on Esc and stays in full screen', async () => {
    const user = userEvent.setup()
    await renderPanel()
    await user.click(fullScreenButton())
    await user.click(screen.getByRole('button', { name: 'cURL actions menu' }))
    await user.click(await screen.findByText('Edit as cURL'))
    const editor = await screen.findByRole('textbox', { name: 'Edit as cURL' })
    expect(screen.getByText(/being edited as cURL in the bar above/)).toBeInTheDocument()

    await user.click(editor)
    await user.keyboard('{Escape}')

    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Edit as cURL' })).not.toBeInTheDocument())
    expect(isFullScreen()).toBe(true)
    expect(screen.getByRole('region', { name: 'Response full screen' })).toBeInTheDocument()
  })

  it('closes the cURL preview on Esc and stays in full screen', async () => {
    const user = userEvent.setup()
    await renderPanel()
    await user.click(fullScreenButton())
    await user.click(screen.getByRole('button', { name: 'cURL actions menu' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Show preview' }))
    await screen.findByRole('region', { name: 'Request body, readable' }).catch(() => undefined)

    await user.keyboard('{Escape}')

    expect(isFullScreen()).toBe(true)
  })

  it('sends with Ctrl+Enter from full screen', async () => {
    const user = userEvent.setup()
    let sent = 0
    server.use(http.get('https://example.com/live-test', () => {
      sent += 1
      return HttpResponse.json({ ok: true })
    }))
    await renderPanel()
    await user.click(fullScreenButton())

    await user.click(screen.getByRole('combobox', { name: 'Request URL' }))
    await user.keyboard('{Control>}{Enter}{/Control}')

    await waitFor(() => expect(sent).toBe(1))
    await waitFor(() => expect(screen.getByLabelText('Response status code')).toHaveTextContent('200'))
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

  it('does not show the full-screen controls of another tab', async () => {
    useUIStore.getState().setResponseFullScreen('some-other-tab', true)
    await renderPanel()
    expect(screen.queryByRole('region', { name: 'Response full screen' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Exit full screen' })).not.toBeInTheDocument()
  })
})
