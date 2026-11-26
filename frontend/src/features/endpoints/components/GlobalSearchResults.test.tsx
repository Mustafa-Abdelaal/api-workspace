import type { ComponentProps } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { resetUIStore, useUIStore, type RecentSend } from '@/lib/store'
import { mockUser, mockProjects, mockEndpoints, mockResources, mockScenarioSuites, setMockGlobalVariables } from '@/test/handlers'
import { GlobalSearchResults } from './GlobalSearchResults'

const API = 'http://localhost:8000/api'
const [projectA, projectB] = mockProjects

const recentSend: RecentSend = {
  id: 'hist-1',
  endpointId: 'ep-sent',
  projectId: projectA.id,
  method: 'POST',
  name: 'Create widget',
  url: 'https://api.example.com/widgets',
  status: 201,
  sentAt: '2026-11-26T10:00:00.000Z',
  environmentName: 'Staging',
}

const mockEnvironment = {
  id: 'env-in-beta',
  project_id: projectB.id,
  name: 'Staging',
  is_active: false,
  created_at: '2026-01-01T00:00:00.000000Z',
  updated_at: '2026-01-01T00:00:00.000000Z',
}

function renderResults(query: string, overrides: Partial<ComponentProps<typeof GlobalSearchResults>> = {}) {
  useAuthStore.setState({ token: 'valid-token', user: mockUser })
  const onSelectEndpoint = vi.fn()
  const onSelectResource = vi.fn()
  const onSelectWorkflow = vi.fn()
  const onSelectEnvironment = vi.fn()
  const onSelectProject = vi.fn()
  const onSelectAction = vi.fn()
  const onSelectVariable = vi.fn()
  const onSelectSend = vi.fn()
  const onExitToInput = vi.fn()
  const onClose = vi.fn()
  const rendered = renderWithProviders(
    <GlobalSearchResults
      query={query}
      theme="dark"
      onSelectEndpoint={onSelectEndpoint}
      onSelectResource={onSelectResource}
      onSelectWorkflow={onSelectWorkflow}
      onSelectEnvironment={onSelectEnvironment}
      onSelectVariable={onSelectVariable}
      onSelectProject={onSelectProject}
      onSelectSend={onSelectSend}
      onSelectAction={onSelectAction}
      onExitToInput={onExitToInput}
      onClose={onClose}
      {...overrides}
    />,
  )
  return {
    onSelectEndpoint,
    onSelectResource,
    onSelectWorkflow,
    onSelectEnvironment,
    onSelectProject,
    onSelectAction,
    onSelectVariable,
    onSelectSend,
    onExitToInput,
    onClose,
    ...rendered,
  }
}

describe('GlobalSearchResults (2026-08-21 UX audit — broadened Ctrl+K search)', () => {
  beforeEach(() => resetUIStore())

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

  it('surfaces an environment variable labeled with its environment and project, and calls onSelectVariable with all three', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/${projectB.id}/environments`, () => HttpResponse.json({ data: [mockEnvironment] })),
      http.get(`${API}/environments/${mockEnvironment.id}/variables`, () =>
        HttpResponse.json({
          data: [{ id: 'var-1', environment_id: mockEnvironment.id, key: 'tenant_slug', value: 'acme', created_at: '', updated_at: '' }],
        }),
      ),
    )
    const { onSelectVariable } = renderResults('tenant')
    const row = await screen.findByRole('button', { name: /tenant_slug/i })
    expect(row).toHaveTextContent(`Staging · ${projectB.name}`)
    expect(row).toHaveTextContent('Variable')
    // Values are never previewed here — the Variables panel owns masking.
    expect(row).not.toHaveTextContent('acme')
    await user.click(row)
    expect(onSelectVariable).toHaveBeenCalledWith(
      expect.objectContaining({
        scope: 'environment',
        variable: expect.objectContaining({ key: 'tenant_slug' }),
        environment: expect.objectContaining({ id: mockEnvironment.id }),
        project: expect.objectContaining({ id: projectB.id }),
      }),
    )
  })

  it('does not fetch or search environment variables for a one-character query', async () => {
    let variableRequests = 0
    server.use(
      http.get(`${API}/projects/${projectB.id}/environments`, () => HttpResponse.json({ data: [mockEnvironment] })),
      http.get(`${API}/environments/${mockEnvironment.id}/variables`, () => {
        variableRequests += 1
        return HttpResponse.json({
          data: [{ id: 'var-1', environment_id: mockEnvironment.id, key: 'g', value: 'acme', created_at: '', updated_at: '' }],
        })
      }),
    )
    renderResults('g')
    expect(await screen.findByRole('button', { name: /Staging/i })).toBeInTheDocument()
    expect(screen.getAllByRole('button').some((b) => b.textContent?.includes('Variable'))).toBe(false)
    expect(variableRequests).toBe(0)
  })

  it('never surfaces the reserved baseUrl environment variable (it is the project Base URL)', async () => {
    server.use(
      http.get(`${API}/projects/${projectB.id}/environments`, () => HttpResponse.json({ data: [mockEnvironment] })),
      http.get(`${API}/environments/${mockEnvironment.id}/variables`, () =>
        HttpResponse.json({
          data: [{ id: 'var-b', environment_id: mockEnvironment.id, key: 'baseUrl', value: 'https://x', created_at: '', updated_at: '' }],
        }),
      ),
    )
    renderResults('baseUrl')
    expect(await screen.findByText('No matching results in any project.')).toBeInTheDocument()
  })

  it('surfaces one of your Global variables and calls onSelectVariable with scope global', async () => {
    const user = userEvent.setup()
    setMockGlobalVariables([{ key: 'my_personal_token', value: 'secret' }])
    const { onSelectVariable } = renderResults('personal')
    const row = await screen.findByRole('button', { name: /my_personal_token/i })
    expect(row).toHaveTextContent('Global (only you)')
    await user.click(row)
    expect(onSelectVariable).toHaveBeenCalledWith(
      expect.objectContaining({ scope: 'global', variable: expect.objectContaining({ key: 'my_personal_token' }) }),
    )
  })

  it('ranks every type in one list by match quality — an exact name first, whatever its type', async () => {
    server.use(
      http.get(`${API}/projects/${projectA.id}/endpoints`, () =>
        HttpResponse.json({ data: [{ ...mockEndpoints[0], id: 'ep-scatter', name: 'Create order item', path: '/x' }] }),
      ),
      http.get(`${API}/projects/${projectA.id}/scenario-suites`, () =>
        HttpResponse.json({ data: [{ ...mockScenarioSuites[0], id: 'suite-exact', name: 'Coi' }] }),
      ),
    )
    renderResults('coi')
    await screen.findByRole('button', { name: /Create order item/i })
    const rows = screen.getAllByRole('button')
    const workflowIndex = rows.findIndex((r) => r.textContent?.includes('Coi') && r.textContent.includes('Workflow'))
    const endpointIndex = rows.findIndex((r) => r.textContent?.includes('Create order item'))
    expect(workflowIndex).toBeGreaterThanOrEqual(0)
    expect(workflowIndex).toBeLessThan(endpointIndex)
  })

  it('matches the commands it is given instead of the default actions', async () => {
    const user = userEvent.setup()
    const { onSelectAction } = renderResults('send', {
      actions: [{ id: 'send-request', label: 'Send request', detail: 'POST /orders' }],
    })
    const row = await screen.findByRole('button', { name: /send request/i })
    expect(row).toHaveTextContent('POST /orders')
    await user.click(row)
    expect(onSelectAction).toHaveBeenCalledWith('send-request')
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

  it('surfaces context-free Actions results and calls onSelectAction with the action id on click', async () => {
    const user = userEvent.setup()
    const { onSelectAction } = renderResults('theme')
    const row = await screen.findByRole('button', { name: /toggle theme/i })
    await user.click(row)
    expect(onSelectAction).toHaveBeenCalledWith('toggle-theme')
  })

  it('shows the Moon icon for the theme action in light mode and Sun in dark mode', async () => {
    const { container, rerender } = renderResults('theme', { theme: 'dark' })
    expect(await screen.findByRole('button', { name: /toggle theme/i })).toBeInTheDocument()
    expect(container.querySelector('.lucide-sun')).toBeInTheDocument()

    rerender(
      <GlobalSearchResults
        query="theme"
        theme="light"
        onSelectEndpoint={vi.fn()}
        onSelectResource={vi.fn()}
        onSelectWorkflow={vi.fn()}
        onSelectEnvironment={vi.fn()}
        onSelectVariable={vi.fn()}
        onSelectProject={vi.fn()}
        onSelectSend={vi.fn()}
        onSelectAction={vi.fn()}
        onExitToInput={vi.fn()}
        onClose={vi.fn()}
      />,
    )
    expect(container.querySelector('.lucide-moon')).toBeInTheDocument()
  })

  it('does not surface Actions results for a query matching no action label', async () => {
    renderResults('zzznomatch')
    expect(await screen.findByText('No matching results in any project.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /toggle theme/i })).not.toBeInTheDocument()
  })

  it('surfaces a matching Project and calls onSelectProject on click', async () => {
    const user = userEvent.setup()
    const { onSelectProject } = renderResults('Beta Service')
    const row = await screen.findByRole('button', { name: /Beta Service/i })
    await user.click(row)
    expect(onSelectProject).toHaveBeenCalledWith(expect.objectContaining({ id: projectB.id, name: 'Beta Service' }))
  })

  it('lists a stored send for an open project as a Send row that loads it into Run', async () => {
    const user = userEvent.setup()
    useUIStore.setState({ recentSends: [recentSend] })
    const { onSelectSend } = renderResults('widget')

    const row = await screen.findByRole('button', { name: 'Load into Run: POST Create widget' })
    expect(row).toHaveTextContent('Send')
    expect(row).toHaveTextContent(recentSend.url)
    expect(row).toHaveTextContent(projectA.name)
    expect(row).toHaveTextContent('201')
    expect(row).toHaveAttribute('title', expect.stringContaining('Staging'))
    await user.click(row)
    expect(onSelectSend).toHaveBeenCalledWith(recentSend)
  })

  it('does not list a stored send whose project is not in the project list', async () => {
    useUIStore.setState({
      recentSends: [
        recentSend,
        {
          ...recentSend,
          id: 'hist-hidden',
          projectId: 'project-not-in-list',
          name: 'Zebra widget',
          url: 'https://x.test/zebra-widget',
        },
      ],
    })
    renderResults('widget')

    // Positive control: a send of a listed project is rendered, so the missing out-of-list row
    // proves the project filter rather than an empty result list.
    expect(await screen.findByRole('button', { name: 'Load into Run: POST Create widget' })).toHaveTextContent('Send')
    expect(screen.queryByRole('button', { name: 'Load into Run: POST Zebra widget' })).not.toBeInTheDocument()
  })

  it('ranks an endpoint above a send with the same name', async () => {
    server.use(
      http.get(`${API}/projects/${projectA.id}/endpoints`, () =>
        HttpResponse.json({
          data: [{ ...mockEndpoints[0], id: 'ep-same', project_id: projectA.id, name: 'Create widget', path: '/create-widget' }],
        }),
      ),
    )
    useUIStore.setState({ recentSends: [recentSend] })
    renderResults('Create widget')

    await waitFor(() => {
      const buttons = screen.getAllByRole('button')
      expect(buttons.some((b) => b.textContent?.includes('Create widget') && b.textContent.includes('Endpoint'))).toBe(true)
      expect(buttons.some((b) => b.textContent?.includes('Create widget') && b.textContent.includes('Send'))).toBe(true)
    })
    const buttons = screen.getAllByRole('button')
    const endpointIndex = buttons.findIndex((b) => b.textContent?.includes('Create widget') && b.textContent.includes('Endpoint'))
    const sendIndex = buttons.findIndex((b) => b.textContent?.includes('Create widget') && b.textContent.includes('Send'))
    expect(endpointIndex).toBeLessThan(sendIndex)
  })

  // ── Keyboard navigation (2026-08-21 UX audit follow-up) — a keyboard-only user could
  //    previously type a query here but had no way to select a result without a mouse.
  //    An empty query plus emptied fan-out queries below leaves only the deterministic
  //    Alpha API / Beta Service / New project / Toggle theme / Keyboard shortcuts set, in
  //    that DOM order, so ArrowDown/ArrowUp assertions don't depend on unrelated mock data.

  function emptyFanoutHandlers() {
    return [
      http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [] })),
      http.get(`${API}/projects/:projectId/resources`, () => HttpResponse.json({ data: [] })),
      http.get(`${API}/projects/:projectId/scenario-suites`, () => HttpResponse.json({ data: [] })),
      http.get(`${API}/projects/:projectId/environments`, () => HttpResponse.json({ data: [] })),
      http.get(`${API}/global-variables`, () => HttpResponse.json({ data: [] })),
    ]
  }

  it('moves real DOM focus between results with ArrowDown/ArrowUp', async () => {
    const user = userEvent.setup()
    server.use(...emptyFanoutHandlers())
    renderResults('')
    const alpha = await screen.findByRole('button', { name: /alpha api/i })
    const beta = screen.getByRole('button', { name: /beta service/i })
    alpha.focus()
    await user.keyboard('{ArrowDown}')
    expect(beta).toHaveFocus()
    await user.keyboard('{ArrowUp}')
    expect(alpha).toHaveFocus()
  })

  it('calls onExitToInput when ArrowUp is pressed on the first result', async () => {
    const user = userEvent.setup()
    server.use(...emptyFanoutHandlers())
    const { onExitToInput } = renderResults('')
    const alpha = await screen.findByRole('button', { name: /alpha api/i })
    alpha.focus()
    await user.keyboard('{ArrowUp}')
    expect(onExitToInput).toHaveBeenCalled()
  })

  it('activates the focused result on Enter via native button semantics', async () => {
    const user = userEvent.setup()
    const { onSelectAction } = renderResults('theme')
    const row = await screen.findByRole('button', { name: /toggle theme/i })
    row.focus()
    await user.keyboard('{Enter}')
    expect(onSelectAction).toHaveBeenCalledWith('toggle-theme')
  })

  it('calls onClose when Escape is pressed while focus is on a result', async () => {
    const user = userEvent.setup()
    const { onClose } = renderResults('theme')
    const row = await screen.findByRole('button', { name: /toggle theme/i })
    row.focus()
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalled()
  })
})
