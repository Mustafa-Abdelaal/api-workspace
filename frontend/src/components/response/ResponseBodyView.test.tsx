import { describe, expect, it } from 'vitest'
import { screen } from '@testing-library/react'
import { renderWithProviders } from '@/test/renderWithProviders'
import { ResponseBodyView } from './ResponseBodyView'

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
    expect(container.querySelector('.text-green-400')).toHaveTextContent('"Alice"')
    expect(container.querySelector('.text-blue-400')).toHaveTextContent('30')
    expect(container.querySelector('.text-yellow-400')).toHaveTextContent('true')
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
})
