import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CurlEditMode } from './CurlEditMode'

const VALID_CURL =
  "curl -X POST 'https://api.example.com/users' -H 'Content-Type: application/json' -d '{\"name\":\"Alice\"}'"

describe('CurlEditMode', () => {
  // ── Rendering ──────────────────────────────────────────────────────────────

  it('renders a textarea pre-filled with initialCurl', () => {
    render(
      <CurlEditMode
        initialCurl={VALID_CURL}
        onApply={vi.fn()}
        onCancel={vi.fn()}
        onSend={vi.fn()}
      />,
    )
    const textarea = screen.getByRole('textbox', { name: 'Edit as cURL' }) as HTMLTextAreaElement
    expect(textarea.value).toBe(VALID_CURL)
  })

  it('renders Cancel and Apply & Exit buttons', () => {
    render(
      <CurlEditMode initialCurl="" onApply={vi.fn()} onCancel={vi.fn()} onSend={vi.fn()} />,
    )
    expect(screen.getByRole('button', { name: /cancel/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /apply/i })).toBeInTheDocument()
  })

  // ── Parse indicator ────────────────────────────────────────────────────────

  it('shows Valid indicator on mount when initialCurl is valid', async () => {
    render(
      <CurlEditMode
        initialCurl={VALID_CURL}
        onApply={vi.fn()}
        onCancel={vi.fn()}
        onSend={vi.fn()}
      />,
    )
    await waitFor(() => {
      expect(screen.getByText(/Valid/)).toBeInTheDocument()
    })
  })

  it('includes method and URL in Valid indicator summary', async () => {
    render(
      <CurlEditMode
        initialCurl={VALID_CURL}
        onApply={vi.fn()}
        onCancel={vi.fn()}
        onSend={vi.fn()}
      />,
    )
    await waitFor(() => {
      // "Valid — POST https://..." only appears in the indicator <span>, not the textarea
      expect(screen.getByText(/Valid —/)).toBeInTheDocument()
      expect(screen.getByText(/Valid —/).textContent).toMatch(/POST.*api\.example\.com\/users/)
    })
  })

  it('shows no indicator when initialCurl is empty', () => {
    render(
      <CurlEditMode initialCurl="" onApply={vi.fn()} onCancel={vi.fn()} onSend={vi.fn()} />,
    )
    expect(screen.queryByText(/Valid/)).not.toBeInTheDocument()
  })

  // ── Apply & Exit button state ──────────────────────────────────────────────

  it('Apply & Exit is disabled when initialCurl is empty', () => {
    render(
      <CurlEditMode initialCurl="" onApply={vi.fn()} onCancel={vi.fn()} onSend={vi.fn()} />,
    )
    expect(screen.getByRole('button', { name: /apply/i })).toBeDisabled()
  })

  it('Apply & Exit is enabled when initialCurl parses successfully', async () => {
    render(
      <CurlEditMode
        initialCurl={VALID_CURL}
        onApply={vi.fn()}
        onCancel={vi.fn()}
        onSend={vi.fn()}
      />,
    )
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /apply/i })).not.toBeDisabled()
    })
  })

  // ── Apply callback ─────────────────────────────────────────────────────────

  it('calls onApply with parsed result when Apply & Exit is clicked', async () => {
    const onApply = vi.fn()
    const user = userEvent.setup()
    render(
      <CurlEditMode
        initialCurl={VALID_CURL}
        onApply={onApply}
        onCancel={vi.fn()}
        onSend={vi.fn()}
      />,
    )

    await waitFor(() => expect(screen.getByRole('button', { name: /apply/i })).not.toBeDisabled())
    await user.click(screen.getByRole('button', { name: /apply/i }))

    expect(onApply).toHaveBeenCalledOnce()
    const parsed = onApply.mock.calls[0][0]
    expect(parsed.method).toBe('POST')
    expect(parsed.url).toBe('https://api.example.com/users')
  })

  // ── Cancel callback ────────────────────────────────────────────────────────

  it('calls onCancel when Cancel button is clicked', async () => {
    const onCancel = vi.fn()
    const user = userEvent.setup()
    render(
      <CurlEditMode
        initialCurl={VALID_CURL}
        onApply={vi.fn()}
        onCancel={onCancel}
        onSend={vi.fn()}
      />,
    )

    await user.click(screen.getByRole('button', { name: /cancel/i }))
    expect(onCancel).toHaveBeenCalledOnce()
  })

  it('calls onCancel when Escape is pressed', () => {
    const onCancel = vi.fn()
    render(
      <CurlEditMode
        initialCurl={VALID_CURL}
        onApply={vi.fn()}
        onCancel={onCancel}
        onSend={vi.fn()}
      />,
    )
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onCancel).toHaveBeenCalledOnce()
  })

  // ── Send via keyboard ──────────────────────────────────────────────────────

  it('calls onSend when Ctrl+Enter is pressed and parse state is valid', async () => {
    const onSend = vi.fn()
    render(
      <CurlEditMode
        initialCurl={VALID_CURL}
        onApply={vi.fn()}
        onCancel={vi.fn()}
        onSend={onSend}
      />,
    )

    await waitFor(() => expect(screen.getByRole('button', { name: /apply/i })).not.toBeDisabled())
    fireEvent.keyDown(document, { key: 'Enter', ctrlKey: true })
    expect(onSend).toHaveBeenCalledOnce()
  })

  it('ignores Ctrl+Enter and Esc while its pane is not the focused one', async () => {
    const onSend = vi.fn()
    const onCancel = vi.fn()
    render(
      <CurlEditMode
        initialCurl={VALID_CURL}
        onApply={vi.fn()}
        onCancel={onCancel}
        onSend={onSend}
        isFocusedPane={false}
      />,
    )

    await waitFor(() => expect(screen.getByRole('button', { name: /apply/i })).not.toBeDisabled())
    fireEvent.keyDown(document, { key: 'Enter', ctrlKey: true })
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onSend).not.toHaveBeenCalled()
    expect(onCancel).not.toHaveBeenCalled()
  })

  it('does not call onSend when Ctrl+Enter is pressed but input is empty', () => {
    const onSend = vi.fn()
    render(
      <CurlEditMode initialCurl="" onApply={vi.fn()} onCancel={vi.fn()} onSend={onSend} />,
    )
    fireEvent.keyDown(document, { key: 'Enter', ctrlKey: true })
    expect(onSend).not.toHaveBeenCalled()
  })
})
