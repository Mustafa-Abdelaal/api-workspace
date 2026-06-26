import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { CurlPreviewPanel } from './CurlPreviewPanel'

const SAMPLE_CURL = "curl 'https://api.example.com/test'"

const writeTextMock = vi.fn().mockResolvedValue(undefined)

describe('CurlPreviewPanel', () => {
  beforeAll(() => {
    // jsdom exposes clipboard on the prototype as non-writable; shadow it on
    // the instance so writeText can be spied on without touching the prototype.
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
    })
  })

  beforeEach(() => {
    writeTextMock.mockClear()
  })

  it('renders the curl string in a pre block', () => {
    render(<CurlPreviewPanel curl={SAMPLE_CURL} onClose={vi.fn()} />)
    expect(screen.getByText(SAMPLE_CURL)).toBeInTheDocument()
  })

  it('shows the Copy button', () => {
    render(<CurlPreviewPanel curl={SAMPLE_CURL} onClose={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Copy cURL command' })).toBeInTheDocument()
  })

  it('copies the curl string to clipboard when Copy is clicked', () => {
    render(<CurlPreviewPanel curl={SAMPLE_CURL} onClose={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Copy cURL command' }))
    expect(writeTextMock).toHaveBeenCalledWith(SAMPLE_CURL)
  })

  it('calls onClose when Escape is pressed', () => {
    const onClose = vi.fn()
    render(<CurlPreviewPanel curl={SAMPLE_CURL} onClose={onClose} />)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('calls onClose when clicking outside the panel', () => {
    const onClose = vi.fn()
    render(
      <div>
        <CurlPreviewPanel curl={SAMPLE_CURL} onClose={onClose} />
        <div data-testid="outside">outside</div>
      </div>,
    )
    fireEvent.mouseDown(screen.getByTestId('outside'))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('does not call onClose when clicking inside the panel', () => {
    const onClose = vi.fn()
    render(<CurlPreviewPanel curl={SAMPLE_CURL} onClose={onClose} />)
    fireEvent.mouseDown(screen.getByRole('button', { name: 'Copy cURL command' }))
    expect(onClose).not.toHaveBeenCalled()
  })
})
