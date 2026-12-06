import { beforeEach, describe, expect, it } from 'vitest'
import { http, HttpResponse } from 'msw'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { mockUser, setMockGlobalVariables } from '@/test/handlers'
import type { Project, ProjectRole } from '@/types/project'
import type { Environment } from '@/types/variable'
import { GlobalVariablesPanel } from './GlobalVariablesPanel'
import { VARIABLE_NAME_CELL, VARIABLE_VALUE_CELL } from './VariableRowParts'

const API = 'http://localhost:8000/api'

function makeEnv(id: string, name: string): Environment {
  return { id, project_id: 'proj-1', name, is_active: false, is_local: false, expires_at: null, created_at: '', updated_at: '' }
}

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

describe('VariableColumns', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    server.use(
      http.get(`${API}/projects`, () => HttpResponse.json({ data: [mockProject('owner')] })),
    )
  })

  it('exports a 2:3 name/value split with minimums', () => {
    expect(VARIABLE_NAME_CELL).toContain('flex-[2]')
    expect(VARIABLE_NAME_CELL).toContain('min-w-32')
    expect(VARIABLE_VALUE_CELL).toContain('flex-[3]')
    expect(VARIABLE_VALUE_CELL).toContain('min-w-0')

    for (const cell of [VARIABLE_NAME_CELL, VARIABLE_VALUE_CELL]) {
      expect(cell).not.toContain('shrink-0')
      expect(cell).not.toContain('w-32 ')
    }
  })

  it('global tab: a long name gets the proportional cell and a full-name tooltip', async () => {
    const key = 'a_really_long_variable_name_for_the_global_tab'
    setMockGlobalVariables([{ key, value: 'x' }])
    renderPanel()

    const nameField = await screen.findByDisplayValue(key)
    expect(nameField.className).toContain('flex-[2]')
    expect(nameField.className).toContain('min-w-32')
    expect(nameField).toHaveAttribute('title', key)

    const valueField = screen.getByRole('combobox', { name: 'Variable value' })
    expect(valueField.closest('span')?.className).toContain('flex-[3]')
  })

  it('project tab: name cell is proportional, also while adding', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [makeEnv('env-1', 'development')] }),
      ),
      http.get(`${API}/projects/proj-1/variables`, () =>
        HttpResponse.json({
          data: [{ id: 'pv-1', project_id: 'proj-1', key: 'region', value: 'eu', created_at: '', updated_at: '' }],
        }),
      ),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1' })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Project' }))
    const savedField = await screen.findByDisplayValue('region')
    expect(savedField.className).toContain('flex-[2]')
    expect(savedField.className).not.toMatch(/(^|\s)w-32(\s|$)/)
    expect(savedField).toHaveAttribute('title', 'region')

    await user.click(screen.getByRole('button', { name: 'Add Project Variable' }))
    const nameFields = screen.getAllByLabelText('Variable name')
    const draftField = nameFields[nameFields.length - 1]
    expect(draftField.className).toContain('flex-[2]')

    await user.type(draftField, 'abc')
    expect(draftField).toHaveAttribute('title', 'abc')
  })
})
