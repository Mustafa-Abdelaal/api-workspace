import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useResponseViewState } from '@/stores/responseViewStateStore'
import { ResponseBodyView, type BodyMode } from './ResponseBodyView'

const LARGE_BODY = `{"data":"${'x'.repeat(300_001)}"}`

describe('ResponseBodyView', () => {
  it('shows the exact digits of a whole number past 2^53 in the tree', () => {
    renderWithProviders(<ResponseBodyView body='{"id":9007199254740993,"note":"9007199254740993"}' bodyMode="pretty" />)
    const tree = screen.getByLabelText('Response tree')
    expect(tree).toHaveTextContent('"id":9007199254740993,')
    expect(tree).toHaveTextContent('"note":"9007199254740993"')
  })

  it('copies the exact digits of a whole number past 2^53', async () => {
    const user = userEvent.setup()
    // After userEvent.setup(), which puts its own clipboard stub in place.
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    renderWithProviders(<ResponseBodyView body='{"id":-9007199254740993}' bodyMode="pretty" />)
    await user.hover(screen.getByText('-9007199254740993').closest('[role="treeitem"]')!)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Copy value' })) })
    expect(writeText).toHaveBeenCalledWith('-9007199254740993')
  })

  // ── Empty state ──────────────────────────────────────────────────────────

  it('shows the empty-response placeholder when body is empty, regardless of mode', () => {
    renderWithProviders(<ResponseBodyView body="" bodyMode="raw" />)
    expect(screen.getByText('(empty response)')).toBeInTheDocument()
  })

  // ── Pretty mode (existing tree behavior, unaffected by this change) ───────

  it('renders a JSON tree in Pretty mode for valid JSON', () => {
    renderWithProviders(<ResponseBodyView body='{"name":"Alice"}' bodyMode="pretty" />)
    expect(screen.getByLabelText('Response tree')).toBeInTheDocument()
  })

  it('warns in Pretty mode when the server claims JSON but the body does not parse', () => {
    renderWithProviders(
      <ResponseBodyView body="not json" bodyMode="pretty" contentType="application/json; charset=utf-8" />,
    )
    expect(screen.getByText('Could not parse response as JSON')).toHaveClass('text-yellow-700')
    expect(screen.getByText('not json')).toBeInTheDocument()
  })

  it('labels an HTML body by its Content-Type instead of warning about JSON', () => {
    renderWithProviders(
      <ResponseBodyView body="<html>Method Not Allowed</html>" bodyMode="pretty" contentType="text/html; charset=UTF-8" />,
    )
    expect(screen.getByText('HTML response · text/html')).toHaveClass('text-muted-foreground')
    expect(screen.queryByText('Could not parse response as JSON')).not.toBeInTheDocument()
    expect(screen.getByText('<html>Method Not Allowed</html>')).toBeInTheDocument()
  })

  it.each([
    ['text/plain', 'Plain text response · text/plain'],
    ['application/xml', 'XML response · application/xml'],
    ['application/octet-stream', 'Not a JSON response · application/octet-stream'],
    [null, 'Not a JSON response · no Content-Type header'],
  ])('labels a non-JSON body with Content-Type %s without a warning', (contentType, label) => {
    renderWithProviders(<ResponseBodyView body="plain words" bodyMode="pretty" contentType={contentType} />)
    expect(screen.getByText(label)).toHaveClass('text-muted-foreground')
  })

  // ── Raw mode syntax coloring (this change) ────────────────────────────────

  it('colors strings, numbers, booleans, null, and keys the same as the Pretty tree', () => {
    const { container } = renderWithProviders(
      <ResponseBodyView body='{"name":"Alice","age":30,"active":true,"nickname":null}' bodyMode="raw" />,
    )
    expect(container.querySelector('.text-foreground')).toHaveTextContent('"name":')
    expect(container.querySelector('.text-green-800')).toHaveTextContent('"Alice"')
    expect(container.querySelector('.text-blue-700')).toHaveTextContent('30')
    expect(container.querySelector('.text-yellow-700')).toHaveTextContent('true')
    expect(container.querySelector('.text-muted-foreground')).toHaveTextContent('null')
  })

  it('preserves the exact raw text content — highlighting only wraps it in spans', () => {
    const body = '{\n  "name": "Alice"\n}'
    const { container } = renderWithProviders(<ResponseBodyView body={body} bodyMode="raw" />)
    expect(container.querySelector('pre')?.textContent).toBe(body)
  })

  it('renders raw non-JSON bodies as plain unstyled text, unchanged from before', () => {
    const { container } = renderWithProviders(
      <ResponseBodyView body="<html>not json</html>" bodyMode="raw" />,
    )
    expect(screen.getByText('<html>not json</html>')).toBeInTheDocument()
    expect(container.querySelector('.text-green-400')).not.toBeInTheDocument()
  })

  // ── Large-body size guard (P2-10) ─────────────────────────────────────────

  it('gates rendering behind an opt-in for a response over the size threshold', () => {
    renderWithProviders(<ResponseBodyView body={LARGE_BODY} bodyMode="pretty" />)
    expect(screen.getByText(/rendering it fully may be slow/)).toBeInTheDocument()
    expect(screen.queryByLabelText('Response tree')).not.toBeInTheDocument()
  })

  it('renders the full body once the user opts in via "Show full response anyway"', async () => {
    renderWithProviders(<ResponseBodyView body={LARGE_BODY} bodyMode="pretty" />)
    await userEvent.click(screen.getByText('Show full response anyway'))
    expect(screen.getByLabelText('Response tree')).toBeInTheDocument()
  })

  it('does not gate a body under the size threshold', () => {
    renderWithProviders(<ResponseBodyView body='{"name":"Alice"}' bodyMode="pretty" />)
    expect(screen.queryByText(/rendering it fully may be slow/)).not.toBeInTheDocument()
  })

  // ── Open-all limit (U3) ───────────────────────────────────────────────────

  it('opens every nested item for a body under the open-all limit', () => {
    const body = JSON.stringify({ data: Array.from({ length: 500 }, (_, i) => ({ id: i })) })
    const { container } = renderWithProviders(<ResponseBodyView body={body} bodyMode="pretty" />)
    const idKeys = Array.from(container.querySelectorAll('span')).filter((el) => el.textContent === '"id":')
    expect(idKeys).toHaveLength(500)
    expect(container.querySelectorAll('button[aria-label^="Collapse data["]')).toHaveLength(500)
  })

  it('opens only two levels for a 100 KB–300 KB body and collapses the items', () => {
    const body = JSON.stringify(
      { data: Array.from({ length: 500 }, (_, i) => ({ id: i, note: 'x'.repeat(250) })) },
    )
    const byteSize = new TextEncoder().encode(body).length
    expect(byteSize).toBeGreaterThanOrEqual(100_000)
    expect(byteSize).toBeLessThanOrEqual(300_000)

    renderWithProviders(<ResponseBodyView body={body} bodyMode="pretty" />)
    expect(screen.getAllByRole('button', { name: /^Expand data\[/ })).toHaveLength(500)
    expect(screen.queryByText((_, el) => el?.textContent === '"id":')).not.toBeInTheDocument()
  })

  // ── Search within body (2026-08-20 UX audit §21/§23) ──────────────────────

  describe('search', () => {
    const BODY = '{"user":{"name":"Alice","email":"alice@example.com"},"count":3}'

    it('shows no search box until the viewer opens it', () => {
      const { rerender } = renderWithProviders(<ResponseBodyView body={BODY} bodyMode="pretty" />)
      expect(screen.queryByLabelText('Search response body')).not.toBeInTheDocument()
      rerender(<ResponseBodyView body={BODY} bodyMode="pretty" searchOpen />)
      expect(screen.getByLabelText('Search response body')).toHaveFocus()
    })

    it('shows the search box in Raw mode', () => {
      renderWithProviders(<ResponseBodyView body={BODY} bodyMode="raw" searchOpen />)
      expect(screen.getByLabelText('Search response body')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Only matches' })).not.toBeInTheDocument()
    })

    it('filters the tree as the user types', async () => {
      const user = userEvent.setup()
      renderWithProviders(<ResponseBodyView body={BODY} bodyMode="pretty" searchOpen />)

      await user.click(screen.getByRole('button', { name: 'Only matches' }))
      await user.type(screen.getByLabelText('Search response body'), 'alice')

      expect(screen.getByText((_, el) => el?.textContent === '"email":')).toBeInTheDocument()
      expect(screen.queryByText((_, el) => el?.textContent === '"count":')).not.toBeInTheDocument()
    })

    it('shows a "no matches" message instead of an empty tree when nothing matches', async () => {
      const user = userEvent.setup()
      renderWithProviders(<ResponseBodyView body={BODY} bodyMode="pretty" searchOpen />)

      await user.click(screen.getByRole('button', { name: 'Only matches' }))
      await user.type(screen.getByLabelText('Search response body'), 'zzzznomatch')

      expect(screen.getByText('No matches for “zzzznomatch”.')).toBeInTheDocument()
      expect(screen.queryByLabelText('Response tree')).not.toBeInTheDocument()
    })

    it('parses the body once, not again on every keystroke', async () => {
      const user = userEvent.setup()
      const parseSpy = vi.spyOn(JSON, 'parse')
      try {
        renderWithProviders(<ResponseBodyView body={BODY} bodyMode="pretty" searchOpen />)
        await user.click(screen.getByRole('button', { name: 'Only matches' }))
        const parsesOfBody = () => parseSpy.mock.calls.filter(([text]) => text === BODY).length
        expect(parsesOfBody()).toBe(1)

        await user.type(screen.getByLabelText('Search response body'), 'alice')

        expect(screen.queryByText('count:')).not.toBeInTheDocument()
        expect(parsesOfBody()).toBe(1)
      } finally {
        parseSpy.mockRestore()
      }
    })

    it('Esc closes the box, clears the filter and restores the full tree', async () => {
      const user = userEvent.setup()
      const onSearchClose = vi.fn()
      renderWithProviders(<ResponseBodyView body={BODY} bodyMode="pretty" searchOpen onSearchClose={onSearchClose} />)

      await user.click(screen.getByRole('button', { name: 'Only matches' }))
      await user.type(screen.getByLabelText('Search response body'), 'alice')
      expect(screen.queryByText((_, el) => el?.textContent === '"count":')).not.toBeInTheDocument()

      await user.keyboard('{Escape}')

      expect(onSearchClose).toHaveBeenCalledTimes(1)
      expect(screen.getByLabelText('Search response body')).toHaveValue('')
      expect(screen.getByText((_, el) => el?.textContent === '"count":')).toBeInTheDocument()
    })

    it('the close button closes the box too', async () => {
      const user = userEvent.setup()
      const onSearchClose = vi.fn()
      renderWithProviders(<ResponseBodyView body={BODY} bodyMode="pretty" searchOpen onSearchClose={onSearchClose} />)
      await user.click(screen.getByRole('button', { name: 'Close search' }))
      expect(onSearchClose).toHaveBeenCalledTimes(1)
    })

    it('Only matches resets when the search is reopened', async () => {
      const user = userEvent.setup()
      const { rerender } = renderWithProviders(<ResponseBodyView body={BODY} bodyMode="pretty" searchOpen />)
      await user.type(screen.getByLabelText('Search response body'), 'alice')
      await user.click(screen.getByRole('button', { name: 'Only matches' }))
      expect(screen.getByRole('button', { name: 'Only matches' })).toHaveAttribute('aria-pressed', 'true')

      await user.click(screen.getByRole('button', { name: 'Close search' }))

      rerender(<ResponseBodyView body={BODY} bodyMode="pretty" searchOpen={false} />)
      rerender(<ResponseBodyView body={BODY} bodyMode="pretty" searchOpen />)

      expect(screen.getByRole('button', { name: 'Only matches' })).toHaveAttribute('aria-pressed', 'false')
      await user.type(screen.getByLabelText('Search response body'), 'alice')
      expect(screen.getByText((_, el) => el?.textContent === '"count":')).toBeInTheDocument()
    })

    it('search keeps the tree and counts', async () => {
      const user = userEvent.setup()
      renderWithProviders(<ResponseBodyView body={BODY} bodyMode="pretty" searchOpen />)

      await user.type(screen.getByLabelText('Search response body'), 'alice')

      expect(screen.getByText((_, el) => el?.textContent === '"count":')).toBeInTheDocument()
      expect(screen.getByText('1 of 2')).toBeInTheDocument()
      const toggle = screen.getByRole('button', { name: 'Only matches' })
      expect(toggle).toHaveAttribute('aria-pressed', 'false')
    })

    it('next and previous move the current match', async () => {
      const user = userEvent.setup()
      renderWithProviders(<ResponseBodyView body={BODY} bodyMode="pretty" searchOpen />)

      await user.type(screen.getByLabelText('Search response body'), 'alice')
      expect(screen.getByText('1 of 2')).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Next match' }))
      expect(screen.getByText('2 of 2')).toBeInTheDocument()
      const marks = document.querySelectorAll('mark')
      expect(marks[1]).toHaveAttribute('data-current', 'true')

      await user.keyboard('{Shift>}{Enter}{/Shift}')
      expect(screen.getByText('1 of 2')).toBeInTheDocument()
      expect(marks[0]).toHaveAttribute('data-current', 'true')

      await user.click(screen.getByRole('button', { name: 'Next match' }))
      expect(screen.getByText('2 of 2')).toBeInTheDocument()
      await user.keyboard('{Enter}')
      expect(screen.getByText('1 of 2')).toBeInTheDocument()
    })

    it('Only matches hides the rest', async () => {
      const user = userEvent.setup()
      renderWithProviders(<ResponseBodyView body={BODY} bodyMode="pretty" searchOpen />)

      await user.type(screen.getByLabelText('Search response body'), 'alice')
      await user.click(screen.getByRole('button', { name: 'Only matches' }))

      expect(screen.queryByText((_, el) => el?.textContent === '"count":')).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Only matches' })).toHaveAttribute('aria-pressed', 'true')
    })

    it('Raw search marks every occurrence', async () => {
      const user = userEvent.setup()
      const body = '{"msg":"alice alice"}'
      const { container } = renderWithProviders(<ResponseBodyView body={body} bodyMode="raw" searchOpen />)

      await user.type(screen.getByLabelText('Search response body'), 'alice')

      expect(screen.getByText('1 of 2')).toBeInTheDocument()
      expect(container.querySelector('pre')?.textContent).toBe(body)
    })

    it('no match keeps the tree', async () => {
      const user = userEvent.setup()
      renderWithProviders(<ResponseBodyView body={BODY} bodyMode="pretty" searchOpen />)

      await user.type(screen.getByLabelText('Search response body'), 'zzzznomatch')

      expect(screen.getByText('No matches')).toBeInTheDocument()
      expect(screen.getByLabelText('Response tree')).toBeInTheDocument()
    })

    it('previous and next are disabled with no match', async () => {
      const user = userEvent.setup()
      renderWithProviders(<ResponseBodyView body={BODY} bodyMode="pretty" searchOpen />)

      await user.type(screen.getByLabelText('Search response body'), 'zzzznomatch')

      expect(screen.getByRole('button', { name: 'Previous match' })).toBeDisabled()
      expect(screen.getByRole('button', { name: 'Next match' })).toBeDisabled()
    })
  })

  // ── Response area fills space (U1) ───────────────────────────────────────────

  it('raw body fills the area — pre has flex-1 min-h-24 overflow-auto and not max-h-72', () => {
    const { container } = renderWithProviders(
      <ResponseBodyView body='{"hello":"world"}' bodyMode="raw" />,
    )
    const pre = container.querySelector('pre')
    expect(pre).toHaveClass('flex-1')
    expect(pre).toHaveClass('min-h-24')
    expect(pre).not.toHaveClass('min-h-0')
    expect(pre).toHaveClass('overflow-auto')
    expect(pre).not.toHaveClass('max-h-72')
  })

  it('response tree fills the area — Response tree box has flex-1 min-h-0 overflow-auto and not max-h-72, and its wrapper has min-h-24', () => {
    const { container } = renderWithProviders(
      <ResponseBodyView body='{"hello":"world"}' bodyMode="pretty" />,
    )
    const treeBox = container.querySelector('[aria-label="Response tree"]')
    expect(treeBox).toHaveClass('flex-1')
    expect(treeBox).toHaveClass('min-h-0')
    expect(treeBox).toHaveClass('overflow-auto')
    expect(treeBox).not.toHaveClass('max-h-72')
    const wrapper = treeBox?.parentElement ?? null
    expect(wrapper).toHaveClass('flex-1')
    expect(wrapper).toHaveClass('min-h-24')
  })

  it('non-JSON body fills the area — Pretty mode on HTML text, pre has flex-1 min-h-0 overflow-auto and not max-h-72, and its wrapper has min-h-24', () => {
    const { container } = renderWithProviders(
      <ResponseBodyView body="<html>not json</html>" bodyMode="pretty" contentType="text/html" />,
    )
    const pre = container.querySelector('pre')
    expect(pre).toHaveClass('flex-1')
    expect(pre).toHaveClass('min-h-0')
    expect(pre).toHaveClass('overflow-auto')
    expect(pre).not.toHaveClass('max-h-72')
    const label = screen.getByText('HTML response · text/html')
    const wrapper = label.closest('.flex-1')
    expect(wrapper).toHaveClass('min-h-24')
  })

  // ── Coming back to a tab keeps your place ─────────────────────────────────

  describe('keeps your place', () => {
    // The store module may have been loaded by an earlier file in this worker, so the shared reset can miss it.
    beforeEach(() => useResponseViewState.setState({ entries: {} }))
    const BODY = JSON.stringify({ items: { a: 1, b: 2 }, c: 3 })
    const responseA = { id: 'a' }
    const responseB = { id: 'b' }
    const view = (response: object, bodyMode: BodyMode = 'pretty', tabId = 'tab-1') => (
      <ResponseBodyView body={BODY} bodyMode={bodyMode} viewState={{ tabId, response }} />
    )

    it('puts the scroll position back when the tab is revisited with the same response', () => {
      const first = renderWithProviders(view(responseA))
      const box = screen.getByLabelText('Response tree')
      box.scrollTop = 300
      fireEvent.scroll(box)
      expect(useResponseViewState.getState().get('tab-1', responseA)?.scrollTop).toBe(300)
      first.unmount()
      renderWithProviders(view(responseA))
      expect(screen.getByLabelText('Response tree').scrollTop).toBe(300)
    })

    it('puts the scroll position of a Raw body back too', () => {
      const first = renderWithProviders(view(responseA, 'raw'))
      const pre = first.container.querySelector('pre') as HTMLElement
      pre.scrollTop = 120
      fireEvent.scroll(pre)
      first.unmount()
      const second = renderWithProviders(view(responseA, 'raw'))
      expect((second.container.querySelector('pre') as HTMLElement).scrollTop).toBe(120)
    })

    it('starts at the top for a new response, in the same tab', () => {
      const { rerender } = renderWithProviders(view(responseA))
      const box = screen.getByLabelText('Response tree')
      box.scrollTop = 300
      fireEvent.scroll(box)
      rerender(view(responseB))
      expect(screen.getByLabelText('Response tree').scrollTop).toBe(0)
      expect(useResponseViewState.getState().get('tab-1', responseB)).toBeUndefined()
    })

    it('keeps each tab apart', () => {
      const first = renderWithProviders(view(responseA, 'pretty', 'tab-1'))
      const box = screen.getByLabelText('Response tree')
      box.scrollTop = 300
      fireEvent.scroll(box)
      first.unmount()
      renderWithProviders(view(responseB, 'pretty', 'tab-2'))
      expect(screen.getByLabelText('Response tree').scrollTop).toBe(0)
    })

    it('reopens the nodes the reader folded, and starts open again for a new response', async () => {
      const user = userEvent.setup()
      const first = renderWithProviders(view(responseA))
      await user.click(screen.getByRole('button', { name: 'Collapse items' }))
      first.unmount()
      const second = renderWithProviders(view(responseA))
      expect(screen.getByRole('button', { name: /^Expand items/ })).toBeInTheDocument()
      second.unmount()
      renderWithProviders(view(responseB))
      expect(screen.getByRole('button', { name: 'Collapse items' })).toBeInTheDocument()
    })

    it('remembers nothing when the view has no tab', () => {
      const first = renderWithProviders(<ResponseBodyView body={BODY} bodyMode="pretty" />)
      const box = screen.getByLabelText('Response tree')
      box.scrollTop = 300
      fireEvent.scroll(box)
      first.unmount()
      expect(useResponseViewState.getState().entries).toEqual({})
    })
  })
})
