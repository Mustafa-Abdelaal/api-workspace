import { beforeEach, describe, expect, it } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useUIStore, resetUIStore } from '@/lib/store'
import { useAuthStore } from '@/lib/authStore'
import { useExecutionStore, resetExecutionStore } from '@/stores/executionStore'
import { authAreasHandler, makeAuthArea, makeAuthLogin, mockEndpoints, mockResources, mockResourceFields, mockUser, mockProjects, API } from '@/test/handlers'
import { ScriptsEditor } from './ScriptsEditor'
import type { ChainRule } from '@/types/chain'

const TAB_ID = 'scripts-editor-test'

function seedRules(rules: ChainRule[]) {
  useUIStore.setState({ chainRules: { [TAB_ID]: rules } })
}

function render(resourceId: string | null = null) {
  const endpoint = { ...mockEndpoints[0], resource_id: resourceId, response_wrapped: false }
  return renderWithProviders(<ScriptsEditor tabId={TAB_ID} endpoint={endpoint} />)
}

/** Serves `environments` as the project's environment list (what Send's governing check reads). */
function mockProjectEnvironments(ids: string[]) {
  server.use(
    http.get(`${API}/projects/${mockProjects[0].id}/environments`, () =>
      HttpResponse.json({
        data: ids.map((id) => ({
          id,
          project_id: mockProjects[0].id,
          name: 'Project Env',
          variables: [],
          created_at: '',
          updated_at: '',
        })),
      }),
    ),
  )
}

/** `appliedRules` are the rules the last Send saved; omit them for a response the rules never saved. */
function seedResponse(body: string, appliedRules?: ChainRule[]) {
  useExecutionStore.getState().setSuccess(TAB_ID, {
    status: 200,
    statusText: 'OK',
    headers: { 'content-type': 'application/json' },
    body,
    durationMs: 10,
  })
  if (appliedRules) useExecutionStore.getState().setAppliedRules(TAB_ID, appliedRules)
}

function makeRule(overrides: Partial<ChainRule> = {}): ChainRule {
  return {
    id: crypto.randomUUID(),
    jsonPath: '',
    variableKey: '',
    scope: 'env',
    ...overrides,
  }
}

describe('ScriptsEditor', () => {
  beforeEach(() => {
    resetUIStore()
  })

  // ── Pointer to Login Token Automation (UX-token-automation-silent) ─────────

  it('points a token rule at Login Token Automation, which opens Project Settings on Auth', async () => {
    const user = userEvent.setup()
    seedRules([makeRule({ jsonPath: 'data.token', variableKey: 'token' })])
    render()
    await user.click(screen.getByRole('button', { name: 'Login Token Automation' }))

    const projectId = mockEndpoints[0].project_id
    expect(useUIStore.getState().activeProjectSettingsSubTab[projectId]).toBe('auth')
    expect(useUIStore.getState().openTabs).toEqual([expect.objectContaining({ type: 'project', id: projectId })])
  })

  it("says the area's login already logs in, in place of the set-up hint, once it has a login endpoint", async () => {
    const projectId = mockEndpoints[0].project_id
    server.use(authAreasHandler(projectId, [
      makeAuthArea(projectId, { logins: [makeAuthLogin(projectId, { name: 'Seller', login_endpoint_id: 'endpoint-login', token_variable_key: 'token_seller' })] }),
    ]))
    seedRules([makeRule({ jsonPath: 'data.token', variableKey: 'token_seller' })])
    render()

    expect(await screen.findByText(/already logs in for/)).toHaveTextContent('Seller already logs in for {{token_seller}} here.')
    expect(screen.queryByText(/Capturing a login token\?/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Login Token Automation' })).toBeInTheDocument()
  })

  it('keeps the set-up hint while the area login has no login endpoint', async () => {
    const projectId = mockEndpoints[0].project_id
    server.use(authAreasHandler(projectId, [makeAuthArea(projectId, { logins: [makeAuthLogin(projectId, { login_endpoint_id: null })] })]))
    seedRules([makeRule({ jsonPath: 'data.token', variableKey: 'token' })])
    render()

    expect(await screen.findByText(/Capturing a login token\?/)).toBeInTheDocument()
    expect(screen.queryByText(/already logs in for/)).not.toBeInTheDocument()
  })

  it('shows no pointer on an empty tab, or for a rule that captures something other than a login token', () => {
    render()
    expect(screen.queryByRole('button', { name: 'Login Token Automation' })).not.toBeInTheDocument()
    seedRules([makeRule({ jsonPath: 'data.cacheKey', variableKey: 'cacheKey' })])
    expect(screen.queryByRole('button', { name: 'Login Token Automation' })).not.toBeInTheDocument()
  })

  it('shows no pointer without an endpoint (a Scratchpad has no project settings)', () => {
    renderWithProviders(<ScriptsEditor tabId={TAB_ID} endpoint={null} />)
    expect(screen.queryByRole('button', { name: 'Login Token Automation' })).not.toBeInTheDocument()
  })

  // ── Empty state ────────────────────────────────────────────────────────────

  it('shows the empty state message when no rules exist', () => {
    render()
    expect(screen.getByText('No rules')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add Rule' })).toBeInTheDocument()
  })

  it('does not render any rule rows when no rules exist', () => {
    render()
    expect(screen.queryAllByRole('listitem')).toHaveLength(0)
  })

  // ── Adding rules ───────────────────────────────────────────────────────────

  it('adds a new rule row when "Add Rule" is clicked', async () => {
    const user = userEvent.setup()
    render()

    await user.click(screen.getByRole('button', { name: /add extraction rule/i }))

    expect(screen.queryAllByRole('listitem')).toHaveLength(1)
  })

  it('hides the empty state message after adding a rule', async () => {
    const user = userEvent.setup()
    render()

    await user.click(screen.getByRole('button', { name: /add extraction rule/i }))

    expect(screen.queryByText('No rules')).not.toBeInTheDocument()
  })

  it('renders multiple existing rules', () => {
    seedRules([makeRule({ id: 'r1' }), makeRule({ id: 'r2' })])
    render()
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
  })

  // ── Editing rule fields ────────────────────────────────────────────────────

  it('updates the JSON path when the user types in the path input', async () => {
    const user = userEvent.setup()
    seedRules([makeRule({ id: 'r1' })])
    render()

    const pathInput = screen.getByRole('combobox', { name: /json path/i })
    await user.clear(pathInput)
    await user.type(pathInput, 'data.token')

    expect(useUIStore.getState().chainRules[TAB_ID][0].jsonPath).toBe('data.token')
  })

  it('updates the variable key when the user types in the key input', async () => {
    const user = userEvent.setup()
    seedRules([makeRule({ id: 'r1' })])
    render()

    const keyInput = screen.getByRole('textbox', { name: /variable key/i })
    await user.clear(keyInput)
    await user.type(keyInput, 'auth_token')

    expect(useUIStore.getState().chainRules[TAB_ID][0].variableKey).toBe('auth_token')
  })

  // ── Removing rules ─────────────────────────────────────────────────────────

  it('removes the rule when its remove button is clicked', async () => {
    const user = userEvent.setup()
    seedRules([makeRule({ id: 'r1' })])
    render()

    await user.click(screen.getByRole('button', { name: /remove rule/i }))

    expect(screen.queryAllByRole('listitem')).toHaveLength(0)
  })

  it('removes only the targeted rule when multiple rules exist', async () => {
    const user = userEvent.setup()
    const rule1 = makeRule({ id: 'r1', jsonPath: 'a.b' })
    const rule2 = makeRule({ id: 'r2', jsonPath: 'c.d' })
    seedRules([rule1, rule2])
    render()

    const rows = screen.getAllByRole('listitem')
    const firstRemove = within(rows[0]).getByRole('button', { name: /remove rule/i })
    await user.click(firstRemove)

    const remaining = useUIStore.getState().chainRules[TAB_ID]
    expect(remaining).toHaveLength(1)
    expect(remaining[0].id).toBe('r2')
  })

  // ── Scope selector ─────────────────────────────────────────────────────────

  it('updates the scope when the user changes the scope selector', async () => {
    const user = userEvent.setup()
    seedRules([makeRule({ id: 'r1', scope: 'env' })])
    render()

    await user.click(screen.getByRole('combobox', { name: /variable scope/i }))
    await user.click(await screen.findByRole('option', { name: 'Global' }))

    expect(useUIStore.getState().chainRules[TAB_ID][0].scope).toBe('global')
  })

  // ── Boundary edge cases ────────────────────────────────────────────────────

  it('shows the hint text when at least one rule exists', () => {
    seedRules([makeRule({ id: 'r1' })])
    render()
    expect(screen.getByText(/values are extracted after each request/i)).toBeInTheDocument()
  })

  it('does not show the hint text when no rules exist', () => {
    render()
    expect(screen.queryByText(/values are extracted after each request/i)).not.toBeInTheDocument()
  })

  // ── Templates dropdown ─────────────────────────────────────────────────────

  it('adds a rule from the Templates dropdown when clicked', async () => {
    const user = userEvent.setup()
    render()

    await user.click(screen.getByRole('button', { name: /insert template rule/i }))
    await user.click(await screen.findByText(/extract token from response/i))

    const rules = useUIStore.getState().chainRules[TAB_ID]
    expect(rules).toHaveLength(1)
    expect(rules[0]).toMatchObject({ jsonPath: 'token', variableKey: 'token', scope: 'env' })
  })

  // ── JSON path suggestions ──────────────────────────────────────────────────

  describe('JSON path suggestions', () => {
    beforeEach(() => {
      resetExecutionStore()
      useAuthStore.setState({ token: 'valid-token', user: mockUser })
    })

    it('suggests leaf paths from the last response with their values on focus', async () => {
      const user = userEvent.setup()
      seedRules([makeRule({ id: 'r1' })])
      seedResponse('{"data":{"token":"abc123","user":{"id":7}}}')
      render()

      await user.click(screen.getByRole('combobox', { name: /json path/i }))

      const listbox = screen.getByRole('listbox', { name: /json path suggestions/i })
      expect(within(listbox).getByText(/from last response/i)).toBeInTheDocument()
      const options = within(listbox).getAllByRole('option')
      expect(options.map((o) => o.textContent)).toEqual(['data.tokenabc123', 'data.user.id7'])
    })

    it('narrows suggestions as the user types and fills the path on pick', async () => {
      const user = userEvent.setup()
      seedRules([makeRule({ id: 'r1' })])
      seedResponse('{"data":{"token":"abc123","user":{"id":7}}}')
      render()

      await user.type(screen.getByRole('combobox', { name: /json path/i }), 'user')
      const options = within(screen.getByRole('listbox')).getAllByRole('option')
      expect(options).toHaveLength(1)

      await user.click(options[0])

      expect(useUIStore.getState().chainRules[TAB_ID][0].jsonPath).toBe('data.user.id')
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    })

    it('picks the highlighted suggestion with the keyboard and closes on Escape', async () => {
      const user = userEvent.setup()
      seedRules([makeRule({ id: 'r1' })])
      seedResponse('{"a":1,"b":2}')
      render()

      const input = screen.getByRole('combobox', { name: /json path/i })
      await user.click(input)
      await user.keyboard('{Escape}')
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
      expect(input).toHaveAttribute('aria-expanded', 'false')

      await user.keyboard('{ArrowDown}{ArrowDown}{Enter}')

      expect(useUIStore.getState().chainRules[TAB_ID][0].jsonPath).toBe('b')
    })

    it('falls back to the linked resource contract when there is no response', async () => {
      const user = userEvent.setup()
      seedRules([makeRule({ id: 'r1' })])
      render(mockResources[0].id)

      const input = screen.getByRole('combobox', { name: /json path/i })
      await user.click(input)

      const listbox = await screen.findByRole('listbox', { name: /json path suggestions/i })
      expect(within(listbox).getByText(/from linked resource/i)).toBeInTheDocument()
      expect(within(listbox).getAllByRole('option').map((o) => o.textContent)).toEqual(['idstring', 'namestring'])
    })

    it('prefers the response over the linked resource when both exist', async () => {
      const user = userEvent.setup()
      seedRules([makeRule({ id: 'r1' })])
      seedResponse('{"token":"t"}')
      render(mockResources[0].id)

      await user.click(screen.getByRole('combobox', { name: /json path/i }))

      const listbox = screen.getByRole('listbox')
      expect(within(listbox).getByText(/from last response/i)).toBeInTheDocument()
      expect(within(listbox).getAllByRole('option').map((o) => o.textContent)).toEqual(['tokent'])
    })

    it('opens no list when there is neither a JSON response nor a linked resource', async () => {
      const user = userEvent.setup()
      seedRules([makeRule({ id: 'r1' })])
      seedResponse('<html>not json</html>')
      render()

      const input = screen.getByRole('combobox', { name: /json path/i })
      await user.click(input)

      expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
      expect(input).toHaveAttribute('aria-expanded', 'false')
    })
  })

  // ── Token template picks real path ────────────────────────────────────────

  describe('Token template', () => {
    beforeEach(() => {
      resetExecutionStore()
      useAuthStore.setState({ token: 'valid-token', user: mockUser })
    })

    it('uses the detected token path from the last response', async () => {
      const user = userEvent.setup()
      seedResponse('{"data":{"access_token":"abc","user":{"id":7}}}')
      render()

      await user.click(screen.getByRole('button', { name: /insert template rule/i }))
      await user.click(await screen.findByText(/extract token from response/i))

      const rules = useUIStore.getState().chainRules[TAB_ID]
      expect(rules).toHaveLength(1)
      expect(rules[0].jsonPath).toBe('data.access_token')
      expect(rules[0].variableKey).toBe('token')
      expect(rules[0].scope).toBe('env')
    })

    it('falls back to "token" when the response has no token-like key', async () => {
      const user = userEvent.setup()
      seedResponse('{"data":{"id":7}}')
      render()

      await user.click(screen.getByRole('button', { name: /insert template rule/i }))
      await user.click(await screen.findByText(/extract token from response/i))

      const rules = useUIStore.getState().chainRules[TAB_ID]
      expect(rules).toHaveLength(1)
      expect(rules[0].jsonPath).toBe('token')
      expect(rules[0].variableKey).toBe('token')
      expect(rules[0].scope).toBe('env')
    })

    it('uses the Resource contract token field when there is no response', async () => {
      const user = userEvent.setup()
      server.use(
        http.get(`${API}/resources/:resourceId/fields`, () =>
          HttpResponse.json({
            data: [{ ...mockResourceFields[0], name: 'access_token' }],
          }),
        ),
      )
      render(mockResources[0].id)

      await user.click(screen.getByRole('button', { name: /insert template rule/i }))
      // The menu subtitle shows the path only once the Resource field queries have finished.
      await screen.findByText('access_token → token (env)')
      await user.click(screen.getByText(/extract token from response/i))

      const rules = useUIStore.getState().chainRules[TAB_ID]
      expect(rules).toHaveLength(1)
      expect(rules[0].jsonPath).toBe('access_token')
      expect(rules[0].variableKey).toBe('token')
      expect(rules[0].scope).toBe('env')
    })

    it('falls back to "token" when the Resource contract has no token-like field', async () => {
      const user = userEvent.setup()
      render(mockResources[0].id)

      await user.click(screen.getByRole('button', { name: /insert template rule/i }))
      await user.click(await screen.findByText(/extract token from response/i))

      expect(useUIStore.getState().chainRules[TAB_ID][0].jsonPath).toBe('token')
    })
  })

  // ── Result lines ──────────────────────────────────────────────────────────

  describe('Result lines', () => {
    beforeEach(() => {
      resetUIStore()
      resetExecutionStore()
      useAuthStore.setState({ token: 'valid-token', user: mockUser })
    })

    it('says the value was saved on the last Send, in green and without the value, when the rule ran then', async () => {
      const rule = makeRule({ id: 'r1', jsonPath: 'data.token', variableKey: 'token', scope: 'env' })
      seedRules([rule])
      useUIStore.setState({ activeEnvironmentId: 'env-1', selectedProjectId: mockProjects[0].id })
      seedResponse('{"data":{"token":"abc"}}', [rule])
      mockProjectEnvironments(['env-1'])
      render()

      const row = screen.getByRole('listitem')
      expect(await within(row).findByText('Saved to token on the last Send.')).toBeInTheDocument()
      expect(row).not.toHaveTextContent('abc')
      expect(within(row).getByTestId('check-icon')).toBeInTheDocument()
    })

    it('says to Send again for a rule added after the last Send, with no green check', async () => {
      seedRules([makeRule({ id: 'r1', jsonPath: 'data.token', variableKey: 'token', scope: 'env' })])
      useUIStore.setState({ activeEnvironmentId: 'env-1', selectedProjectId: mockProjects[0].id })
      seedResponse('{"data":{"token":"abc"}}', [])
      mockProjectEnvironments(['env-1'])
      render()

      const row = screen.getByRole('listitem')
      expect(
        await within(row).findByText('Found in the last response. Send again to save it to token.'),
      ).toBeInTheDocument()
      expect(within(row).queryByTestId('check-icon')).not.toBeInTheDocument()
      expect(within(row).queryByText(/saved to/i)).not.toBeInTheDocument()
    })

    it('goes back to "Send again" when a rule that ran on the last Send is edited afterwards', async () => {
      const user = userEvent.setup()
      const rule = makeRule({ id: 'r1', jsonPath: 'data.token', variableKey: 'token', scope: 'env' })
      seedRules([rule])
      useUIStore.setState({ activeEnvironmentId: 'env-1', selectedProjectId: mockProjects[0].id })
      seedResponse('{"data":{"token":"abc","other":"x"}}', [rule])
      mockProjectEnvironments(['env-1'])
      render()

      const row = screen.getByRole('listitem')
      expect(await within(row).findByText('Saved to token on the last Send.')).toBeInTheDocument()
      await user.clear(within(row).getByRole('textbox', { name: 'Variable key' }))
      await user.type(within(row).getByRole('textbox', { name: 'Variable key' }), 'session')
      expect(
        await within(row).findByText('Found in the last response. Send again to save it to session.'),
      ).toBeInTheDocument()
    })

    it('shows "No value at <path> in the last response." in amber when path does not match', () => {
      seedRules([makeRule({ id: 'r1', jsonPath: 'data.token', variableKey: 'token', scope: 'env' })])
      useUIStore.setState({ activeEnvironmentId: 'env-1' })
      seedResponse('{"token":"abc"}')
      render()

      const row = screen.getByRole('listitem')
      expect(within(row).getByText('No value at data.token in the last response.')).toBeInTheDocument()
      expect(within(row).getByTestId('alert-icon')).toBeInTheDocument()
    })

    it('shows "Last response wasn\'t JSON" in amber when body is not JSON', () => {
      seedRules([makeRule({ id: 'r1', jsonPath: 'data.token', variableKey: 'token', scope: 'env' })])
      useUIStore.setState({ activeEnvironmentId: 'env-1' })
      seedResponse('<html>not json</html>')
      render()

      const row = screen.getByRole('listitem')
      expect(within(row).getByText("Last response wasn't JSON, so nothing was extracted.")).toBeInTheDocument()
      expect(within(row).getByTestId('alert-icon')).toBeInTheDocument()
    })

    it('shows no result line when there is no response yet', () => {
      seedRules([makeRule({ id: 'r1', jsonPath: 'data.token', variableKey: 'token', scope: 'env' })])
      useUIStore.setState({ activeEnvironmentId: 'env-1' })
      render()

      const row = screen.getByRole('listitem')
      expect(within(row).queryByText(/found in the last response/i)).not.toBeInTheDocument()
      expect(within(row).queryByText(/no value at/i)).not.toBeInTheDocument()
      expect(within(row).queryByText(/wasn't json/i)).not.toBeInTheDocument()
    })

    it('shows "no environment is selected" when scope is env and no env is active', () => {
      seedRules([makeRule({ id: 'r1', jsonPath: 'data.token', variableKey: 'token', scope: 'env' })])
      useUIStore.setState({ activeEnvironmentId: null })
      seedResponse('{"data":{"token":"abc"}}')
      render()

      const row = screen.getByRole('listitem')
      expect(within(row).getByText("Found, but no environment is selected, so it can't be saved.")).toBeInTheDocument()
    })

    it('shows no result line when variable key is empty', () => {
      seedRules([makeRule({ id: 'r1', jsonPath: 'data.token', variableKey: '', scope: 'env' })])
      useUIStore.setState({ activeEnvironmentId: 'env-1' })
      seedResponse('{"data":{"token":"abc"}}')
      render()

      const row = screen.getByRole('listitem')
      expect(within(row).queryByText(/found in the last response/i)).not.toBeInTheDocument()
      expect(within(row).queryByText(/no value at/i)).not.toBeInTheDocument()
    })

    it('shows "no project is selected" when scope is project and no project is available', () => {
      seedRules([makeRule({ id: 'r1', jsonPath: 'data.token', variableKey: 'token', scope: 'project' })])
      useUIStore.setState({ selectedProjectId: null, activeEnvironmentId: 'env-1' })
      seedResponse('{"data":{"token":"abc"}}')
      // Render without an endpoint (scratchpad) so projectIdForRules is null
      renderWithProviders(<ScriptsEditor tabId={TAB_ID} endpoint={null} />)

      const row = screen.getByRole('listitem')
      expect(within(row).getByText("Found, but no project is selected, so it can't be saved.")).toBeInTheDocument()
    })

    it('judges the saved scope by the endpoint\'s own project, not the globally selected one', async () => {
      const rule = makeRule({ id: 'r1', jsonPath: 'data.token', variableKey: 'token', scope: 'project' })
      seedRules([rule])
      // The open tab belongs to the first project while the top bar points elsewhere.
      useUIStore.setState({ selectedProjectId: null, activeEnvironmentId: 'env-1' })
      seedResponse('{"data":{"token":"abc"}}', [rule])
      render()

      const row = screen.getByRole('listitem')
      expect(await within(row).findByText('Saved to token on the last Send.')).toBeInTheDocument()
    })

    it('shows "no environment is selected" when the selected environment belongs to another project', async () => {
      seedRules([makeRule({ id: 'r1', jsonPath: 'data.token', variableKey: 'token', scope: 'env' })])
      useUIStore.setState({ activeEnvironmentId: 'foreign-env', selectedProjectId: mockProjects[0].id })
      seedResponse('{"data":{"token":"abc"}}')
      mockProjectEnvironments(['env-1'])
      render()

      const row = screen.getByRole('listitem')
      expect(await within(row).findByText("Found, but no environment is selected, so it can't be saved.")).toBeInTheDocument()
      expect(within(row).queryByText(/found in the last response|saved to/i)).not.toBeInTheDocument()
    })
  })
})
