import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { mockUser, mockExamples } from '@/test/handlers'
import { ExampleFormModal } from './ExampleFormModal'
import type { ComponentProps } from 'react'

const API = 'http://localhost:8000/api'
const endpointId = '01JRTEST000000ENDP0000001'

function renderModal(props: Partial<ComponentProps<typeof ExampleFormModal>> = {}) {
  return renderWithProviders(
    <ExampleFormModal
      endpointId={endpointId}
      open={true}
      onOpenChange={vi.fn()}
      onSaved={vi.fn()}
      {...props}
    />,
  )
}

describe('ExampleFormModal', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
    )
  })

  // ── Happy path — create ──────────────────────────────────────────────────────

  it('creates a new example and calls onSaved on valid submit', async () => {
    const user = userEvent.setup()
    const onSaved = vi.fn()
    renderModal({ onSaved })

    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Happy Path')
    await user.click(screen.getByRole('button', { name: 'Create Example' }))

    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce())
  })

  // ── Happy path — edit ────────────────────────────────────────────────────────

  it('pre-fills fields in edit mode and saves on submit', async () => {
    const user = userEvent.setup()
    const onSaved = vi.fn()
    renderModal({ example: mockExamples[0], onSaved })

    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Happy Path')
    expect(screen.getByRole('button', { name: 'Save Changes' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Save Changes' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce())
  })

  // ── Validation — empty name ──────────────────────────────────────────────────

  it('shows an inline error when name is empty', async () => {
    const user = userEvent.setup()
    renderModal()

    await user.click(screen.getByRole('button', { name: 'Create Example' }))
    expect(screen.getByText('Name is required.')).toBeInTheDocument()
  })

  // ── Validation — invalid JSON ────────────────────────────────────────────────

  it('shows an error when a JSON field contains invalid JSON', async () => {
    const user = userEvent.setup()
    renderModal()

    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Test')
    await user.type(screen.getByLabelText(/request headers/i), 'not-valid-json')
    await user.click(screen.getByRole('button', { name: 'Create Example' }))

    expect(screen.getByText('One or more JSON fields contain invalid JSON.')).toBeInTheDocument()
  })

  // ── API error surfacing ──────────────────────────────────────────────────────

  it('surfaces a 422 validation error returned by the API', async () => {
    server.use(
      http.post(`${API}/endpoints/:endpointId/examples`, () =>
        HttpResponse.json(
          {
            message: 'The name has already been taken.',
            errors: { name: ['The name has already been taken.'] },
          },
          { status: 422 },
        ),
      ),
    )
    const user = userEvent.setup()
    renderModal()

    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Duplicate')
    await user.click(screen.getByRole('button', { name: 'Create Example' }))

    await waitFor(() =>
      expect(screen.getByText('The name has already been taken.')).toBeInTheDocument(),
    )
  })

  // ── Cancel ───────────────────────────────────────────────────────────────────

  it('calls onOpenChange(false) when Cancel is clicked', async () => {
    const user = userEvent.setup()
    const onOpenChange = vi.fn()
    renderModal({ onOpenChange })

    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })
})
