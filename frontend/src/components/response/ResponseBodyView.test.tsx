import { describe, expect, it } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { ResponseBodyView } from './ResponseBodyView'

const LARGE_BODY = `{"data":"${'x'.repeat(300_001)}"}`

describe('ResponseBodyView', () => {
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

  it('falls back to a plain error block in Pretty mode when the body is not valid JSON', () => {
    renderWithProviders(<ResponseBodyView body="not json" bodyMode="pretty" />)
    expect(screen.getByText('Could not parse response as JSON')).toBeInTheDocument()
    expect(screen.getByText('not json')).toBeInTheDocument()
  })

  // ── Raw mode syntax coloring (this change) ────────────────────────────────

  it('colors strings, numbers, booleans, null, and keys the same as the Pretty tree', () => {
    const { container } = renderWithProviders(
      <ResponseBodyView body='{"name":"Alice","age":30,"active":true,"nickname":null}' bodyMode="raw" />,
    )
    expect(container.querySelector('.text-foreground')).toHaveTextContent('"name":')
    expect(container.querySelector('.text-green-700')).toHaveTextContent('"Alice"')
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

  // ── Search within body (2026-08-20 UX audit §21/§23) ──────────────────────

  describe('search', () => {
    const BODY = '{"user":{"name":"Alice","email":"alice@example.com"},"count":3}'

    it('shows a search box in Pretty mode', () => {
      renderWithProviders(<ResponseBodyView body={BODY} bodyMode="pretty" />)
      expect(screen.getByLabelText('Search response body')).toBeInTheDocument()
    })

    it('does not show a search box in Raw mode', () => {
      renderWithProviders(<ResponseBodyView body={BODY} bodyMode="raw" />)
      expect(screen.queryByLabelText('Search response body')).not.toBeInTheDocument()
    })

    it('filters the tree as the user types', async () => {
      const user = userEvent.setup()
      renderWithProviders(<ResponseBodyView body={BODY} bodyMode="pretty" />)

      await user.type(screen.getByLabelText('Search response body'), 'alice')

      expect(screen.getByText('email:')).toBeInTheDocument()
      expect(screen.queryByText('count:')).not.toBeInTheDocument()
    })

    it('shows a "no matches" message instead of an empty tree when nothing matches', async () => {
      const user = userEvent.setup()
      renderWithProviders(<ResponseBodyView body={BODY} bodyMode="pretty" />)

      await user.type(screen.getByLabelText('Search response body'), 'zzzznomatch')

      expect(screen.getByText('No matches for “zzzznomatch”.')).toBeInTheDocument()
      expect(screen.queryByLabelText('Response tree')).not.toBeInTheDocument()
    })

    it('clears the query and restores the full tree', async () => {
      const user = userEvent.setup()
      renderWithProviders(<ResponseBodyView body={BODY} bodyMode="pretty" />)

      await user.type(screen.getByLabelText('Search response body'), 'alice')
      expect(screen.queryByText('count:')).not.toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Clear search' }))

      expect(screen.getByLabelText('Search response body')).toHaveValue('')
      expect(screen.getByText('count:')).toBeInTheDocument()
    })
  })
})
