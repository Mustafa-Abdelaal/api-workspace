import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { toast } from 'sonner'
import { OverviewTab } from './OverviewTab'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { resetUIStore, useUIStore } from '@/lib/store'
import { useAuthStore } from '@/lib/authStore'
import { mockToken, mockUser, setMockGlobalVariables } from '@/test/handlers'
import type { Project } from '@/types/project'

const API = 'http://localhost:8000/api'
const PROJECT_ID = '01JRTEST00000000PROJECT01'

function makeProject(overrides: Partial<Project> = {}): Project {
  return {
    id: PROJECT_ID,
    name: 'RX',
    description: 'A project',
    base_url: 'https://api.example.com',
    default_auth_type: 'none',
    default_auth_config: null,
    my_role: 'owner',
    // The server's role default (ADR 025); pass my_can_edit to model an override.
    my_can_edit: overrides.my_role === undefined || overrides.my_role === 'owner' || overrides.my_role === 'backend',
    is_official: false,
    owner_name: 'Test User',
    member_count: 1,
    is_verified: false,
    created_at: '2026-01-01T00:00:00.000000Z',
    updated_at: '2026-01-01T00:00:00.000000Z',
    ...overrides,
  }
}

describe('OverviewTab', () => {
  beforeEach(() => resetUIStore())
  afterEach(() => vi.restoreAllMocks())

  // ── Happy path ───────────────────────────────────────────────────────────

  it('prefills the Base URL field from project.base_url', () => {
    renderWithProviders(<OverviewTab project={makeProject()} />)
    expect(screen.getByLabelText<HTMLInputElement>('Base URL')).toHaveValue('https://api.example.com')
  })

  it('saves an edited base URL containing a {{variable}} segment', async () => {
    server.use(
      http.patch(`${API}/projects/${PROJECT_ID}`, async ({ request }) => {
        const body = (await request.json()) as { base_url: string }
        return HttpResponse.json({ data: { ...makeProject(), base_url: body.base_url } })
      }),
    )
    const user = userEvent.setup()
    renderWithProviders(<OverviewTab project={makeProject()} />)

    const baseUrlInput = screen.getByLabelText('Base URL')
    await user.clear(baseUrlInput)
    // userEvent escaping: {{ → {, so {{{{ → {{ and }} stays literal (no suggestions match, dropdown stays empty/closed)
    await user.type(baseUrlInput, 'https://{{{{env}}.example.com')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(screen.getByLabelText<HTMLInputElement>('Base URL')).toHaveValue('https://{{env}}.example.com'))
  })

  it('confirms a save with a toast (UX-settings-save-feedback)', async () => {
    server.use(
      http.patch(`${API}/projects/${PROJECT_ID}`, () => HttpResponse.json({ data: makeProject({ name: 'Renamed' }) })),
    )
    const toastSuccess = vi.spyOn(toast, 'success')
    const user = userEvent.setup()
    renderWithProviders(<OverviewTab project={makeProject()} />)

    await user.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('Project settings saved'))
  })

  it('names the validation message when the server rejects the save', async () => {
    server.use(
      http.patch(`${API}/projects/${PROJECT_ID}`, () =>
        HttpResponse.json({ message: 'Invalid', errors: { base_url: ['The base url field must not be greater than 2048 characters.'] } }, { status: 422 }),
      ),
    )
    const toastError = vi.spyOn(toast, 'error')
    const user = userEvent.setup()
    renderWithProviders(<OverviewTab project={makeProject()} />)

    await user.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith('Project settings not saved: The base url field must not be greater than 2048 characters.'),
    )
  })

  it('reports a failed save instead of staying silent', async () => {
    server.use(
      http.patch(`${API}/projects/${PROJECT_ID}`, () => HttpResponse.json({ message: 'Server Error' }, { status: 500 })),
    )
    const toastError = vi.spyOn(toast, 'error')
    const toastSuccess = vi.spyOn(toast, 'success')
    const user = userEvent.setup()
    renderWithProviders(<OverviewTab project={makeProject()} />)

    await user.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(toastError).toHaveBeenCalled())
    expect(toastSuccess).not.toHaveBeenCalled()
  })

  // ── Base URL focus request (chip link) ──────────────────────────────────

  it('focuses the Base URL field when the Base URL chip asked for it, then clears the request', () => {
    useUIStore.getState().requestBaseUrlFocus(PROJECT_ID)
    renderWithProviders(<OverviewTab project={makeProject()} />)

    expect(screen.getByLabelText('Base URL')).toHaveFocus()
    expect(useUIStore.getState().pendingBaseUrlFocusProjectId).toBeNull()
    expect(useUIStore.getState().activeProjectSettingsSubTab[PROJECT_ID]).toBe('overview')
  })

  it('leaves focus alone on an ordinary visit or a request for another project', () => {
    useUIStore.getState().requestBaseUrlFocus('01JRTEST00000000PROJECT99')
    renderWithProviders(<OverviewTab project={makeProject()} />)

    expect(screen.getByLabelText('Base URL')).not.toHaveFocus()
    expect(useUIStore.getState().pendingBaseUrlFocusProjectId).toBe('01JRTEST00000000PROJECT99')
  })

  it('clears the focus request for a read-only viewer, who has no field to focus', () => {
    useUIStore.getState().requestBaseUrlFocus(PROJECT_ID)
    renderWithProviders(<OverviewTab project={makeProject({ my_role: 'qa' })} />)

    expect(useUIStore.getState().pendingBaseUrlFocusProjectId).toBeNull()
  })

  // ── Environments pointer ─────────────────────────────────────────────────

  it('points to the Variables panel for environments and opens it on the Project tab', async () => {
    const user = userEvent.setup()
    renderWithProviders(<OverviewTab project={makeProject()} />)

    expect(screen.getByText(/Environments and their variables live in the/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Variables panel' }))

    expect(useUIStore.getState().globalVariablesPanelOpen).toBe(true)
    expect(useUIStore.getState().globalVariablesPanelTab).toBe('project')
  })

  it('keeps an already-open Variables panel open and switches it to the Project tab', async () => {
    useUIStore.setState({ globalVariablesPanelOpen: true, globalVariablesPanelTab: 'global' })
    const user = userEvent.setup()
    renderWithProviders(<OverviewTab project={makeProject({ my_role: 'qa' })} />)

    await user.click(screen.getByRole('button', { name: 'Variables panel' }))

    expect(useUIStore.getState().globalVariablesPanelOpen).toBe(true)
    expect(useUIStore.getState().globalVariablesPanelTab).toBe('project')
  })

  // ── Read-only state ──────────────────────────────────────────────────────

  it('renders the base URL as muted read-only text for non-owner roles', () => {
    renderWithProviders(<OverviewTab project={makeProject({ my_role: 'backend' })} />)
    expect(screen.getByText('https://api.example.com')).toBeInTheDocument()
    expect(screen.queryByLabelText('Base URL')).not.toBeInTheDocument()
  })

  it('renders a markdown project description as formatted text', () => {
    renderWithProviders(
      <OverviewTab project={makeProject({ my_role: 'qa', description: 'Books **Public** API, see [docs](https://x.test)' })} />,
    )
    expect(screen.getByText('Public').tagName).toBe('STRONG')
    const link = screen.getByRole('link', { name: 'docs' })
    expect(link).toHaveAttribute('href', 'https://x.test')
    expect(link.getAttribute('rel')).toContain('noopener')
    expect(screen.queryByText(/\*\*/)).not.toBeInTheDocument()
  })

  it('offers "Remove string from all endpoints" to a non-owner granted edit rights', async () => {
    const user = userEvent.setup()
    renderWithProviders(<OverviewTab project={makeProject({ my_role: 'qa', my_can_edit: true })} />)
    await user.click(screen.getByRole('button', { name: 'Maintenance' }))
    expect(screen.getByLabelText('Remove string from all endpoints')).toBeInTheDocument()
    expect(screen.queryByLabelText('Base URL')).not.toBeInTheDocument()
  })

  it('hides Maintenance from a backend member whose edit right was revoked', () => {
    renderWithProviders(<OverviewTab project={makeProject({ my_role: 'backend', my_can_edit: false })} />)
    expect(screen.queryByRole('button', { name: 'Maintenance' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Remove string from all endpoints')).not.toBeInTheDocument()
  })

  it('shows the Base URL placeholder and drops the old hint sentence', () => {
    renderWithProviders(<OverviewTab project={makeProject({ base_url: '' })} />)
    expect(screen.getByLabelText<HTMLInputElement>('Base URL')).toHaveAttribute(
      'placeholder',
      'https://api.example.com or {{apiHost}}',
    )
    expect(screen.queryByText(/Shown as the host on the Base URL chip/)).not.toBeInTheDocument()
  })

  it('keeps Maintenance closed on first render', () => {
    renderWithProviders(<OverviewTab project={makeProject()} />)
    expect(screen.getByRole('button', { name: 'Maintenance' })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByLabelText('Remove string from all endpoints')).not.toBeInTheDocument()
  })

  it("exposes the Base URL hint as the 'About Base URL' button's description", () => {
    renderWithProviders(<OverviewTab project={makeProject()} />)
    expect(screen.getByRole('button', { name: 'About Base URL' })).toHaveAccessibleDescription(
      /Variables panel/,
    )
  })

  // ── Verified badge ───────────────────────────────────────────────────────

  it('shows a verified badge next to the name for a verified project (owner view)', () => {
    renderWithProviders(<OverviewTab project={makeProject({ is_verified: true })} />)
    expect(screen.getByTitle('Verified project — this is the canonical version')).toBeInTheDocument()
  })

  it('shows a verified badge next to the name for a verified project (read-only view)', () => {
    renderWithProviders(<OverviewTab project={makeProject({ my_role: 'qa', is_verified: true })} />)
    expect(screen.getByTitle('Verified project — this is the canonical version')).toBeInTheDocument()
  })

  it('does not show a verified badge for an unverified project', () => {
    renderWithProviders(<OverviewTab project={makeProject({ is_verified: false })} />)
    expect(screen.queryByTitle('Verified project — this is the canonical version')).not.toBeInTheDocument()
  })

  // ── Official badge ───────────────────────────────────────────────────────

  it('shows an Official badge next to the name of the official project (read-only view)', () => {
    renderWithProviders(<OverviewTab project={makeProject({ my_role: 'qa', is_official: true })} />)
    expect(screen.getByText('Official')).toBeInTheDocument()
    expect(screen.getByTitle("Postboy's own API, kept current on each deploy. View-only.")).toBeInTheDocument()
  })

  it('shows an Official badge next to the Name label for an editor (admin view)', () => {
    renderWithProviders(<OverviewTab project={makeProject({ is_official: true })} />)
    expect(screen.getByText('Official')).toBeInTheDocument()
  })

  it('shows no Official badge on an ordinary project', () => {
    renderWithProviders(<OverviewTab project={makeProject({ is_official: false })} />)
    expect(screen.queryByText('Official')).not.toBeInTheDocument()
  })

  // ── Empty / boundary state ───────────────────────────────────────────────

  it('shows an em dash placeholder when base_url is null for a read-only role', () => {
    renderWithProviders(<OverviewTab project={makeProject({ my_role: 'qa', base_url: null })} />)
    expect(screen.getByText('—')).toBeInTheDocument()
  })

  // ── Variable autocomplete ─────────────────────────────────────────────────

  it('opens the variable autocomplete dropdown when typing {{ into the Base URL field', async () => {
    const user = userEvent.setup()
    useAuthStore.setState({ token: mockToken, user: mockUser })
    setMockGlobalVariables([{ key: 'env', value: 'staging' }])
    renderWithProviders(<OverviewTab project={makeProject({ base_url: '' })} />)
    const baseUrlInput = screen.getByLabelText('Base URL')
    await user.type(baseUrlInput, '{{{{') // userEvent escaping: {{ → {, so {{{{ → {{
    expect(screen.getByRole('listbox', { name: 'Variable suggestions' })).toBeInTheDocument()
  })
})
