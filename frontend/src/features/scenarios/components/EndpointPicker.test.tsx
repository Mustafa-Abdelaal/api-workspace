import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { mockUser, mockEndpoints, mockProjects } from '@/test/handlers'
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
    const option = await screen.findByRole('button', { name: `${getUsers.method} ${getUsers.path}` })
    await user.click(option)

    expect(onSelect).toHaveBeenCalledWith(getUsers)
  })

  it('filters the option list as the user types', async () => {
    const user = userEvent.setup()
    renderWithProviders(<EndpointPicker projectId={projectId} value={null} onSelect={vi.fn()} />)

    await user.click(screen.getByLabelText('Search endpoints'))
    await waitFor(() =>
      expect(screen.getByRole('button', { name: `${postUsers.method} ${postUsers.path}` })).toBeInTheDocument(),
    )

    await user.type(screen.getByLabelText('Search endpoints'), 'GET')

    expect(screen.getByRole('button', { name: `${getUsers.method} ${getUsers.path}` })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: `${postUsers.method} ${postUsers.path}` })).not.toBeInTheDocument()
  })

  it('shows a "no endpoints found" message when the search matches nothing', async () => {
    const user = userEvent.setup()
    renderWithProviders(<EndpointPicker projectId={projectId} value={null} onSelect={vi.fn()} />)

    await user.click(screen.getByLabelText('Search endpoints'))
    await user.type(screen.getByLabelText('Search endpoints'), 'no-such-endpoint-xyz')

    expect(await screen.findByText('No endpoints found.')).toBeInTheDocument()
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
})
