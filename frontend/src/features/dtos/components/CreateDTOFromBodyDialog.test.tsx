import { beforeEach, describe, it, expect, vi } from 'vitest'
import { screen, fireEvent, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { mockUser, mockEndpoints, mockCreatedDTOId, mockCreatedFieldId } from '@/test/handlers'
import { CreateDTOFromBodyDialog } from './CreateDTOFromBodyDialog'
import type { FormBodyRow } from '@/types/request'

const API = 'http://localhost:8000/api'

const endpoint = mockEndpoints[0]

function row(key: string, value: string, enabled = true): FormBodyRow {
  return { id: `row-${key}`, key, value, enabled }
}

const defaultProps = {
  open: true,
  onClose: vi.fn(),
  endpointId: endpoint.id,
  endpointName: 'Login',
  projectId: endpoint.project_id,
  rows: [row('email', 'user@example.com'), row('password', 'secret'), row('active', 'true')],
  onSuccess: vi.fn(),
}

describe('CreateDTOFromBodyDialog', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    vi.clearAllMocks()
  })

  it('renders the dialog with the pre-filled name', () => {
    renderWithProviders(<CreateDTOFromBodyDialog {...defaultProps} />)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByDisplayValue('LoginDTO')).toBeInTheDocument()
  })

  it('focuses the schema name field when it opens', async () => {
    renderWithProviders(<CreateDTOFromBodyDialog {...defaultProps} />)
    await waitFor(() => expect(screen.getByDisplayValue('LoginDTO')).toHaveFocus())
  })

  it('shows the inferred fields in the preview list', () => {
    renderWithProviders(<CreateDTOFromBodyDialog {...defaultProps} />)
    expect(screen.getByText('email')).toBeInTheDocument()
    expect(screen.getByText('password')).toBeInTheDocument()
    expect(screen.getByText('active')).toBeInTheDocument()
  })

  it('shows "No typed rows detected" when all rows are empty or disabled', () => {
    renderWithProviders(
      <CreateDTOFromBodyDialog
        {...defaultProps}
        rows={[row('', '', true), row('x', 'y', false)]}
      />,
    )
    expect(screen.getByText(/no typed rows detected/i)).toBeInTheDocument()
  })

  it('disables the Create button when there are no valid fields', () => {
    renderWithProviders(
      <CreateDTOFromBodyDialog {...defaultProps} rows={[row('', '', true)]} />,
    )
    expect(screen.getByRole('button', { name: /create/i })).toBeDisabled()
  })

  it('calls onClose when Cancel is clicked', () => {
    renderWithProviders(<CreateDTOFromBodyDialog {...defaultProps} />)
    fireEvent.click(screen.getByRole('button', { name: /cancel/i }))
    expect(defaultProps.onClose).toHaveBeenCalledOnce()
  })

  it('creates the DTO and fields then calls onSuccess and onClose', async () => {
    server.use(
      http.post(`${API}/endpoints/:endpointId/dto`, async ({ request }) => {
        const body = (await request.json()) as { description: string }
        return HttpResponse.json({
          data: {
            id: mockCreatedDTOId,
            endpoint_id: endpoint.id,
            description: body.description,
            created_at: '2026-01-01T00:00:00.000000Z',
            updated_at: '2026-01-01T00:00:00.000000Z',
          },
        }, { status: 201 })
      }),
      http.post(`${API}/dtos/:dtoId/fields`, async ({ request }) => {
        const body = (await request.json()) as { name: string; type: string }
        return HttpResponse.json({
          data: {
            id: mockCreatedFieldId,
            fieldable_id: mockCreatedDTOId,
            fieldable_type: 'dto',
            name: body.name,
            type: body.type,
            required: false,
            nullable: false,
            default_value: null,
            example: null,
            enum_values: null,
            created_at: '2026-01-01T00:00:00.000000Z',
            updated_at: '2026-01-01T00:00:00.000000Z',
          },
        }, { status: 201 })
      }),
    )

    renderWithProviders(<CreateDTOFromBodyDialog {...defaultProps} />)
    fireEvent.click(screen.getByRole('button', { name: /create/i }))

    await waitFor(() => expect(defaultProps.onSuccess).toHaveBeenCalledOnce())
    expect(defaultProps.onClose).toHaveBeenCalledOnce()
  })
})
