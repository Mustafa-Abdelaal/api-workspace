import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { mockProjects, mockUser } from '@/test/handlers'
import { resetUIStore, setChosenNoEnvironment, useUIStore } from '@/lib/store'
import { environmentListQueryKey, environmentVariableQueryKey } from '@/features/variables/queries/useEnvironments'
import { SaveScratchpadDialog } from './SaveScratchpadDialog'
import type { Project } from '@/types/project'

const API = 'http://localhost:8000/api'
const project: Project = { ...mockProjects[0], base_url: '{{apiHost}}', default_auth_type: 'bearer' }
const env = (id: string, name: string, isActive = false) => ({
  id, project_id: project.id, name, is_active: isActive, is_local: false, expires_at: null, created_at: '', updated_at: '',
})
const apiHostRow = (envId: string, value: string) => ({
  id: `var-${envId}`, environment_id: envId, key: 'apiHost', value, created_at: '', updated_at: '',
})

function useProjectsAndEnvironments(projects: Project[], devName = 'dev') {
  server.use(
    http.get(`${API}/projects`, () => HttpResponse.json({ data: projects })),
    http.get(`${API}/projects/:projectId/environments`, () =>
      HttpResponse.json({ data: [env('env-staging', 'staging', true), env('env-dev', devName)] }),
    ),
    http.get(`${API}/environments/:envId/variables`, ({ params }) =>
      HttpResponse.json({
        data: [apiHostRow(params.envId as string, params.envId === 'env-dev' ? 'http://localhost:5199' : 'https://staging.example.com')],
      }),
    ),
  )
}

function captureCreate() {
  const bodies: Array<Record<string, unknown>> = []
  server.use(
    http.post(`${API}/projects/:projectId/endpoints`, async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>
      bodies.push(body)
      return HttpResponse.json({
        data: {
          id: 'ep-saved', project_id: project.id, folder_id: null, resource_id: null, request_schema_id: null,
          response_shape: 'single', response_wrapped: true, order: 0, method: body.method, path: body.path,
          name: body.name, description: null, notes: null, field_notes: null, auth_type: body.auth_type,
          auth_config: null, query_params: body.query_params, headers: body.headers, body: body.body,
          body_mode: body.body_mode, path_params: null, is_local: false, source: null, created_at: '', updated_at: '',
        },
      }, { status: 201 })
    }),
  )
  return bodies
}

describe('SaveScratchpadDialog', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('saves inheriting project auth, relative to the Base URL, and selects the environment that resolves the host', async () => {
    useProjectsAndEnvironments([project])
    const bodies = captureCreate()
    let activated: string | null = null
    server.use(http.post(`${API}/environments/:id/activate`, ({ params }) => {
      activated = params.id as string
      return HttpResponse.json({ data: env(params.id as string, 'dev', true) })
    }))
    useUIStore.setState({
      selectedProjectId: project.id,
      activeEnvironmentId: null,
      requestDrafts: {
        scratchpad: {
          method: 'GET',
          url: 'http://localhost:5199/books?page=2',
          headers: [{ id: 'h1', key: 'Accept', value: 'application/json', enabled: true }],
          body: '',
          waitSeconds: 90,
        },
      },
    })
    const user = userEvent.setup()
    const { queryClient } = renderWithProviders(<SaveScratchpadDialog tabId="scratchpad" open onOpenChange={() => {}} />)
    await waitFor(() => expect(queryClient.getQueryData(environmentListQueryKey(project.id))).toBeDefined())
    await waitFor(() => expect(queryClient.getQueryData(environmentVariableQueryKey('env-dev'))).toBeDefined())

    const dialog = await screen.findByRole('dialog', { name: 'Save as Endpoint' })
    expect(await within(dialog).findByText(/Saving selects the/)).toHaveTextContent(
      'Saving selects the dev environment, where the Base URL is http://localhost:5199.',
    )
    expect(within(dialog).getByText('Authentication: inherited from the project (Bearer Token).')).toBeInTheDocument()
    expect(within(dialog).queryByText('PROD')).not.toBeInTheDocument()

    const name = within(dialog).getByLabelText('Name')
    expect(name).toHaveValue('/books')
    await user.clear(name)
    await user.type(name, 'List books')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(bodies).toHaveLength(1))
    expect(bodies[0]).toMatchObject({
      method: 'GET',
      path: '/books',
      name: 'List books',
      auth_type: 'inherit',
      auth_config: null,
      folder_id: null,
      wait_seconds: 90,
      query_params: [{ key: 'page', value: '2', enabled: true }],
      headers: [{ key: 'Accept', value: 'application/json', enabled: true }],
      body: null,
    })
    await waitFor(() => expect(activated).toBe('env-dev'))
    const state = useUIStore.getState()
    expect(state.activeEnvironmentId).toBe('env-dev')
    expect(state.activeTabId).toBe('ep-saved')
    expect(state.selectedProjectId).toBe(project.id)
  })

  it('leaves the selected environment alone when it already resolves the host', async () => {
    useProjectsAndEnvironments([project])
    const bodies = captureCreate()
    useUIStore.setState({
      selectedProjectId: project.id,
      activeEnvironmentId: 'env-staging',
      requestDrafts: { scratchpad: { method: 'GET', url: 'https://staging.example.com/books', headers: [], body: '' } },
    })
    const user = userEvent.setup()
    const { queryClient } = renderWithProviders(<SaveScratchpadDialog tabId="scratchpad" open onOpenChange={() => {}} />)
    await waitFor(() => expect(queryClient.getQueryData(environmentVariableQueryKey('env-staging'))).toBeDefined())

    const dialog = await screen.findByRole('dialog', { name: 'Save as Endpoint' })
    await within(dialog).findByText('https://staging.example.com')
    expect(within(dialog).queryByText(/Saving selects the/)).not.toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(bodies).toHaveLength(1))
    expect(bodies[0]).toMatchObject({ path: '/books', name: '/books' })
    expect(useUIStore.getState().activeEnvironmentId).toBe('env-staging')
  })

  it('keeps the full URL when the project has no Base URL, and saves the Form body', async () => {
    const bodies = captureCreate()
    useUIStore.setState({
      selectedProjectId: mockProjects[1].id,
      requestDrafts: { scratchpad: { method: 'POST', url: 'https://other.test/orders', headers: [], body: '' } },
      formRows: { scratchpad: [{ id: 'r1', key: 'qty', value: '2', enabled: true }] },
    })
    const user = userEvent.setup()
    renderWithProviders(<SaveScratchpadDialog tabId="scratchpad" open onOpenChange={() => {}} />)

    const dialog = await screen.findByRole('dialog', { name: 'Save as Endpoint' })
    expect(await within(dialog).findByText(/This project has no Base URL, so the full URL is kept/)).toBeInTheDocument()
    expect(within(dialog).getByText(/Authentication: inherited from the project/)).not.toHaveTextContent('sent to')
    expect(within(dialog).getByLabelText('Name')).toHaveValue('/orders')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(bodies).toHaveLength(1))
    expect(bodies[0]).toMatchObject({
      path: 'https://other.test/orders',
      auth_type: 'inherit',
      body: JSON.stringify({ qty: '2' }, null, 2),
      body_mode: 'form',
    })
    expect(useUIStore.getState().selectedProjectId).toBe(mockProjects[1].id)
  })

  it('saves no auth for a full URL off the project\'s Base URL, so its credentials never go to that host', async () => {
    useProjectsAndEnvironments([project])
    const bodies = captureCreate()
    useUIStore.setState({
      selectedProjectId: project.id,
      activeEnvironmentId: 'env-dev',
      requestDrafts: { scratchpad: { method: 'GET', url: 'https://httpbin.org/anything', headers: [], body: '' } },
    })
    const user = userEvent.setup()
    renderWithProviders(<SaveScratchpadDialog tabId="scratchpad" open onOpenChange={() => {}} />)

    const dialog = await screen.findByRole('dialog', { name: 'Save as Endpoint' })
    expect(await within(dialog).findByText(/Authentication: none\. This URL isn't on the project's Base URL/)).toBeInTheDocument()
    await user.click(await within(dialog).findByRole('button', { name: 'Save' }))

    await waitFor(() => expect(bodies).toHaveLength(1))
    expect(bodies[0]).toMatchObject({ path: 'https://httpbin.org/anything', auth_type: 'none', auth_config: null })
  })

  it('leaves an Authorization header out of the saved endpoint and says so', async () => {
    useProjectsAndEnvironments([project])
    const bodies = captureCreate()
    useUIStore.setState({
      selectedProjectId: project.id,
      activeEnvironmentId: 'env-dev',
      requestDrafts: {
        scratchpad: {
          method: 'GET',
          url: 'http://localhost:5199/books',
          headers: [
            { id: 'h1', key: 'authorization', value: 'Bearer pasted-token', enabled: true },
            { id: 'h2', key: 'Authorization ', value: 'Basic old', enabled: false },
            { id: 'h3', key: 'Accept', value: 'application/json', enabled: true },
          ],
          body: '',
        },
      },
    })
    const user = userEvent.setup()
    renderWithProviders(<SaveScratchpadDialog tabId="scratchpad" open onOpenChange={() => {}} />)

    const dialog = await screen.findByRole('dialog', { name: 'Save as Endpoint' })
    expect(await within(dialog).findByText("Your Authorization header isn't saved: the endpoint uses the project's auth.")).toBeInTheDocument()
    await user.click(await within(dialog).findByRole('button', { name: 'Save' }))

    await waitFor(() => expect(bodies).toHaveLength(1))
    expect(bodies[0]).toMatchObject({ auth_type: 'inherit', headers: [{ key: 'Accept', value: 'application/json', enabled: true }] })
    expect(JSON.stringify(bodies[0])).not.toContain('pasted-token')
  })

  it('points to Project Settings when the project has no auth set', async () => {
    useProjectsAndEnvironments([{ ...project, default_auth_type: 'none' }])
    useUIStore.setState({
      selectedProjectId: project.id,
      activeEnvironmentId: 'env-dev',
      requestDrafts: { scratchpad: { method: 'GET', url: 'http://localhost:5199/books', headers: [], body: '' } },
    })
    const user = userEvent.setup()
    const onOpenChange = vi.fn()
    renderWithProviders(<SaveScratchpadDialog tabId="scratchpad" open onOpenChange={onOpenChange} />)

    const dialog = await screen.findByRole('dialog', { name: 'Save as Endpoint' })
    expect(await within(dialog).findByText(/which has no auth set/)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Project Settings → Auth' }))
    expect(useUIStore.getState().activeTabId).toBe(project.id)
    expect(useUIStore.getState().activeProjectSettingsSubTab[project.id]).toBe('auth')
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('tags a production-like environment it will select', async () => {
    useProjectsAndEnvironments([project], 'prod-eu')
    useUIStore.setState({
      selectedProjectId: project.id,
      activeEnvironmentId: null,
      requestDrafts: { scratchpad: { method: 'GET', url: 'http://localhost:5199/books', headers: [], body: '' } },
    })
    renderWithProviders(<SaveScratchpadDialog tabId="scratchpad" open onOpenChange={() => {}} />)

    const dialog = await screen.findByRole('dialog', { name: 'Save as Endpoint' })
    expect(await within(dialog).findByText(/Saving selects the/)).toHaveTextContent('Saving selects the prod-eu PROD environment')
  })

  it('decides the switch in another project from what the top bar would select there', async () => {
    const other: Project = { ...mockProjects[1], base_url: '{{apiHost}}', default_auth_type: 'bearer' }
    useProjectsAndEnvironments([other])
    captureCreate()
    server.use(http.post(`${API}/environments/:id/activate`, ({ params }) =>
      HttpResponse.json({ data: env(params.id as string, 'dev', true) }),
    ))
    // This account chose "No Environment" in the other project, so nothing resolves {{apiHost}} there.
    setChosenNoEnvironment(other.id, true)
    useUIStore.setState({
      selectedProjectId: mockProjects[0].id,
      activeEnvironmentId: 'env-from-alpha',
      requestDrafts: { scratchpad: { method: 'GET', url: 'https://staging.example.com/books', headers: [], body: '' } },
    })
    const user = userEvent.setup()
    renderWithProviders(<SaveScratchpadDialog tabId="scratchpad" open onOpenChange={() => {}} />)

    const dialog = await screen.findByRole('dialog', { name: 'Save as Endpoint' })
    expect(await within(dialog).findByText(/Saving selects the/)).toHaveTextContent('Saving selects the staging environment')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(useUIStore.getState().activeEnvironmentId).toBe('env-staging'))
    expect(useUIStore.getState().selectedProjectId).toBe(other.id)
    setChosenNoEnvironment(other.id, false)
  })

  it('waits for the environments before Save is enabled', async () => {
    useProjectsAndEnvironments([project])
    server.use(http.get(`${API}/environments/:envId/variables`, () => new Promise<never>(() => {})))
    useUIStore.setState({
      selectedProjectId: project.id,
      requestDrafts: { scratchpad: { method: 'GET', url: 'http://localhost:5199/books', headers: [], body: '' } },
    })
    renderWithProviders(<SaveScratchpadDialog tabId="scratchpad" open onOpenChange={() => {}} />)

    const dialog = await screen.findByRole('dialog', { name: 'Save as Endpoint' })
    expect(await within(dialog).findByRole('button', { name: 'Checking environments…' })).toBeDisabled()
  })

  it('names the host a project with no Base URL sends its auth to', async () => {
    server.use(http.get(`${API}/projects`, () =>
      HttpResponse.json({ data: [{ ...mockProjects[0], default_auth_type: 'bearer' }] }),
    ))
    useUIStore.setState({
      selectedProjectId: mockProjects[0].id,
      requestDrafts: { scratchpad: { method: 'GET', url: 'https://other.test/orders', headers: [], body: '' } },
    })
    renderWithProviders(<SaveScratchpadDialog tabId="scratchpad" open onOpenChange={() => {}} />)

    const dialog = await screen.findByRole('dialog', { name: 'Save as Endpoint' })
    expect(await within(dialog).findByText(/Authentication: inherited from the project/)).toHaveTextContent(
      'Authentication: inherited from the project (Bearer Token), sent to other.test.',
    )
  })

  it('says so when the user can edit no project', async () => {
    server.use(http.get(`${API}/projects`, () => HttpResponse.json({ data: [{ ...mockProjects[0], my_can_edit: false }] })))
    useUIStore.setState({
      requestDrafts: { scratchpad: { method: 'GET', url: 'https://other.test/x', headers: [], body: '' } },
    })
    renderWithProviders(<SaveScratchpadDialog tabId="scratchpad" open onOpenChange={() => {}} />)

    const dialog = await screen.findByRole('dialog', { name: 'Save as Endpoint' })
    expect(await within(dialog).findByText(/You need a project you can edit/)).toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: 'Save' })).not.toBeInTheDocument()
  })

  it('shows the server’s validation message', async () => {
    server.use(http.post(`${API}/projects/:projectId/endpoints`, () =>
      HttpResponse.json({ message: 'Invalid.', errors: { path: ['The path is too long.'] } }, { status: 422 }),
    ))
    useUIStore.setState({
      selectedProjectId: mockProjects[0].id,
      requestDrafts: { scratchpad: { method: 'GET', url: 'https://other.test/x', headers: [], body: '' } },
    })
    const user = userEvent.setup()
    renderWithProviders(<SaveScratchpadDialog tabId="scratchpad" open onOpenChange={() => {}} />)

    const dialog = await screen.findByRole('dialog', { name: 'Save as Endpoint' })
    await user.click(await within(dialog).findByRole('button', { name: 'Save' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('The path is too long.')
  })
})
