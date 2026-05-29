import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore } from '@/lib/store'
import { mockUser, mockExamples, mockEndpoints } from '@/test/handlers'
import { ExampleManager } from './ExampleManager'

const API = 'http://localhost:8000/api'
const endpointId = mockEndpoints[0].id
const projectId = mockEndpoints[0].project_id

const tab = { id: endpointId, endpointId, projectId }

function renderManager(onExampleLoaded = vi.fn()) {
  return renderWithProviders(<ExampleManager tab={tab} onExampleLoaded={onExampleLoaded} />)
}

async function waitForExamples() {
  await waitFor(() => {
    expect(screen.getByText('Happy Path')).toBeInTheDocument()
  })
}

describe('ExampleManager', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    useUIStore.setState({
      openTabs: [tab],
      activeTabId: endpointId,
      requestDrafts: {
        [endpointId]: { method: 'GET', url: '/users', headers: [], body: '' },
      },
      responseResults: {},
      requestLoading: {},
    })
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
    )
  })

  // ── Loading state ────────────────────────────────────────────────────────────

  it('shows skeleton loaders while fetching', () => {
    renderManager()
    const skeletons = screen.getAllByRole('status')
    expect(skeletons.length).toBeGreaterThan(0)
  })

  // ── Happy path ───────────────────────────────────────────────────────────────

  it('renders example names after fetching', async () => {
    renderManager()
    await waitForExamples()
    expect(screen.getByText('Happy Path')).toBeInTheDocument()
    expect(screen.getByText('Unauthenticated')).toBeInTheDocument()
  })

  it('shows response status code hints', async () => {
    renderManager()
    await waitForExamples()
    expect(screen.getByText('200')).toBeInTheDocument()
    expect(screen.getByText('401')).toBeInTheDocument()
  })

  // ── Empty state ──────────────────────────────────────────────────────────────

  it('shows "No examples yet." when the list is empty', async () => {
    server.use(
      http.get(`${API}/endpoints/:endpointId/examples`, () =>
        HttpResponse.json({ data: [] }),
      ),
    )
    renderManager()
    await waitFor(() => expect(screen.getByText('No examples yet.')).toBeInTheDocument())
  })

  // ── Error state ──────────────────────────────────────────────────────────────

  it('shows error message when the fetch fails', async () => {
    server.use(
      http.get(`${API}/endpoints/:endpointId/examples`, () =>
        HttpResponse.json({ message: 'Server Error' }, { status: 500 }),
      ),
    )
    renderManager()
    await waitFor(() =>
      expect(screen.getByText('Failed to load examples.')).toBeInTheDocument(),
    )
  })

  // ── Load into draft ──────────────────────────────────────────────────────────

  it('populates request draft and calls onExampleLoaded when Load is clicked', async () => {
    const user = userEvent.setup()
    const onExampleLoaded = vi.fn()
    renderManager(onExampleLoaded)
    await waitForExamples()

    await user.click(screen.getByRole('button', { name: 'Load Happy Path' }))

    const draft = useUIStore.getState().requestDrafts[endpointId]
    expect(draft).toBeDefined()
    expect(draft.headers).toHaveLength(1)
    expect(draft.headers[0].key).toBe('Authorization')
    expect(draft.headers[0].value).toBe('Bearer token')
    expect(draft.headers[0].enabled).toBe(true)
    expect(onExampleLoaded).toHaveBeenCalledOnce()
  })

  it('sets empty headers and body when example has no request data', async () => {
    const user = userEvent.setup()
    renderManager()
    await waitForExamples()

    await user.click(screen.getByRole('button', { name: 'Load Unauthenticated' }))

    const draft = useUIStore.getState().requestDrafts[endpointId]
    expect(draft.headers).toHaveLength(0)
    expect(draft.body).toBe('')
  })

  // ── Delete ───────────────────────────────────────────────────────────────────

  it('shows confirm / cancel buttons after clicking delete', async () => {
    const user = userEvent.setup()
    renderManager()
    await waitForExamples()

    await user.click(screen.getByRole('button', { name: 'Delete Happy Path' }))

    expect(screen.getByRole('button', { name: 'Confirm delete' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancel delete' })).toBeInTheDocument()
  })

  it('dismisses confirm row when cancel is clicked', async () => {
    const user = userEvent.setup()
    renderManager()
    await waitForExamples()

    await user.click(screen.getByRole('button', { name: 'Delete Happy Path' }))
    await user.click(screen.getByRole('button', { name: 'Cancel delete' }))

    expect(screen.queryByRole('button', { name: 'Confirm delete' })).not.toBeInTheDocument()
  })

  // ── Create modal ─────────────────────────────────────────────────────────────

  it('opens the new example modal when "+" is clicked', async () => {
    const user = userEvent.setup()
    renderManager()
    await waitForExamples()

    await user.click(screen.getByRole('button', { name: 'New example' }))
    expect(screen.getByText('New Example')).toBeInTheDocument()
  })

  // ── Edit modal ───────────────────────────────────────────────────────────────

  it('opens the edit modal pre-filled with example name when Edit is clicked', async () => {
    const user = userEvent.setup()
    renderManager()
    await waitForExamples()

    await user.click(screen.getByRole('button', { name: `Edit ${mockExamples[0].name}` }))
    expect(screen.getByText('Edit Example')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Happy Path')
  })

  // ── Cache reactivity ─────────────────────────────────────────────────────────

  it('reloads the list after a new example is created', async () => {
    const { queryClient } = renderManager()
    await waitForExamples()

    server.use(
      http.get(`${API}/endpoints/:endpointId/examples`, () =>
        HttpResponse.json({
          data: [
            ...mockExamples,
            {
              ...mockExamples[0],
              id: '01JRTEST000000EXMP0000003',
              name: 'Validation Error',
              order: 2,
            },
          ],
        }),
      ),
    )

    await queryClient.invalidateQueries({ queryKey: ['examples', endpointId] })

    await waitFor(() =>
      expect(screen.getByText('Validation Error')).toBeInTheDocument(),
    )
  })
})
