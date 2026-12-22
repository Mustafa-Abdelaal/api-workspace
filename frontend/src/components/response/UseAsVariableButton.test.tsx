import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { resetUIStore, useUIStore } from '@/lib/store'
import { useAuthStore } from '@/lib/authStore'
import { mockToken, mockUser, mockGlobalVariables, mockProjects, mockVariableOverrides } from '@/test/handlers'
import { useProjectList } from '@/features/projects/queries/useProjectList'
import { UseAsVariableButton } from './UseAsVariableButton'

/** Loads the project list, as the workspace always has it, so the button can read the viewer's edit right. */
function ProjectListLoader() {
  const { isSuccess } = useProjectList()
  return isSuccess ? <span>projects loaded</span> : null
}

describe('UseAsVariableButton', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: mockToken, user: mockUser })
  })

  it('defaults to Global scope and saves a value to the global variable store', async () => {
    const user = userEvent.setup()
    renderWithProviders(<UseAsVariableButton value="abc123" suggestedKey="token" />)

    await user.click(screen.getByRole('button', { name: 'Use as variable' }))
    expect(screen.getByLabelText('Variable scope')).toHaveTextContent('Global')

    await user.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() =>
      expect(mockGlobalVariables).toEqual([
        expect.objectContaining({ key: 'token', value: 'abc123' }),
      ]),
    )
  })

  it('sanitizes a non-identifier suggested key into a valid variable name', async () => {
    const user = userEvent.setup()
    renderWithProviders(<UseAsVariableButton value="1699999999" suggestedKey="created-at" />)

    await user.click(screen.getByRole('button', { name: 'Use as variable' }))
    expect(screen.getByLabelText('Variable key')).toHaveValue('created_at')
  })

  it('prefers Environment scope over Project/Global when both are available', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <UseAsVariableButton value="v" suggestedKey="k" projectId="proj-1" environmentId="env-1" />,
    )

    await user.click(screen.getByRole('button', { name: 'Use as variable' }))
    expect(screen.getByLabelText('Variable scope')).toHaveTextContent('Environment')
  })

  it('prefers Project scope over Global when no environment is active', async () => {
    const user = userEvent.setup()
    renderWithProviders(<UseAsVariableButton value="v" suggestedKey="k" projectId="proj-1" />)

    await user.click(screen.getByRole('button', { name: 'Use as variable' }))
    expect(screen.getByLabelText('Variable scope')).toHaveTextContent('Project')
  })

  it('lets the key be edited before saving', async () => {
    const user = userEvent.setup()
    renderWithProviders(<UseAsVariableButton value="abc123" suggestedKey="token" />)

    await user.click(screen.getByRole('button', { name: 'Use as variable' }))
    const keyInput = screen.getByLabelText('Variable key')
    await user.clear(keyInput)
    await user.type(keyInput, 'authToken')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() =>
      expect(mockGlobalVariables).toEqual([
        expect.objectContaining({ key: 'authToken', value: 'abc123' }),
      ]),
    )
  })

  // ── Reserved key: Project scope + "baseUrl" is a shortcut onto project.base_url,
  // not a second variable (see isReservedBaseUrlKey) ──────────────────────

  it('shows an inline hint when Project scope is selected and the key is baseUrl', async () => {
    const user = userEvent.setup()
    renderWithProviders(<UseAsVariableButton value="https://api.example.com" suggestedKey="baseUrl" projectId="proj-1" />)

    await user.click(screen.getByRole('button', { name: 'Use as variable' }))
    expect(screen.getByLabelText('Variable key')).toHaveValue('baseUrl')
    expect(screen.getByLabelText('Variable scope')).toHaveTextContent('Project')
    expect(screen.getByTitle("Updates the project's Base URL field directly — it's not a separate variable.")).toBeInTheDocument()
  })

  it('does not show the reserved-key hint for a different key at Project scope', async () => {
    const user = userEvent.setup()
    renderWithProviders(<UseAsVariableButton value="acme" suggestedKey="tenant" projectId="proj-1" />)

    await user.click(screen.getByRole('button', { name: 'Use as variable' }))
    expect(screen.queryByTitle(/Base URL field directly/)).not.toBeInTheDocument()
  })

  it('confirms updating the project Base URL, not "saving a variable", when the reserved key is used', async () => {
    server.use(
      http.patch('http://localhost:8000/api/projects/proj-1', () =>
        HttpResponse.json({ data: { ...mockProjects[0], id: 'proj-1', base_url: 'https://api.example.com' } }),
      ),
    )
    const user = userEvent.setup()
    const toastSuccessSpy = vi.spyOn(toast, 'success')
    renderWithProviders(<UseAsVariableButton value="https://api.example.com" suggestedKey="baseUrl" projectId="proj-1" />)

    await user.click(screen.getByRole('button', { name: 'Use as variable' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(toastSuccessSpy).toHaveBeenCalledWith("Updated the project's Base URL"))
    toastSuccessSpy.mockRestore()
  })

  it("saves to the member's own override, and says so, when they can't edit the project (WF-ANY-01)", async () => {
    let sharedWrites = 0
    server.use(
      http.get('http://localhost:8000/api/projects', () =>
        HttpResponse.json({ data: [{ ...mockProjects[0], id: 'proj-1', my_role: 'qa', my_can_edit: false }] }),
      ),
      http.post('http://localhost:8000/api/projects/proj-1/variables', () => {
        sharedWrites += 1
        return HttpResponse.json({ message: 'Not Found.' }, { status: 404 })
      }),
    )
    const user = userEvent.setup()
    const toastSuccessSpy = vi.spyOn(toast, 'success')
    renderWithProviders(
      <>
        <ProjectListLoader />
        <UseAsVariableButton value="acme" suggestedKey="tenant" projectId="proj-1" />
      </>,
    )
    await screen.findByText('projects loaded')

    await user.click(screen.getByRole('button', { name: 'Use as variable' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(toastSuccessSpy).toHaveBeenCalledWith('Saved {{tenant}} to your override'))
    expect(mockVariableOverrides).toEqual([
      expect.objectContaining({ project_id: 'proj-1', environment_id: null, key: 'tenant', value: 'acme' }),
    ])
    expect(sharedWrites).toBe(0)
    toastSuccessSpy.mockRestore()
  })

  it('reports the error instead of success when the save is rejected (no edit rights → 404)', async () => {
    server.use(
      http.patch('http://localhost:8000/api/projects/proj-1', () =>
        HttpResponse.json({ message: 'Not Found.' }, { status: 404 }),
      ),
    )
    const user = userEvent.setup()
    const toastSuccessSpy = vi.spyOn(toast, 'success')
    const toastErrorSpy = vi.spyOn(toast, 'error')
    renderWithProviders(<UseAsVariableButton value="https://api.example.com" suggestedKey="baseUrl" projectId="proj-1" />)

    await user.click(screen.getByRole('button', { name: 'Use as variable' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(toastErrorSpy).toHaveBeenCalledWith('404 — Not Found.', expect.anything()))
    expect(toastSuccessSpy).not.toHaveBeenCalled()
    toastSuccessSpy.mockRestore()
    toastErrorSpy.mockRestore()
  })

  it('toasts a validation error, since the popover has already closed', async () => {
    server.use(
      http.patch('http://localhost:8000/api/projects/proj-1', () =>
        HttpResponse.json(
          { message: 'The base url field must not be greater than 500 characters.', errors: { base_url: ['too long'] } },
          { status: 422 },
        ),
      ),
    )
    const user = userEvent.setup()
    const toastErrorSpy = vi.spyOn(toast, 'error')
    renderWithProviders(<UseAsVariableButton value="https://api.example.com" suggestedKey="baseUrl" projectId="proj-1" />)

    await user.click(screen.getByRole('button', { name: 'Use as variable' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() =>
      expect(toastErrorSpy).toHaveBeenCalledWith('The base url field must not be greater than 500 characters.'),
    )
    toastErrorSpy.mockRestore()
  })

  // ── "Update on every send" rule ──────────────────────────────────────────

  it('ticked, Save adds one rule', async () => {
    const user = userEvent.setup()
    const toastSuccessSpy = vi.spyOn(toast, 'success')
    renderWithProviders(
      <UseAsVariableButton value="abc123" suggestedKey="token" path="data.id" tabId="t1" />,
    )

    await user.click(screen.getByRole('button', { name: 'Use as variable' }))
    await user.click(screen.getByRole('checkbox', { name: 'Update on every send' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() =>
      expect(useUIStore.getState().chainRules.t1).toEqual([
        expect.objectContaining({ jsonPath: 'data.id', variableKey: 'token', scope: 'global' }),
      ]),
    )
    expect(useUIStore.getState().chainRules.t1).toHaveLength(1)
    await waitFor(() =>
      expect(toastSuccessSpy).toHaveBeenCalledWith(expect.stringContaining('rule added')),
    )
    toastSuccessSpy.mockRestore()
  })

  it('unticked adds no rule', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <UseAsVariableButton value="abc123" suggestedKey="token" path="data.id" tabId="t1" />,
    )

    await user.click(screen.getByRole('button', { name: 'Use as variable' }))
    const checkbox = screen.getByRole('checkbox', { name: 'Update on every send' })
    expect(checkbox).not.toBeChecked()
    await user.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() =>
      expect(mockGlobalVariables).toEqual([
        expect.objectContaining({ key: 'token', value: 'abc123' }),
      ]),
    )
    expect(useUIStore.getState().chainRules.t1).toBeUndefined()
  })

  it('ticking twice for the same path adds no duplicate', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <UseAsVariableButton value="abc123" suggestedKey="token" path="data.id" tabId="t1" />,
    )

    await user.click(screen.getByRole('button', { name: 'Use as variable' }))
    await user.click(screen.getByRole('checkbox', { name: 'Update on every send' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(useUIStore.getState().chainRules.t1).toHaveLength(1),
    )

    await user.click(screen.getByRole('button', { name: 'Use as variable' }))
    expect(screen.getByRole('checkbox', { name: 'Update on every send' })).not.toBeChecked()
    await user.click(screen.getByRole('checkbox', { name: 'Update on every send' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(useUIStore.getState().chainRules.t1).toHaveLength(1),
    )
  })

  it('offered only with a tab id and not for baseUrl', async () => {
    const user = userEvent.setup()
    const { unmount } = renderWithProviders(
      <UseAsVariableButton value="abc123" suggestedKey="token" path="data.id" tabId="t1" />,
    )

    await user.click(screen.getByRole('button', { name: 'Use as variable' }))
    expect(screen.getByRole('checkbox', { name: 'Update on every send' })).toBeInTheDocument()

    const keyInput = screen.getByLabelText('Variable key')
    await user.clear(keyInput)
    await user.type(keyInput, 'baseUrl')
    expect(screen.queryByRole('checkbox', { name: 'Update on every send' })).not.toBeInTheDocument()

    // Render the no-tabId case fresh (unmount first so the closed popover state doesn't carry over),
    // open it, assert the Variable key shows, then assert the checkbox is absent.
    unmount()
    renderWithProviders(<UseAsVariableButton value="abc123" suggestedKey="token" path="data.id" />)
    await user.click(screen.getByRole('button', { name: 'Use as variable' }))
    expect(screen.getByLabelText('Variable key')).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: 'Update on every send' })).not.toBeInTheDocument()
  })
})
