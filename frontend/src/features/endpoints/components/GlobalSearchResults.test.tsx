import { describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { mockUser, mockProjects, mockEndpoints, mockResources, mockScenarioSuites } from '@/test/handlers'
import { GlobalSearchResults } from './GlobalSearchResults'

const API = 'http://localhost:8000/api'
const [projectA, projectB] = mockProjects

const mockEnvironment = {
  id: 'env-in-beta',
  project_id: projectB.id,
  name: 'Staging',
  is_active: false,
  created_at: '2026-01-01T00:00:00.000000Z',
  updated_at: '2026-01-01T00:00:00.000000Z',
}

function renderResults(query: string, overrides: Partial<Parameters<typeof GlobalSearchResults>[0]> = {}) {
  useAuthStore.setState({ token: 'valid-token', user: mockUser })
  const onSelectEndpoint = vi.fn()
  const onSelectResource = vi.fn()
  const onSelectWorkflow = vi.fn()
  const onSelectEnvironment = vi.fn()
  const rendered = renderWithProviders(
    <GlobalSearchResults
      query={query}
      onSelectEndpoint={onSelectEndpoint}
      onSelectResource={onSelectResource}
      onSelectWorkflow={onSelectWorkflow}
      onSelectEnvironment={onSelectEnvironment}
      {...overrides}
    />,
  )
  return { onSelectEndpoint, onSelectResource, onSelectWorkflow, onSelectEnvironment, ...rendered }
}

describe('GlobalSearchResults (2026-08-21 UX audit — broadened Ctrl+K search)', () => {
  it('shows a skeleton while the project list is loading', () => {
    server.use(http.get(`${API}/projects`, () => new Promise(() => undefined)))
    renderResults('user')
    expect(screen.getAllByRole('status').length).toBeGreaterThan(0)
  })

  it('shows a no-match message when nothing matches in any project or entity type', async () => {
    renderResults('zzznomatch')
    expect(await screen.findByText('No matching results in any project.')).toBeInTheDocument()
  })

  it('surfaces an endpoint match belonging to a project other than the first, labeled with its project name', async () => {
    server.use(
      http.get(`${API}/projects/${projectB.id}/endpoints`, () =>
        HttpResponse.json({ data: [{ ...mockEndpoints[0], id: 'ep-in-beta', project_id: projectB.id, path: '/widgets', name: null }] }),
      ),
    )
    renderResults('widget')
    expect(await screen.findByText('/widgets')).toBeInTheDocument()
    expect(screen.getByText(projectB.name)).toBeInTheDocument()
  })

  it('calls onSelectEndpoint with the matched endpoint and its owning project when clicked', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/${projectB.id}/endpoints`, () =>
        HttpResponse.json({ data: [{ ...mockEndpoints[0], id: 'ep-in-beta', project_id: projectB.id, path: '/widgets', name: null }] }),
      ),
    )
    const { onSelectEndpoint } = renderResults('widget')
    const row = await screen.findByRole('button', { name: /widgets/i })
    await user.click(row)
    await waitFor(() =>
      expect(onSelectEndpoint).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'ep-in-beta', path: '/widgets' }),
        expect.objectContaining({ id: projectB.id }),
      ),
    )
  })

  it('surfaces a matching Resource and calls onSelectResource on click', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/${projectA.id}/resources`, () => HttpResponse.json({ data: mockResources })),
    )
    const { onSelectResource } = renderResults('UserResource')
    const row = await screen.findByRole('button', { name: /UserResource/i })
    await user.click(row)
    await waitFor(() =>
      expect(onSelectResource).toHaveBeenCalledWith(
        expect.objectContaining({ id: mockResources[0].id, name: 'UserResource' }),
        expect.objectContaining({ id: projectA.id }),
      ),
    )
  })

  it('surfaces a matching Workflow and calls onSelectWorkflow on click', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/${projectA.id}/scenario-suites`, () => HttpResponse.json({ data: mockScenarioSuites })),
    )
    const { onSelectWorkflow } = renderResults('Coupon Race')
    const row = await screen.findByRole('button', { name: /Coupon Race/i })
    await user.click(row)
    await waitFor(() =>
      expect(onSelectWorkflow).toHaveBeenCalledWith(
        expect.objectContaining({ id: mockScenarioSuites[0].id, name: 'Coupon Race' }),
        expect.objectContaining({ id: projectA.id }),
      ),
    )
  })

  it('surfaces a matching Environment and calls onSelectEnvironment on click', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/${projectB.id}/environments`, () => HttpResponse.json({ data: [mockEnvironment] })),
    )
    const { onSelectEnvironment } = renderResults('Staging')
    const row = await screen.findByRole('button', { name: /Staging/i })
    await user.click(row)
    await waitFor(() =>
      expect(onSelectEnvironment).toHaveBeenCalledWith(
        expect.objectContaining({ id: mockEnvironment.id, name: 'Staging' }),
        expect.objectContaining({ id: projectB.id }),
      ),
    )
  })

  it('surfaces matches of different entity types at once', async () => {
    server.use(
      http.get(`${API}/projects/${projectA.id}/resources`, () => HttpResponse.json({ data: mockResources })),
      http.get(`${API}/projects/${projectA.id}/scenario-suites`, () => HttpResponse.json({ data: mockScenarioSuites })),
    )
    renderResults('e')
    expect(await screen.findByText('UserResource')).toBeInTheDocument()
    expect(screen.getByText('AdminResource')).toBeInTheDocument()
    expect(screen.getByText('Coupon Race')).toBeInTheDocument()
  })
})
