import { describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { mockUser, mockProjects, mockEndpoints } from '@/test/handlers'
import { GlobalEndpointSearchResults } from './GlobalEndpointSearchResults'

const API = 'http://localhost:8000/api'
const [projectA, projectB] = mockProjects

function renderResults(query: string, onSelect = vi.fn()) {
  useAuthStore.setState({ token: 'valid-token', user: mockUser })
  return { onSelect, ...renderWithProviders(<GlobalEndpointSearchResults query={query} onSelect={onSelect} />) }
}

describe('GlobalEndpointSearchResults (Phase 6.2 P2-5)', () => {
  it('shows a skeleton while the project list is loading', () => {
    server.use(http.get(`${API}/projects`, () => new Promise(() => undefined)))
    renderResults('user')
    expect(screen.getAllByRole('status').length).toBeGreaterThan(0)
  })

  it('shows a no-match message when nothing matches in any project', async () => {
    renderResults('zzznomatch')
    expect(await screen.findByText('No matching endpoints in any project.')).toBeInTheDocument()
  })

  it('surfaces a match belonging to a project other than the first, labeled with its project name', async () => {
    server.use(
      http.get(`${API}/projects/${projectB.id}/endpoints`, () =>
        HttpResponse.json({ data: [{ ...mockEndpoints[0], id: 'ep-in-beta', project_id: projectB.id, path: '/widgets', name: null }] }),
      ),
    )
    renderResults('widget')
    expect(await screen.findByText('/widgets')).toBeInTheDocument()
    expect(screen.getByText(projectB.name)).toBeInTheDocument()
  })

  it('surfaces matches from multiple projects at once', async () => {
    server.use(
      http.get(`${API}/projects/${projectA.id}/endpoints`, () =>
        HttpResponse.json({ data: [{ ...mockEndpoints[0], id: 'ep-in-alpha', project_id: projectA.id, path: '/widgets-a', name: null }] }),
      ),
      http.get(`${API}/projects/${projectB.id}/endpoints`, () =>
        HttpResponse.json({ data: [{ ...mockEndpoints[0], id: 'ep-in-beta', project_id: projectB.id, path: '/widgets-b', name: null }] }),
      ),
    )
    renderResults('widget')
    expect(await screen.findByText('/widgets-a')).toBeInTheDocument()
    expect(screen.getByText('/widgets-b')).toBeInTheDocument()
  })

  it('calls onSelect with the matched endpoint and its owning project when clicked', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/${projectB.id}/endpoints`, () =>
        HttpResponse.json({ data: [{ ...mockEndpoints[0], id: 'ep-in-beta', project_id: projectB.id, path: '/widgets', name: null }] }),
      ),
    )
    const { onSelect } = renderResults('widget')
    const row = await screen.findByRole('button', { name: /widgets/i })
    await user.click(row)
    await waitFor(() =>
      expect(onSelect).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'ep-in-beta', path: '/widgets' }),
        expect.objectContaining({ id: projectB.id }),
      ),
    )
  })
})
