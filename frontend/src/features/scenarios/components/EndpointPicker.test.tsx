import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { mockUser, mockEndpoints, mockProjects, mockFolders } from '@/test/handlers'
import { EndpointPicker } from './EndpointPicker'

const API = 'http://localhost:8000/api'
const projectId = mockProjects[0].id
const [getUsers, postUsers] = mockEndpoints // both path '/users', methods GET/POST

describe('EndpointPicker', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('shows a loading placeholder while the endpoint list is in flight', async () => {
    let resolve!: () => void
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () =>
        new Promise<Response>((res) => {
          resolve = () => res(HttpResponse.json({ data: mockEndpoints }) as unknown as Response)
        }),
      ),
    )
    renderWithProviders(<EndpointPicker projectId={projectId} value={null} onSelect={vi.fn()} />)

    expect(screen.getByLabelText('Search endpoints')).toBeDisabled()
    expect(screen.getByPlaceholderText('Loading endpoints…')).toBeInTheDocument()

    await waitFor(() => expect(resolve).toBeDefined())
    resolve()
    await waitFor(() => expect(screen.getByLabelText('Search endpoints')).not.toBeDisabled())
  })

  it('lists project endpoints on focus and calls onSelect with the chosen endpoint', async () => {
    const user = userEvent.setup()
    const onSelect = vi.fn()
    renderWithProviders(<EndpointPicker projectId={projectId} value={null} onSelect={onSelect} />)

    await user.click(screen.getByLabelText('Search endpoints'))
    const option = await screen.findByRole('option', { name: `${getUsers.method} ${getUsers.path}` })
    await user.click(option)

    expect(onSelect).toHaveBeenCalledWith(getUsers)
  })

  it('filters the option list as the user types', async () => {
    const user = userEvent.setup()
    renderWithProviders(<EndpointPicker projectId={projectId} value={null} onSelect={vi.fn()} />)

    await user.click(screen.getByLabelText('Search endpoints'))
    await waitFor(() =>
      expect(screen.getByRole('option', { name: `${postUsers.method} ${postUsers.path}` })).toBeInTheDocument(),
    )

    await user.type(screen.getByLabelText('Search endpoints'), 'GET')

    expect(screen.getByRole('option', { name: `${getUsers.method} ${getUsers.path}` })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: `${postUsers.method} ${postUsers.path}` })).not.toBeInTheDocument()
  })

  it('exposes the suggestion dropdown as a listbox of options for screen readers', async () => {
    const user = userEvent.setup()
    renderWithProviders(<EndpointPicker projectId={projectId} value={null} onSelect={vi.fn()} />)

    await user.click(screen.getByLabelText('Search endpoints'))

    const listbox = await screen.findByRole('listbox', { name: 'Endpoint suggestions' })
    expect(listbox).toBeInTheDocument()
    expect(
      within(listbox).getByRole('option', { name: `${getUsers.method} ${getUsers.path}` }),
    ).toBeInTheDocument()
    expect(
      within(listbox).getByRole('option', { name: `${postUsers.method} ${postUsers.path}` }),
    ).toBeInTheDocument()
  })

  it('moves the highlighted option with ArrowDown/ArrowUp and selects it with Enter', async () => {
    const user = userEvent.setup()
    const onSelect = vi.fn()
    renderWithProviders(<EndpointPicker projectId={projectId} value={null} onSelect={onSelect} />)

    const input = screen.getByLabelText('Search endpoints')
    await user.click(input)
    await waitFor(() =>
      expect(screen.getByRole('option', { name: `${postUsers.method} ${postUsers.path}` })).toBeInTheDocument(),
    )

    const firstOption = screen.getByRole('option', { name: `${getUsers.method} ${getUsers.path}` })
    const secondOption = screen.getByRole('option', { name: `${postUsers.method} ${postUsers.path}` })
    expect(firstOption).toHaveAttribute('aria-selected', 'true')
    expect(secondOption).toHaveAttribute('aria-selected', 'false')

    await user.keyboard('{ArrowDown}')
    expect(firstOption).toHaveAttribute('aria-selected', 'false')
    expect(secondOption).toHaveAttribute('aria-selected', 'true')

    await user.keyboard('{Enter}')
    expect(onSelect).toHaveBeenCalledWith(postUsers)
  })

  it('wires the input as a combobox with aria-activedescendant tracking the highlighted option', async () => {
    const user = userEvent.setup()
    renderWithProviders(<EndpointPicker projectId={projectId} value={null} onSelect={vi.fn()} />)

    const input = screen.getByLabelText('Search endpoints')
    expect(input).toHaveAttribute('role', 'combobox')
    expect(input).not.toHaveAttribute('aria-activedescendant')

    await user.click(input)
    const listbox = await screen.findByRole('listbox', { name: 'Endpoint suggestions' })
    const firstOption = screen.getByRole('option', { name: `${getUsers.method} ${getUsers.path}` })
    const secondOption = screen.getByRole('option', { name: `${postUsers.method} ${postUsers.path}` })

    expect(input).toHaveAttribute('aria-controls', listbox.id)
    expect(input.getAttribute('aria-activedescendant')).toBe(firstOption.id)

    await user.keyboard('{ArrowDown}')
    expect(input.getAttribute('aria-activedescendant')).toBe(secondOption.id)
  })

  it('closes the dropdown on Escape without selecting anything', async () => {
    const user = userEvent.setup()
    const onSelect = vi.fn()
    renderWithProviders(<EndpointPicker projectId={projectId} value={null} onSelect={onSelect} />)

    const input = screen.getByLabelText('Search endpoints')
    await user.click(input)
    await waitFor(() =>
      expect(screen.getByRole('option', { name: `${getUsers.method} ${getUsers.path}` })).toBeInTheDocument(),
    )

    await user.keyboard('{Escape}')

    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('moves Tab past the open dropdown to the next control instead of into an option', async () => {
    // Regression (Phase 7 A2): options were Tab stops, so Tab focused one that the input's
    // blur timer then unmounted, dropping keyboard focus to <body>.
    const user = userEvent.setup()
    renderWithProviders(
      <>
        <EndpointPicker projectId={projectId} value={null} onSelect={vi.fn()} />
        <button type="button">Next control</button>
      </>,
    )

    await user.click(screen.getByLabelText('Search endpoints'))
    await waitFor(() =>
      expect(screen.getByRole('option', { name: `${getUsers.method} ${getUsers.path}` })).toBeInTheDocument(),
    )

    await user.tab()

    expect(screen.getByRole('button', { name: 'Next control' })).toHaveFocus()
  })

  it('shows a "no endpoints found" message when the search matches nothing', async () => {
    const user = userEvent.setup()
    renderWithProviders(<EndpointPicker projectId={projectId} value={null} onSelect={vi.fn()} />)

    await user.click(screen.getByLabelText('Search endpoints'))
    await user.type(screen.getByLabelText('Search endpoints'), 'no-such-endpoint-xyz')

    expect(await screen.findByText('No endpoints found.')).toBeInTheDocument()
  })

  it('finds a multi-word query by name', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () =>
        HttpResponse.json({
          data: [
            { ...mockEndpoints[0], id: 'ep-cart', path: '/cart/items', name: 'Add item to cart' },
            { ...mockEndpoints[0], id: 'ep-orders', path: '/orders', name: 'List orders' },
          ],
        }),
      ),
    )
    renderWithProviders(<EndpointPicker projectId={projectId} value={null} onSelect={vi.fn()} />)

    await user.click(screen.getByLabelText('Search endpoints'))
    await user.type(screen.getByLabelText('Search endpoints'), 'add item cart')

    const option = await screen.findByRole('option', { name: /GET \/cart\/items/ })
    expect(option).toBeInTheDocument()
    expect(screen.getAllByRole('option')).toHaveLength(1)
    expect(screen.queryByRole('option', { name: /GET \/orders/ })).not.toBeInTheDocument()
  })

  it('finds a method plus path', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () =>
        HttpResponse.json({
          data: [
            { ...mockEndpoints[0], id: 'ep-get-orders', method: 'GET', path: '/orders' },
            { ...mockEndpoints[0], id: 'ep-post-orders', method: 'POST', path: '/orders' },
          ],
        }),
      ),
    )
    renderWithProviders(<EndpointPicker projectId={projectId} value={null} onSelect={vi.fn()} />)

    await user.click(screen.getByLabelText('Search endpoints'))
    await user.type(screen.getByLabelText('Search endpoints'), 'get /orders')

    expect(await screen.findByRole('option', { name: 'GET /orders' })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: 'POST /orders' })).not.toBeInTheDocument()
  })

  it('ranks the best match first', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () =>
        HttpResponse.json({
          data: [
            { ...mockEndpoints[0], id: 'ep-archive', path: '/users/archive' },
            { ...mockEndpoints[0], id: 'ep-users', path: '/users' },
          ],
        }),
      ),
    )
    renderWithProviders(<EndpointPicker projectId={projectId} value={null} onSelect={vi.fn()} />)

    await user.click(screen.getByLabelText('Search endpoints'))
    await user.type(screen.getByLabelText('Search endpoints'), 'users')

    const options = screen.getAllByRole('option')
    expect(options.map((option) => option.textContent ?? '')).toEqual([
      'GET /users',
      'GET /users/archive',
    ])
  })

  it('shows the coloured method, the name and the folder path', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () =>
        HttpResponse.json({
          data: [
            {
              ...mockEndpoints[0],
              id: 'ep-folder',
              method: 'GET',
              path: '/orders',
              name: 'Create Order',
              folder_id: mockFolders[1].id,
            },
            { ...mockEndpoints[0], id: 'ep-no-folder', method: 'POST', path: '/items' },
          ],
        }),
      ),
    )
    renderWithProviders(<EndpointPicker projectId={projectId} value={null} onSelect={vi.fn()} />)

    await user.click(screen.getByLabelText('Search endpoints'))
    await waitFor(() =>
      expect(screen.getByRole('option', { name: /GET \/orders/ })).toBeInTheDocument(),
    )
    const folderOption = screen.getByRole('option', { name: /GET \/orders/ })
    expect(folderOption.textContent).toContain('Create Order')
    await waitFor(() => expect(folderOption.textContent).toContain('Users / Admin'))
    const badge = within(folderOption).getByText('GET')
    expect(badge).toHaveClass('text-blue-700')
    // Badge and path sit on one horizontal row (method + path beside each other),
    // matching GlobalSearchResults.tsx's endpoint row.
    expect((badge.parentElement as HTMLElement).textContent).toBe('GET /orders')

    const plainOption = screen.getByRole('option', { name: /POST \/items/ })
    expect(plainOption.textContent).toBe('POST /items')
  })

  it('displays the selected endpoint\'s method + path when a value is provided and not focused', async () => {
    renderWithProviders(<EndpointPicker projectId={projectId} value={getUsers.id} onSelect={vi.fn()} />)

    await waitFor(() =>
      expect(screen.getByDisplayValue(`${getUsers.method} ${getUsers.path}`)).toBeInTheDocument(),
    )
  })

  it('is disabled when the disabled prop is set', async () => {
    renderWithProviders(<EndpointPicker projectId={projectId} value={null} onSelect={vi.fn()} disabled />)

    await waitFor(() => expect(screen.getByLabelText('Search endpoints')).toBeDisabled())
  })

  // ── Stable per-instance identifiers — Phase 6.2 P2-10 ─────────────────────────

  it('applies a stepKey-scoped data-testid to the input and listbox when stepKey is provided', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <EndpointPicker projectId={projectId} value={null} onSelect={vi.fn()} stepKey="step-abc" />,
    )

    const input = screen.getByTestId('endpoint-picker-input-step-abc')
    await user.click(input)

    await waitFor(() =>
      expect(screen.getByTestId('endpoint-picker-listbox-step-abc')).toBeInTheDocument(),
    )
  })

  it('renders no data-testid on the input when stepKey is omitted', async () => {
    renderWithProviders(<EndpointPicker projectId={projectId} value={null} onSelect={vi.fn()} />)

    expect(screen.getByLabelText('Search endpoints')).not.toHaveAttribute('data-testid')
  })

  describe('flip-up', () => {
    const originalHeight = window.innerHeight

    function mockWrapperRect(top: number, bottom: number, innerHeight: number) {
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: innerHeight })
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
        top, bottom, left: 0, right: 200, width: 200, height: bottom - top, x: 0, y: top, toJSON: () => ({}),
      })
    }

    afterEach(() => {
      vi.restoreAllMocks()
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: originalHeight })
    })

    it('opens the list above the field when there is too little room below', async () => {
      mockWrapperRect(500, 530, 600)
      const user = userEvent.setup()
      renderWithProviders(<EndpointPicker projectId={projectId} value={null} onSelect={vi.fn()} stepKey="s" />)
      await user.click(screen.getByLabelText('Search endpoints'))
      const listbox = await screen.findByTestId('endpoint-picker-listbox-s')
      expect(listbox).toHaveClass('bottom-full', 'mb-1')
      expect(listbox).not.toHaveClass('top-full')
    })

    it('opens the "No endpoints found." box above too', async () => {
      mockWrapperRect(500, 530, 600)
      const user = userEvent.setup()
      renderWithProviders(<EndpointPicker projectId={projectId} value={null} onSelect={vi.fn()} />)
      await waitFor(() => expect(screen.getByLabelText('Search endpoints')).not.toBeDisabled())
      await user.type(screen.getByLabelText('Search endpoints'), 'zzzz-nothing')
      expect(await screen.findByText('No endpoints found.')).toHaveClass('bottom-full')
    })

    it('opens below when there is room', async () => {
      mockWrapperRect(100, 130, 1000)
      const user = userEvent.setup()
      renderWithProviders(<EndpointPicker projectId={projectId} value={null} onSelect={vi.fn()} stepKey="s" />)
      await user.click(screen.getByLabelText('Search endpoints'))
      expect(await screen.findByTestId('endpoint-picker-listbox-s')).toHaveClass('top-full')
    })
  })
})
