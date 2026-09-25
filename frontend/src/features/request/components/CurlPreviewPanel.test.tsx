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

  // ── Readable body (docs/rules/frontend.md "JSON Is Never the Only View") ──

  it('renders a JSON body as a readable section under the command', () => {
    const body = '{"user_name":"Alice","address":{"city":"Cairo"}}'
    render(<CurlPreviewPanel curl={`curl --data-raw '${body}'`} body={body} onClose={vi.fn()} />)
    const section = screen.getByRole('region', { name: 'Request body, readable' })
    expect(section).toHaveTextContent('User name')
    expect(section).toHaveTextContent('Alice')
    expect(section).toHaveTextContent('City')
    expect(section).toHaveTextContent('Cairo')
  })

  it('shows no readable section without a body', () => {
    render(<CurlPreviewPanel curl={SAMPLE_CURL} body={null} onClose={vi.fn()} />)
    expect(screen.queryByRole('region', { name: 'Request body, readable' })).not.toBeInTheDocument()
  })

  it('shows no readable section for a non-JSON body', () => {
    render(<CurlPreviewPanel curl={`curl --data-raw 'a=1&b=2'`} body="a=1&b=2" onClose={vi.fn()} />)
    expect(screen.queryByRole('region', { name: 'Request body, readable' })).not.toBeInTheDocument()
  })

  it('omits the readable section for a body over 300 KB', () => {
    const body = JSON.stringify({ blob: 'x'.repeat(300_001) })
    render(<CurlPreviewPanel curl="curl" body={body} onClose={vi.fn()} />)
    expect(screen.queryByRole('region', { name: 'Request body, readable' })).not.toBeInTheDocument()
  })
})
