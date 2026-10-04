import { beforeEach, describe, it, expect, vi } from 'vitest'
import { screen, waitFor, fireEvent, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { mockUser, mockEndpoints, mockDTO, mockCreatedDTOId } from '@/test/handlers'
import { GenerateDTODialog } from './GenerateDTODialog'

const API = 'http://localhost:8000/api'
const endpointWithoutDTO = mockEndpoints[0]

const SAMPLE_BODY = JSON.stringify({
  email: 'user@example.com',
  age: 30,
  is_admin: false,
  avatar: null,
  tags: ['a', 'b'],
})

function renderDialog(props: Partial<React.ComponentProps<typeof GenerateDTODialog>> = {}) {
  return renderWithProviders(
    <GenerateDTODialog
      open={true}
      onClose={vi.fn()}
      endpointId={endpointWithoutDTO.id}
      bodySource={SAMPLE_BODY}
      {...props}
    />,
  )
}

describe('GenerateDTODialog', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('renders the dialog with title', () => {
    renderDialog()
    expect(screen.getByText('Generate Request Schema from Body')).toBeInTheDocument()
  })

  it('focuses the description field when it opens', async () => {
    renderDialog()
    await waitFor(() => expect(screen.getByLabelText('Description (optional)')).toHaveFocus())
  })

  it('renders detected scalar fields as pre-checked checkboxes', () => {
    renderDialog()
    expect(screen.getByText('email')).toBeInTheDocument()
    expect(screen.getByText('age')).toBeInTheDocument()
    expect(screen.getByText('is_admin')).toBeInTheDocument()
    expect(screen.getByText('avatar')).toBeInTheDocument()
    const checkboxes = screen.getAllByRole('checkbox')
    expect(checkboxes).toHaveLength(4)
    for (const cb of checkboxes) expect(cb).toBeChecked()
  })

  // The preview tags what will be created: a non-null value becomes a required field.
  it('tags each previewed field the way it will be created', () => {
    renderDialog()
    const emailRow = screen.getByText('email').closest('label') as HTMLElement
    const avatarRow = screen.getByText('avatar').closest('label') as HTMLElement
    expect(within(emailRow).getByText('required')).toBeInTheDocument()
    expect(within(avatarRow).getByText('nullable')).toBeInTheDocument()
    expect(within(avatarRow).queryByText('required')).not.toBeInTheDocument()
  })

  it('shows array keys as skipped (non-checkable) with […] badge', () => {
    renderDialog()
    expect(screen.getByText('tags')).toBeInTheDocument()
    expect(screen.getByText('[…2]')).toBeInTheDocument()
  })

  it('shows a parse-error message when the body is not valid JSON', () => {
    renderDialog({ bodySource: '{not json' })
    expect(screen.getByText(/isn't valid json/i)).toBeInTheDocument()
  })

  it('shows a no-fields message when the body is empty', () => {
    renderDialog({ bodySource: '' })
    expect(screen.getByText(/fill in the request body first/i)).toBeInTheDocument()
  })

  it('Generate button is disabled when all fields are unchecked', () => {
    renderDialog()
    for (const cb of screen.getAllByRole('checkbox')) fireEvent.click(cb)
    expect(screen.getByRole('button', { name: /generate schema/i })).toBeDisabled()
  })

  it('closes when Cancel is clicked', () => {
    const onClose = vi.fn()
    renderDialog({ onClose })
    fireEvent.click(screen.getByRole('button', { name: /cancel/i }))
    expect(onClose).toHaveBeenCalled()
  })

  it('creates a new DTO with inferred fields, then closes', async () => {
    const onClose = vi.fn()
    renderDialog({ onClose })

    fireEvent.click(screen.getByRole('button', { name: /generate schema/i }))

    await waitFor(() => expect(onClose).toHaveBeenCalled())
  })

  it('shows an error state when DTO creation fails', async () => {
    server.use(
      http.post(`${API}/endpoints/:endpointId/dto`, () =>
        HttpResponse.json({ message: 'Server error.' }, { status: 500 }),
      ),
    )
    renderDialog()
    fireEvent.click(screen.getByRole('button', { name: /generate schema/i }))
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /generate schema/i })).not.toBeDisabled(),
    )
  })

  it('appends fields to an existing DTO instead of creating a new one', async () => {
    const onClose = vi.fn()
    let dtoPostCalled = false
    server.use(
      http.post(`${API}/endpoints/:endpointId/dto`, () => {
        dtoPostCalled = true
        return HttpResponse.json({ data: { ...mockDTO, id: mockCreatedDTOId } }, { status: 201 })
      }),
    )

    renderDialog({ existingDtoId: mockDTO.id, onClose })
    fireEvent.click(screen.getByRole('button', { name: /generate schema/i }))

    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(dtoPostCalled).toBe(false)
  })
})
