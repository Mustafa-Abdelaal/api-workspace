import { beforeEach, describe, expect, it } from 'vitest'
import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { mockUser, setMockGlobalVariables, setMockVariableOverrides } from '@/test/handlers'
import type { Project } from '@/types/project'
import { GlobalVariablesPanel } from './GlobalVariablesPanel'

const API = 'http://localhost:8000/api'

const project: Project = {
  id: 'proj-1',
  name: 'Test Project',
  description: null,
  base_url: null,
  default_auth_type: 'none',
  default_auth_config: null,
  my_role: 'owner',
  my_can_edit: true,
  is_official: false,
  owner_name: 'Test User',
  member_count: 1,
  is_verified: false,
  created_at: '',
  updated_at: '',
}

const stamps = { created_at: '', updated_at: '' }

function filterBox() {
  return screen.getByRole('textbox', { name: 'Filter variables' })
}

describe('GlobalVariablesPanel name filter', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    server.use(http.get(`${API}/projects`, () => HttpResponse.json({ data: [project] })))
    setMockGlobalVariables([
      { key: 'token', value: 'a' },
      { key: 'api_token', value: 'b' },
      { key: 'baseurl_x', value: 'holds-tok' },
    ])
  })

  async function renderGlobal() {
    const user = userEvent.setup()
    renderWithProviders(<GlobalVariablesPanel />)
    await screen.findByDisplayValue('baseurl_x')
    return user
  }

  it('matches names only, ignoring case', async () => {
    const user = await renderGlobal()

    await user.type(filterBox(), 'TOK')

    expect(screen.getByDisplayValue('token')).toBeInTheDocument()
    expect(screen.getByDisplayValue('api_token')).toBeInTheDocument()
    // Its value holds "tok", its name does not.
    expect(screen.queryByDisplayValue('baseurl_x')).not.toBeInTheDocument()
  })

  it('restores every row on Escape and on the clear button', async () => {
    const user = await renderGlobal()

    await user.type(filterBox(), 'api')
    await user.keyboard('{Escape}')
    expect(filterBox()).toHaveValue('')
    expect(screen.getByDisplayValue('baseurl_x')).toBeInTheDocument()

    await user.type(filterBox(), 'api')
    await user.click(screen.getByRole('button', { name: 'Clear filter' }))
    expect(screen.getByDisplayValue('baseurl_x')).toBeInTheDocument()
    expect(filterBox()).toHaveFocus()
  })

  it('says No match when the section has rows and none match', async () => {
    const user = await renderGlobal()

    await user.type(filterBox(), 'zzz')

    expect(screen.getByText('No match')).toBeInTheDocument()
    expect(screen.queryByDisplayValue('token')).not.toBeInTheDocument()
    expect(screen.queryByText('No global variables yet. Add one below.')).not.toBeInTheDocument()
  })

  it('shows a pending row that does not match the filter', async () => {
    const user = await renderGlobal()
    await user.type(filterBox(), 'tok')

    await user.click(screen.getByRole('button', { name: /add variable/i }))

    // The two matches plus the new, still empty row.
    expect(screen.getAllByLabelText('Variable name')).toHaveLength(3)
  })

  it('filters my overrides, and clears the filter to show a jumped-to override', async () => {
    useUIStore.setState({ selectedProjectId: 'proj-1' })
    setMockVariableOverrides('proj-1', [{ key: 'username', value: 'me' }])
    const user = await renderGlobal()
    await screen.findByLabelText('Remove override of username')

    await user.type(filterBox(), 'tok')
    expect(screen.queryByLabelText('Remove override of username')).not.toBeInTheDocument()
    expect(screen.getByText('No match')).toBeInTheDocument()

    act(() => { useUIStore.getState().focusVariableOverride('username', null) })

    expect(filterBox()).toHaveValue('')
    expect(screen.getByLabelText('Remove override of username')).toBeInTheDocument()
  })

  it('clears the filter and focuses a global variable reached by search', async () => {
    const user = await renderGlobal()
    await user.type(filterBox(), 'tok')

    act(() => { useUIStore.getState().focusGlobalVariable('baseurl_x') })

    expect(filterBox()).toHaveValue('')
    await waitFor(() => expect(screen.getByDisplayValue('baseurl_x')).toHaveFocus())
  })

  it('filters project and environment rows, keeping the environment header', async () => {
    useUIStore.setState({ selectedProjectId: 'proj-1', globalVariablesPanelTab: 'project' })
    server.use(
      http.get(`${API}/projects/proj-1/variables`, () =>
        HttpResponse.json({
          data: [
            { id: 'pv-1', project_id: 'proj-1', key: 'region', value: 'eu', ...stamps },
            { id: 'pv-2', project_id: 'proj-1', key: 'tenant', value: 'acme', ...stamps },
          ],
        }),
      ),
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({
          data: [{ id: 'env-1', project_id: 'proj-1', name: 'Staging', is_active: false, is_local: false, expires_at: null, ...stamps }],
        }),
      ),
      http.get(`${API}/environments/env-1/variables`, () =>
        HttpResponse.json({ data: [{ id: 'ev-1', environment_id: 'env-1', key: 'token', value: 'x', ...stamps }] }),
      ),
    )
    const user = userEvent.setup()
    renderWithProviders(<GlobalVariablesPanel />)
    await screen.findByDisplayValue('region')
    await user.click(await screen.findByText('Staging'))
    await screen.findByDisplayValue('token')

    // A project variable name hides the environment's own row and keeps its default row.
    await user.type(filterBox(), 'ten')
    expect(screen.getByDisplayValue('tenant')).toBeInTheDocument()
    expect(screen.queryByDisplayValue('region')).not.toBeInTheDocument()
    expect(screen.queryByDisplayValue('token')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Set tenant for Staging' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Set region for Staging' })).not.toBeInTheDocument()

    await user.clear(filterBox())
    await user.type(filterBox(), 'zzz')
    expect(screen.getByText('Staging')).toBeInTheDocument()
    // Once for the project variables, once for the environment.
    expect(screen.getAllByText('No match')).toHaveLength(2)
    expect(screen.queryByText('No variables yet.')).not.toBeInTheDocument()

    act(() => { useUIStore.getState().focusVariablesPanelOnKey('token', 'proj-1', 'env-1') })

    expect(filterBox()).toHaveValue('')
    await waitFor(() => expect(screen.getByDisplayValue('token')).toHaveFocus())
  })
})
