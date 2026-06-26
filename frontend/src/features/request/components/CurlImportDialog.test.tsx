import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useUIStore, resetUIStore } from '@/lib/store'
import { resetExecutionStore } from '@/stores/executionStore'
import { CurlImportDialog } from './CurlImportDialog'

// A cURL that avoids { } so userEvent.type doesn't misinterpret braces as key modifiers.
// For braces-heavy payloads we use fireEvent.change instead.
const SIMPLE_CURL = "curl -X GET 'https://api.example.com/users'"
const BODY_CURL = "curl -X POST 'https://api.example.com/users' -H 'Content-Type: application/json' -d '{\"name\":\"Alice\"}'"

describe('CurlImportDialog', () => {
  beforeEach(() => {
    resetUIStore()
    resetExecutionStore()
  })

  it('renders the textarea and action buttons', () => {
    renderWithProviders(<CurlImportDialog open onOpenChange={vi.fn()} />)
    expect(screen.getByRole('textbox', { name: 'cURL command' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /cancel/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /run only/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /create endpoint/i })).toBeInTheDocument()
  })

  it('Run Only button is disabled when textarea is empty', () => {
    renderWithProviders(<CurlImportDialog open onOpenChange={vi.fn()} />)
    expect(screen.getByRole('button', { name: /run only/i })).toBeDisabled()
  })

  it('shows parse preview and enables Run Only after pasting a valid cURL', async () => {
    renderWithProviders(<CurlImportDialog open onOpenChange={vi.fn()} />)

    fireEvent.change(screen.getByRole('textbox', { name: 'cURL command' }), {
      target: { value: SIMPLE_CURL },
    })

    await waitFor(() => {
      expect(screen.getByText('GET')).toBeInTheDocument()
    })
    expect(screen.getByRole('button', { name: /run only/i })).not.toBeDisabled()
  })

  it('closes on Cancel', async () => {
    const onOpenChange = vi.fn()
    const user = userEvent.setup()
    renderWithProviders(<CurlImportDialog open onOpenChange={onOpenChange} />)

    await user.click(screen.getByRole('button', { name: /cancel/i }))

    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('Create Endpoint button is disabled when no project is selected', async () => {
    renderWithProviders(<CurlImportDialog open onOpenChange={vi.fn()} />)

    fireEvent.change(screen.getByRole('textbox', { name: 'cURL command' }), {
      target: { value: SIMPLE_CURL },
    })
    await waitFor(() => expect(screen.getByText('GET')).toBeInTheDocument())

    expect(screen.getByRole('button', { name: /create endpoint/i })).toBeDisabled()
  })

  it('pre-populates textarea from curlImportInitialInput store field', async () => {
    useUIStore.setState({ curlImportInitialInput: BODY_CURL })
    renderWithProviders(<CurlImportDialog open onOpenChange={vi.fn()} />)

    await waitFor(() => {
      const textarea = screen.getByRole('textbox', { name: 'cURL command' }) as HTMLTextAreaElement
      expect(textarea.value).toBe(BODY_CURL)
    })
    expect(useUIStore.getState().curlImportInitialInput).toBeNull()
  })
})
