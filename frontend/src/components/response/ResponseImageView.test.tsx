import { beforeEach, describe, expect, it } from 'vitest'
import { act, fireEvent, screen } from '@testing-library/react'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useExecutionStore, resetExecutionStore } from '@/stores/executionStore'
import { mockUser } from '@/test/handlers'
import { ResponseViewer } from './ResponseViewer'
import type { ExecutionResponse } from '@/types/execution'

const TAB_ID = 'rv-image-tab'
const NOTE = '[Binary response, 4 bytes]'
const PNG = btoa(String.fromCharCode(0x89, 0x50, 0x4e, 0x47))

function response(contentType: string, overrides: Partial<ExecutionResponse> = {}): ExecutionResponse {
  return {
    status: 200,
    statusText: 'OK',
    headers: { 'Content-Type': contentType },
    body: NOTE,
    bodyBase64: PNG,
    durationMs: 120,
    ...overrides,
  }
}

function show(seeded: ExecutionResponse) {
  useExecutionStore.getState().setSuccess(TAB_ID, seeded)
  return renderWithProviders(<ResponseViewer tabId={TAB_ID} />)
}

const image = () => screen.queryByRole('img', { name: 'Response image' })

describe('ResponseImageView', () => {
  beforeEach(() => {
    resetExecutionStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('shows an image response as an image', () => {
    show(response('image/PNG; charset=binary'))

    expect(image()).toHaveAttribute('src', `data:image/png;base64,${PNG}`)
    expect(screen.queryByText(NOTE)).not.toBeInTheDocument()
  })

  it('shows the note in Raw and brings the picture back in Pretty', () => {
    show(response('image/png'))

    fireEvent.click(screen.getByRole('tab', { name: 'raw' }))
    expect(screen.getByText(NOTE)).toBeInTheDocument()
    expect(image()).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: 'pretty' }))
    expect(image()).toBeInTheDocument()
  })

  it('shows the note for an image the browser cannot decode, and tries the next one', () => {
    show(response('image/png'))

    fireEvent.error(image()!)
    expect(image()).not.toBeInTheDocument()
    expect(screen.getByText(NOTE)).toBeInTheDocument()

    const next = btoa('other bytes')
    act(() => useExecutionStore.getState().setSuccess(TAB_ID, response('image/png', { bodyBase64: next })))
    expect(image()).toHaveAttribute('src', `data:image/png;base64,${next}`)
  })

  it('shows the note for a PDF, not an image', () => {
    show(response('application/pdf'))

    expect(screen.getByText(NOTE)).toBeInTheDocument()
    expect(image()).not.toBeInTheDocument()
  })

  it('shows an SVG response as text, never as markup', () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"><title>Logo</title></svg>'
    const { container } = show(response('image/svg+xml', { body: svg, bodyBase64: undefined }))

    expect(screen.getByText(svg)).toBeInTheDocument()
    expect(image()).not.toBeInTheDocument()
    expect(container.querySelector('svg title')).toBeNull()
  })

  it('shows the note for an image whose bytes were not kept', () => {
    show(response('image/png', { bodyBase64: undefined }))

    expect(screen.getByText(NOTE)).toBeInTheDocument()
    expect(image()).not.toBeInTheDocument()
  })
})
