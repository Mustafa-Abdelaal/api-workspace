import { describe, expect, it, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { JsonBodyEditor } from './JsonBodyEditor'

describe('JsonBodyEditor', () => {
  // ── Happy path ────────────────────────────────────────────────────────────

  it('calls onChange with the new value when typed into', () => {
    const onChange = vi.fn()
    render(<JsonBodyEditor value="" onChange={onChange} isInvalid={false} />)
    fireEvent.change(screen.getByRole('textbox', { name: 'Request body' }), {
      target: { value: '{"a":1}' },
    })
    expect(onChange).toHaveBeenCalledWith('{"a":1}')
  })

  it('renders colored tokens for valid JSON via the shared highlighter', () => {
    const { container } = render(
      <JsonBodyEditor value='{"name":"Alice"}' onChange={vi.fn()} isInvalid={false} />,
    )
    expect(container.querySelector('pre .text-green-800')).toHaveTextContent('"Alice"')
    expect(container.querySelector('pre .text-foreground')).toHaveTextContent('"name":')
  })

  // ── Error handling ────────────────────────────────────────────────────────

  it('stays editable and does not throw when the value is malformed JSON', () => {
    const onChange = vi.fn()
    render(<JsonBodyEditor value='{"a":' onChange={onChange} isInvalid={true} />)
    const textbox = screen.getByRole('textbox', { name: 'Request body' })
    fireEvent.change(textbox, { target: { value: '{"a": 1}' } })
    expect(onChange).toHaveBeenCalledWith('{"a": 1}')
  })

  // ── Empty state ───────────────────────────────────────────────────────────

  it('shows the placeholder and a single gutter line when value is empty', () => {
    const { container } = render(
      <JsonBodyEditor value="" onChange={vi.fn()} isInvalid={false} placeholder="type here" />,
    )
    expect(screen.getByRole('textbox', { name: 'Request body' })).toHaveAttribute(
      'placeholder',
      'type here',
    )
    const gutter = container.querySelector('[aria-hidden="true"].text-right')
    expect(gutter?.children).toHaveLength(1)
    expect(gutter?.textContent).toBe('1')
  })

  // ── Invalid-state boundary ────────────────────────────────────────────────

  it('applies the amber invalid border only when isInvalid is true', () => {
    const { container, rerender } = render(
      <JsonBodyEditor value="not json" onChange={vi.fn()} isInvalid={true} />,
    )
    expect(container.querySelector('.border-amber-700\\/50')).toBeInTheDocument()

    rerender(<JsonBodyEditor value="not json" onChange={vi.fn()} isInvalid={false} />)
    expect(container.querySelector('.border-amber-700\\/50')).not.toBeInTheDocument()
    expect(container.querySelector('.border-border')).toBeInTheDocument()
  })

  // ── Boundary edge case ────────────────────────────────────────────────────

  it('renders one gutter line per source line for multi-line input', () => {
    const value = Array.from({ length: 20 }, (_, i) => `line ${i}`).join('\n')
    const { container } = render(<JsonBodyEditor value={value} onChange={vi.fn()} isInvalid={false} />)
    const gutter = container.querySelector('[aria-hidden="true"].text-right')
    expect(gutter?.children).toHaveLength(20)
    expect(gutter?.firstChild).toHaveTextContent('1')
    expect(gutter?.lastChild).toHaveTextContent('20')
  })

  // ── onBlur (Finding 12 — Scenario Step live body validation) ────────────────

  it('calls onBlur when provided and the field loses focus', () => {
    const onBlur = vi.fn()
    render(<JsonBodyEditor value="" onChange={vi.fn()} isInvalid={false} onBlur={onBlur} />)
    fireEvent.blur(screen.getByRole('textbox', { name: 'Request body' }))
    expect(onBlur).toHaveBeenCalledTimes(1)
  })

  it('does not throw when blurred without an onBlur prop', () => {
    render(<JsonBodyEditor value="" onChange={vi.fn()} isInvalid={false} />)
    expect(() => fireEvent.blur(screen.getByRole('textbox', { name: 'Request body' }))).not.toThrow()
  })

  // ── Readable view (docs/rules/frontend.md "JSON Is Never the Only View") ──

  it('opens in the JSON editor and shows a readable preview of a nested body on toggle', () => {
    render(
      <JsonBodyEditor value='{"order_id":7,"items":[{"sku":"A-1","in_stock":true}]}' onChange={vi.fn()} isInvalid={false} />,
    )
    expect(screen.getByRole('tab', { name: 'JSON' })).toHaveAttribute('aria-selected', 'true')
    fireEvent.click(screen.getByRole('tab', { name: 'Readable' }))
    expect(screen.queryByRole('textbox', { name: 'Request body' })).not.toBeInTheDocument()
    expect(screen.getByText('Order ID')).toBeInTheDocument()
    expect(screen.getByText('A-1')).toBeInTheDocument()
    expect(screen.getByText('In stock')).toBeInTheDocument()
    expect(screen.getByText('Yes')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: 'JSON' }))
    expect(screen.getByRole('textbox', { name: 'Request body' })).toHaveValue('{"order_id":7,"items":[{"sku":"A-1","in_stock":true}]}')
  })

  it('explains an invalid body in the readable view instead of rendering it', () => {
    render(<JsonBodyEditor value='{"a":' onChange={vi.fn()} isInvalid={true} />)
    fireEvent.click(screen.getByRole('tab', { name: 'Readable' }))
    expect(screen.getByText(/isn’t a valid JSON object or list yet/)).toBeInTheDocument()
  })

  it('says nothing is entered for an empty body in the readable view', () => {
    render(<JsonBodyEditor value="" onChange={vi.fn()} isInvalid={false} />)
    fireEvent.click(screen.getByRole('tab', { name: 'Readable' }))
    expect(screen.getByText('Nothing entered yet.')).toBeInTheDocument()
  })

  // ── Beautify ────────────────────────────────────────────────────────────

  it('beautifies the body and keeps the JSON tab selected', () => {
    const onChange = vi.fn()
    render(<JsonBodyEditor value='{"a":1}' onChange={onChange} isInvalid={false} />)
    fireEvent.click(screen.getByRole('button'))
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('{\n  "a": 1\n}')
    expect(screen.getByRole('tab', { name: 'JSON' })).toHaveAttribute('aria-selected', 'true')
  })

  it('does not call onChange and shows Not valid JSON for invalid input, then clears on rerender', () => {
    const onChange = vi.fn()
    const { rerender } = render(<JsonBodyEditor value='{"a":' onChange={onChange} isInvalid={false} />)
    fireEvent.click(screen.getByRole('button'))
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByRole('status')).toHaveTextContent('Not valid JSON')

    rerender(<JsonBodyEditor value='{"a":1}' onChange={onChange} isInvalid={false} />)
    expect(screen.getByRole('status').textContent).toBe('')
  })

  it('shows Already formatted when already indented and Nothing to format when empty', () => {
    const onChange = vi.fn()
    const already = '{\n  "a": 1\n}'
    const { rerender } = render(<JsonBodyEditor value={already} onChange={onChange} isInvalid={false} />)
    fireEvent.click(screen.getByRole('button'))
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByRole('status')).toHaveTextContent('Already formatted')

    rerender(<JsonBodyEditor value='' onChange={onChange} isInvalid={false} />)
    fireEvent.click(screen.getByRole('button'))
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByRole('status')).toHaveTextContent('Nothing to format')

    // whitespace-only body is also treated as empty (the !value.trim() guard)
    rerender(<JsonBodyEditor value='   ' onChange={onChange} isInvalid={false} />)
    fireEvent.click(screen.getByRole('button'))
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByRole('status')).toHaveTextContent('Nothing to format')
  })

  it('renders the Beautify button on the JSON tab and not on the Readable tab', () => {
    render(<JsonBodyEditor value='{"a":1}' onChange={vi.fn()} isInvalid={false} />)
    expect(screen.getByRole('button')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: 'Readable' }))
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
})
