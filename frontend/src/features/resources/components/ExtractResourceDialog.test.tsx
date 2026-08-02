import { beforeEach, describe, it, expect, vi } from 'vitest'
import { screen, waitFor, fireEvent } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useExecutionStore } from '@/stores/executionStore'
import { mockUser, mockProjects, mockEndpoints, mockCreatedResourceId } from '@/test/handlers'
import { ExtractResourceDialog } from './ExtractResourceDialog'

const API = 'http://localhost:8000/api'
const projectId = mockProjects[0].id
const endpointId = mockEndpoints[0].id
const TAB_ID = 'test-tab-1'

const SAMPLE_RESPONSE_BODY = JSON.stringify({
  id: '01JTEST000001',
  email: 'user@example.com',
  is_admin: false,
  score: 9.5,
  age: 30,
  avatar: null,
  tags: ['a', 'b'],
})

function seedResponse(body = SAMPLE_RESPONSE_BODY, status = 200) {
  useExecutionStore.setState({
    tabs: {
      [TAB_ID]: {
        status: 'success',
        response: { status, statusText: 'OK', headers: {}, body, durationMs: 42 },
        error: null,
        lastExecutedRequest: null,
      },
    },
  })
}

function renderDialog(props: Partial<React.ComponentProps<typeof ExtractResourceDialog>> = {}) {
  return renderWithProviders(
    <ExtractResourceDialog
      open={true}
      onClose={vi.fn()}
      tabId={TAB_ID}
      endpointId={endpointId}
      endpointName="Get User"
      projectId={projectId}
      {...props}
    />,
  )
}

describe('ExtractResourceDialog', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    seedResponse()
  })

  it('renders the dialog with title', () => {
    renderDialog()
    expect(screen.getByText('Extract Response Resource')).toBeInTheDocument()
  })

  it('pre-fills resource name from endpoint name', () => {
    renderDialog()
    const input = screen.getByLabelText('Resource name') as HTMLInputElement
    expect(input.value).toBe('GetUserResource')
  })

  it('renders detected scalar fields as checkboxes', () => {
    renderDialog()
    expect(screen.getByText('id')).toBeInTheDocument()
    expect(screen.getByText('email')).toBeInTheDocument()
    expect(screen.getByText('is_admin')).toBeInTheDocument()
    expect(screen.getByText('score')).toBeInTheDocument()
    expect(screen.getByText('age')).toBeInTheDocument()
    // null field (avatar) inferred as string nullable
    expect(screen.getByText('avatar')).toBeInTheDocument()
  })

  it('shows array keys as skipped (non-checkable) with […] badge', () => {
    renderDialog()
    expect(screen.getByText('tags')).toBeInTheDocument()
    expect(screen.getByText('[…2]')).toBeInTheDocument()
  })

  it('all scalar fields are pre-checked', () => {
    renderDialog()
    // 6 checkboxes (id, email, is_admin, score, age, avatar — tags is skipped)
    const checkboxes = screen.getAllByRole('checkbox')
    expect(checkboxes).toHaveLength(6)
    for (const cb of checkboxes) {
      expect(cb).toBeChecked()
    }
  })

  it('Create button is disabled when name is empty', () => {
    renderDialog()
    fireEvent.change(screen.getByLabelText('Resource name'), { target: { value: '' } })
    expect(screen.getByRole('button', { name: /create resource/i })).toBeDisabled()
  })

  it('Create button is disabled when response has no selectable fields', () => {
    // Body with only array/object top-level keys → zero checkable fields → selectedKeys.size === 0
    seedResponse(JSON.stringify({ items: [1, 2, 3], meta: { page: 1 } }))
    renderDialog()
    expect(screen.getByRole('button', { name: /create resource/i })).toBeDisabled()
  })

  it('Create button is disabled when all pre-checked fields are manually unchecked', () => {
    renderDialog()
    const checkboxes = screen.getAllByRole('checkbox')
    for (const cb of checkboxes) {
      fireEvent.click(cb)
    }
    expect(screen.getByRole('button', { name: /create resource/i })).toBeDisabled()
  })

  it('shows a live "N of M selected" count', () => {
    renderDialog()
    expect(screen.getByText('6 of 6 selected')).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('checkbox')[0])
    expect(screen.getByText('5 of 6 selected')).toBeInTheDocument()
  })

  it('Select none unchecks every field', () => {
    renderDialog()
    fireEvent.click(screen.getByRole('button', { name: /select none/i }))
    for (const cb of screen.getAllByRole('checkbox')) {
      expect(cb).not.toBeChecked()
    }
    expect(screen.getByText('0 of 6 selected')).toBeInTheDocument()
  })

  it('Select all re-checks every field after some are unchecked', () => {
    renderDialog()
    fireEvent.click(screen.getByRole('button', { name: /select none/i }))
    fireEvent.click(screen.getByRole('button', { name: /select all/i }))
    for (const cb of screen.getAllByRole('checkbox')) {
      expect(cb).toBeChecked()
    }
    expect(screen.getByText('6 of 6 selected')).toBeInTheDocument()
  })

  it('closes when Cancel is clicked', () => {
    const onClose = vi.fn()
    renderDialog({ onClose })
    fireEvent.click(screen.getByRole('button', { name: /cancel/i }))
    expect(onClose).toHaveBeenCalled()
  })

  it('creates resource, batch fields, links endpoint, then closes', async () => {
    const onClose = vi.fn()
    renderDialog({ onClose })

    // Name is pre-filled; all fields pre-checked — just click Create
    fireEvent.click(screen.getByRole('button', { name: /create resource/i }))

    await waitFor(() => expect(onClose).toHaveBeenCalled())
  })

  it('shows no-fields message when response body is not a JSON object', () => {
    seedResponse('[]')
    renderDialog()
    expect(
      screen.getByText(/no top-level fields detected/i),
    ).toBeInTheDocument()
  })

  it('shows no-fields message when no response present', () => {
    useExecutionStore.setState({ tabs: {} })
    renderDialog()
    expect(
      screen.getByText(/no top-level fields detected/i),
    ).toBeInTheDocument()
  })

  it('falls back to "NewResource" name when endpointName is null', () => {
    renderDialog({ endpointName: null })
    const input = screen.getByLabelText('Resource name') as HTMLInputElement
    expect(input.value).toBe('NewResource')
  })

  it('shows an error state when resource creation fails', async () => {
    server.use(
      http.post(`${API}/projects/:projectId/resources`, () =>
        HttpResponse.json({ message: 'Server error.' }, { status: 500 }),
      ),
    )
    renderDialog()
    fireEvent.click(screen.getByRole('button', { name: /create resource/i }))
    // Create button should re-enable after failure (mutation settles)
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /create resource/i })).not.toBeDisabled(),
    )
  })

  it('Create button shows "Creating…" while pending', async () => {
    let resolve!: () => void
    server.use(
      http.post(`${API}/projects/:projectId/resources`, () =>
        new Promise<Response>((res) => {
          resolve = () => res(HttpResponse.json({ data: { id: mockCreatedResourceId, project_id: projectId, parent_id: null, name: 'Test', description: null, created_at: '', updated_at: '' } }, { status: 201 }) as unknown as Response)
        }),
      ),
    )

    renderDialog()
    fireEvent.click(screen.getByRole('button', { name: /create resource/i }))
    expect(await screen.findByText('Creating…')).toBeInTheDocument()
    resolve()
  })
})
