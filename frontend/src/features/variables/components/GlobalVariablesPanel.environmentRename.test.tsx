import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/sakuga/playUndo', () => ({ playUndo: vi.fn() }))
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { mockUser } from '@/test/handlers'
import type { Environment } from '@/types/variable'
import type { Project, ProjectRole } from '@/types/project'
import { GlobalVariablesPanel } from './GlobalVariablesPanel'

const API = 'http://localhost:8000/api'
const LOCAL_RESERVED =
  '"local" is reserved for each member\'s private local environment. Pick another name.'

function mockProject(myRole: ProjectRole | null): Project {
  return {
    id: 'proj-1',
    name: 'Test Project',
    description: null,
    base_url: null,
    default_auth_type: 'none',
    default_auth_config: null,
    my_role: myRole,
    my_can_edit: myRole === 'owner' || myRole === 'backend',
    is_official: false,
    owner_name: 'Test User',
    member_count: 1,
    is_verified: false,
    created_at: '',
    updated_at: '',
  }
}

function renderPanel() {
  return renderWithProviders(<GlobalVariablesPanel />)
}

function makeEnv(id: string, name: string): Environment {
  return { id, project_id: 'proj-1', name, is_active: false, is_local: false, expires_at: null, created_at: '', updated_at: '' }
}

/** Opens the Project tab with one environment "Staging". */
async function openStaging() {
  const user = userEvent.setup()
  server.use(
    http.get(`${API}/projects/proj-1/environments`, () =>
      HttpResponse.json({ data: [makeEnv('env-1', 'Staging')] }),
    ),
  )
  useUIStore.setState({ selectedProjectId: 'proj-1' })
  renderPanel()
  await user.click(screen.getByRole('tab', { name: 'Project' }))
  await waitFor(() => expect(screen.getByText('Staging')).toBeInTheDocument())
  return user
}

describe('GlobalVariablesPanel environment rename', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    server.use(
      http.get(`${API}/projects`, () => HttpResponse.json({ data: [mockProject('owner')] })),
    )
  })

  it('renaming to "local" shows the server\'s message and keeps the text', async () => {
    const user = await openStaging()
    server.use(
      http.put(`${API}/environments/env-1`, () =>
        HttpResponse.json(
          { message: 'The given data was invalid.', errors: { name: [LOCAL_RESERVED] } },
          { status: 422 },
        ),
      ),
    )

    await user.dblClick(screen.getByText('Staging'))
    const input = await screen.findByRole('textbox', { name: 'Environment name' })
    await user.clear(input)
    await user.type(input, 'local')
    await user.keyboard('{Enter}')

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(LOCAL_RESERVED)
    expect(input).toHaveValue('local')

    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Environment name' })).not.toBeInTheDocument())
    expect(screen.getByText('Staging')).toBeInTheDocument()
  })

  it('after the message, a valid name saves', async () => {
    const user = await openStaging()
    const bodies: { name: string }[] = []
    let call = 0
    server.use(
      http.put(`${API}/environments/env-1`, async ({ request }) => {
        const body = (await request.json()) as { name: string }
        bodies.push(body)
        call += 1
        if (call === 1) {
          return HttpResponse.json(
            { message: 'The given data was invalid.', errors: { name: [LOCAL_RESERVED] } },
            { status: 422 },
          )
        }
        return HttpResponse.json({ data: makeEnv('env-1', body.name) })
      }),
    )

    await user.dblClick(screen.getByText('Staging'))
    const input = await screen.findByRole('textbox', { name: 'Environment name' })
    await user.clear(input)
    await user.type(input, 'local')
    await user.keyboard('{Enter}')
    await screen.findByRole('alert')

    await user.clear(input)
    await user.type(input, 'Production')
    await user.keyboard('{Enter}')

    await waitFor(() => expect(bodies).toHaveLength(2))
    expect(bodies[1]).toEqual({ name: 'Production' })
    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Environment name' })).not.toBeInTheDocument())
  })

  it('"Local" with a capital still saves', async () => {
    const user = await openStaging()
    const bodies: { name: string }[] = []
    server.use(
      http.put(`${API}/environments/env-1`, async ({ request }) => {
        const body = (await request.json()) as { name: string }
        bodies.push(body)
        return HttpResponse.json({ data: makeEnv('env-1', body.name) })
      }),
    )

    await user.dblClick(screen.getByText('Staging'))
    const input = await screen.findByRole('textbox', { name: 'Environment name' })
    await user.clear(input)
    await user.type(input, 'Local')
    await user.keyboard('{Enter}')

    await waitFor(() => expect(bodies).toHaveLength(1))
    expect(bodies[0]).toEqual({ name: 'Local' })
    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Environment name' })).not.toBeInTheDocument())
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})