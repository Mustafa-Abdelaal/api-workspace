import { beforeEach, describe, expect, it } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { SkipToRequest } from './SkipToRequest'

function Areas({ hideResponse = false }: { hideResponse?: boolean }) {
  return (
    <>
      <SkipToRequest />
      <div data-focus-area="sidebar">
        <button type="button">sidebar btn</button>
      </div>
      <input aria-label="Request URL" />
      {!hideResponse && <div data-focus-area="response" tabIndex={-1}>response</div>}
    </>
  )
}

describe('SkipToRequest', () => {
  beforeEach(() => {
    window.location.hash = ''
  })

  it('renders a link with role link and name "Skip to request" as the first tab stop', async () => {
    const user = userEvent.setup()
    renderWithProviders(<SkipToRequest />)
    const link = screen.getByRole('link', { name: 'Skip to request' })
    expect(link).toBeInTheDocument()
    await user.tab()
    expect(link).toHaveFocus()
  })

  it('clicking the link focuses the Request URL input and does not change the hash', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <>
        <SkipToRequest />
        <input aria-label="Request URL" />
      </>,
    )
    const link = screen.getByRole('link', { name: 'Skip to request' })
    const input = screen.getByLabelText('Request URL')
    await user.click(link)
    expect(input).toHaveFocus()
    expect(window.location.hash).toBe('')
  })

  it('clicking the link falls back to the main area when there is no URL input', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <>
        <SkipToRequest />
        <div data-focus-area="main" tabIndex={-1}>main</div>
      </>,
    )
    const link = screen.getByRole('link', { name: 'Skip to request' })
    const main = screen.getByText('main')
    await user.click(link)
    expect(main).toHaveFocus()
  })

  it('Alt+Shift+J cycles sidebar -> request -> response -> sidebar', () => {
    renderWithProviders(<Areas />)
    const sidebarBtn = screen.getByText('sidebar btn')
    const urlInput = screen.getByLabelText('Request URL')
    const response = screen.getByText('response')
    sidebarBtn.focus()
    expect(fireEvent.keyDown(document, { key: 'J', code: 'KeyJ', altKey: true, shiftKey: true })).toBe(false)
    expect(urlInput).toHaveFocus()
    expect(fireEvent.keyDown(document, { key: 'J', code: 'KeyJ', altKey: true, shiftKey: true })).toBe(false)
    expect(response).toHaveFocus()
    expect(fireEvent.keyDown(document, { key: 'J', code: 'KeyJ', altKey: true, shiftKey: true })).toBe(false)
    expect(sidebarBtn).toHaveFocus()
  })

  it('from outside all areas the first press lands on the response', () => {
    renderWithProviders(
      <>
        <Areas />
        <button type="button">top bar</button>
      </>,
    )
    const topBar = screen.getByText('top bar')
    const response = screen.getByText('response')
    topBar.focus()
    expect(fireEvent.keyDown(document, { key: 'J', code: 'KeyJ', altKey: true, shiftKey: true })).toBe(false)
    expect(response).toHaveFocus()
  })

  it('skips an absent response area: request -> sidebar', () => {
    renderWithProviders(
      <>
        <Areas hideResponse />
        <button type="button">top bar</button>
      </>,
    )
    const topBar = screen.getByText('top bar')
    const sidebarBtn = screen.getByText('sidebar btn')
    topBar.focus()
    expect(fireEvent.keyDown(document, { key: 'J', code: 'KeyJ', altKey: true, shiftKey: true })).toBe(false)
    expect(sidebarBtn).toHaveFocus()
  })

  it('skips an area inside a hidden ancestor', () => {
    renderWithProviders(
      <>
        <SkipToRequest />
        <div data-focus-area="sidebar">
          <button type="button">sidebar btn</button>
        </div>
        <input aria-label="Request URL" />
        <div hidden>
          <div data-focus-area="response" tabIndex={-1}>response</div>
        </div>
      </>,
    )
    const sidebarBtn = screen.getByText('sidebar btn')
    const urlInput = screen.getByLabelText('Request URL')
    sidebarBtn.focus()
    // response is hidden, so sidebar -> request -> sidebar
    expect(fireEvent.keyDown(document, { key: 'J', code: 'KeyJ', altKey: true, shiftKey: true })).toBe(false)
    expect(urlInput).toHaveFocus()
    expect(fireEvent.keyDown(document, { key: 'J', code: 'KeyJ', altKey: true, shiftKey: true })).toBe(false)
    expect(sidebarBtn).toHaveFocus()
  })

  it('is ignored inside a dialog, with Ctrl held, and with a plain Alt+J', () => {
    renderWithProviders(
      <>
        <Areas />
        <div role="dialog">
          <button type="button">inside dialog</button>
        </div>
      </>,
    )
    const inside = screen.getByText('inside dialog')
    const sidebarBtn = screen.getByText('sidebar btn')
    sidebarBtn.focus()
    // dialog target
    inside.focus()
    expect(fireEvent.keyDown(inside, { key: 'J', code: 'KeyJ', altKey: true, shiftKey: true })).toBe(true)
    expect(inside).toHaveFocus()
    // Ctrl held
    inside.blur()
    sidebarBtn.focus()
    // move focus to url input? keep sidebar
    expect(fireEvent.keyDown(document, { key: 'J', code: 'KeyJ', altKey: true, shiftKey: true, ctrlKey: true })).toBe(true)
    expect(sidebarBtn).toHaveFocus()
    // plain Alt+J
    expect(fireEvent.keyDown(document, { key: 'J', code: 'KeyJ', altKey: true })).toBe(true)
    expect(sidebarBtn).toHaveFocus()
  })
})
