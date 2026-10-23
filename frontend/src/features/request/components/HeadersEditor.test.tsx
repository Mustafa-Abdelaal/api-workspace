import type { ComponentProps } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useUIStore, resetUIStore } from '@/lib/store'
import { HeadersEditor } from './HeadersEditor'
import type { ProjectDefaultHeader } from '@/types/project'

const TAB_ID = 'headers-editor-test-tab'

function seedDraft() {
  useUIStore.setState({
    requestDrafts: {
      [TAB_ID]: { method: 'GET', url: '/test', headers: [], body: '' },
    },
  })
}

function renderEditor(props: Partial<ComponentProps<typeof HeadersEditor>> = {}) {
  return renderWithProviders(<HeadersEditor tabId={TAB_ID} {...props} />)
}

describe('HeadersEditor', () => {
  beforeEach(() => {
    resetUIStore()
  })

  // ── Empty state ────────────────────────────────────────────────────────────

  it('shows no header rows when the draft has an empty headers array', () => {
    seedDraft()
    renderEditor()
    expect(screen.queryByRole('combobox', { name: 'Header name' })).not.toBeInTheDocument()
  })

  it('renders the "Add Header" button', () => {
    seedDraft()
    renderEditor()
    expect(screen.getByRole('button', { name: 'Add Header' })).toBeInTheDocument()
  })

  // ── Adding headers ─────────────────────────────────────────────────────────

  it('appends a new blank row when "Add Header" is clicked', async () => {
    const user = userEvent.setup()
    seedDraft()
    renderEditor()

    await user.click(screen.getByRole('button', { name: 'Add Header' }))

    expect(useUIStore.getState().requestDrafts[TAB_ID].headers).toHaveLength(1)
    expect(screen.getByRole('combobox', { name: 'Header name' })).toBeInTheDocument()
  })

  it('appends multiple rows independently', async () => {
    const user = userEvent.setup()
    seedDraft()
    renderEditor()

    await user.click(screen.getByRole('button', { name: 'Add Header' }))
    await user.click(screen.getByRole('button', { name: 'Add Header' }))

    expect(useUIStore.getState().requestDrafts[TAB_ID].headers).toHaveLength(2)
    expect(screen.getAllByRole('combobox', { name: 'Header name' })).toHaveLength(2)
  })

  // ── Editing a header row ───────────────────────────────────────────────────

  it('updates the header key in the store when the name input changes', async () => {
    const user = userEvent.setup()
    seedDraft()
    renderEditor()

    await user.click(screen.getByRole('button', { name: 'Add Header' }))
    await user.type(screen.getByRole('combobox', { name: 'Header name' }), 'Authorization')

    const [header] = useUIStore.getState().requestDrafts[TAB_ID].headers
    expect(header.key).toBe('Authorization')
  })

  it('updates the header value in the store when the value input changes', async () => {
    const user = userEvent.setup()
    seedDraft()
    renderEditor()

    await user.click(screen.getByRole('button', { name: 'Add Header' }))
    await user.type(screen.getByRole('combobox', { name: 'Header value' }), 'Bearer token123')

    const [header] = useUIStore.getState().requestDrafts[TAB_ID].headers
    expect(header.value).toBe('Bearer token123')
  })

  // ── Removing a header row ─────────────────────────────────────────────────

  it('removes the row when the Remove button is clicked', async () => {
    const user = userEvent.setup()
    seedDraft()
    renderEditor()

    await user.click(screen.getByRole('button', { name: 'Add Header' }))
    expect(screen.getByRole('combobox', { name: 'Header name' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Remove header' }))

    expect(useUIStore.getState().requestDrafts[TAB_ID].headers).toHaveLength(0)
    expect(screen.queryByRole('combobox', { name: 'Header name' })).not.toBeInTheDocument()
  })

  // ── Enabled toggle ─────────────────────────────────────────────────────────

  it('new rows default to enabled=true', async () => {
    const user = userEvent.setup()
    seedDraft()
    renderEditor()

    await user.click(screen.getByRole('button', { name: 'Add Header' }))

    const [header] = useUIStore.getState().requestDrafts[TAB_ID].headers
    expect(header.enabled).toBe(true)
    expect(screen.getByRole('checkbox', { name: 'Enable header' })).toBeChecked()
  })

  it('toggles enabled to false when the checkbox is unchecked', async () => {
    const user = userEvent.setup()
    seedDraft()
    renderEditor()

    await user.click(screen.getByRole('button', { name: 'Add Header' }))
    await user.click(screen.getByRole('checkbox', { name: 'Enable header' }))

    const [header] = useUIStore.getState().requestDrafts[TAB_ID].headers
    expect(header.enabled).toBe(false)
  })

  it('toggles back to enabled when the checkbox is clicked twice', async () => {
    const user = userEvent.setup()
    seedDraft()
    renderEditor()

    await user.click(screen.getByRole('button', { name: 'Add Header' }))
    const checkbox = screen.getByRole('checkbox', { name: 'Enable header' })
    await user.click(checkbox)
    await user.click(checkbox)

    const [header] = useUIStore.getState().requestDrafts[TAB_ID].headers
    expect(header.enabled).toBe(true)
  })

  // ── Multi-row regression guard ─────────────────────────────────────────────
  // Editing the second header must NOT change the first header's key.

  it('editing the second header key does not affect the first header', async () => {
    const user = userEvent.setup()
    seedDraft()
    renderEditor()

    // Add two rows
    await user.click(screen.getByRole('button', { name: 'Add Header' }))
    await user.click(screen.getByRole('button', { name: 'Add Header' }))

    const nameInputs = screen.getAllByRole('combobox', { name: 'Header name' })
    await user.type(nameInputs[0], 'First-Header')
    await user.type(nameInputs[1], 'Second-Header')

    const headers = useUIStore.getState().requestDrafts[TAB_ID].headers
    expect(headers[0].key).toBe('First-Header')
    expect(headers[1].key).toBe('Second-Header')
  })

  // ── Locked auth/project-default rows: copy affordance ─────────────────────

  it('shows a copy button for the auth-derived header value and copies it on click', async () => {
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)
    seedDraft()
    renderEditor({ authType: 'bearer', authConfig: { type: 'bearer', token: 'secret-token' } })

    const copyButton = screen.getByRole('button', { name: 'Copy header value' })
    await user.click(copyButton)

    expect(writeText).toHaveBeenCalledWith('Bearer secret-token')
  })

  it('does not show a copy button when no auth or project default headers are present', () => {
    seedDraft()
    renderEditor()
    expect(screen.queryByRole('button', { name: 'Copy header value' })).not.toBeInTheDocument()
  })

  // ── Inherited auth row (audit F-A7) ────────────────────────────────────────
  // `'inherit'` is the DB default for every endpoint, and used to render nothing at all,
  // so "inherits Bearer" and "inherits nothing" looked identical while one sent a header.

  it('renders the project default auth header when the endpoint auth type is inherit', async () => {
    const user = userEvent.setup()
    seedDraft()
    renderEditor({
      authType: 'inherit',
      authConfig: null,
      projectDefaultAuthType: 'bearer',
      projectDefaultAuthConfig: { type: 'bearer', token: 'project-token' },
    })

    expect(screen.getByText('Authorization')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Show authorization value' }))
    expect(screen.getByText('Bearer project-token')).toBeInTheDocument()
  })

  it('marks an inherited auth row as project-inherited, not Auth-tab-derived', () => {
    seedDraft()
    renderEditor({
      authType: 'inherit',
      authConfig: null,
      projectDefaultAuthType: 'bearer',
      projectDefaultAuthConfig: { type: 'bearer', token: 'project-token' },
    })

    expect(screen.getByLabelText('Project-inherited auth header')).toBeInTheDocument()
    expect(screen.queryByLabelText('Auth-derived header')).not.toBeInTheDocument()
  })

  it('marks a directly-configured auth row as Auth-tab-derived, not inherited', () => {
    seedDraft()
    renderEditor({ authType: 'bearer', authConfig: { type: 'bearer', token: 'own-token' } })

    expect(screen.getByLabelText('Auth-derived header')).toBeInTheDocument()
    expect(screen.queryByLabelText('Project-inherited auth header')).not.toBeInTheDocument()
  })

  it('renders no auth row when inherit resolves to no project default', () => {
    seedDraft()
    renderEditor({ authType: 'inherit', authConfig: null, projectDefaultAuthType: null, projectDefaultAuthConfig: null })

    expect(screen.queryByText('Authorization')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Show authorization value' })).not.toBeInTheDocument()
  })

  it('renders no auth row when inherit resolves to a project default of none', () => {
    seedDraft()
    renderEditor({ authType: 'inherit', authConfig: null, projectDefaultAuthType: 'none', projectDefaultAuthConfig: null })

    expect(screen.queryByText('Authorization')).not.toBeInTheDocument()
  })

  it('inherits an api_key project default under its configured header name', () => {
    seedDraft()
    renderEditor({
      authType: 'inherit',
      authConfig: null,
      projectDefaultAuthType: 'api_key',
      projectDefaultAuthConfig: { type: 'api_key', keyVariable: 'tenant_key', keyHeader: 'X-Tenant-Key' },
    })

    expect(screen.getByText('X-Tenant-Key')).toBeInTheDocument()
    expect(screen.getByText('{{tenant_key}}')).toBeInTheDocument()
  })

  it('ignores the project default when the endpoint sets its own auth type', () => {
    seedDraft()
    renderEditor({
      authType: 'api_key',
      authConfig: { type: 'api_key', keyVariable: 'own_key' },
      projectDefaultAuthType: 'bearer',
      projectDefaultAuthConfig: { type: 'bearer', token: 'project-token' },
    })

    expect(screen.getByText('X-API-Key')).toBeInTheDocument()
    expect(screen.queryByText('Authorization')).not.toBeInTheDocument()
  })

  // ── Preview must not claim a header dispatch suppresses ─────────────────────

  it('hides the derived auth row when an explicit Authorization header is present', () => {
    useUIStore.setState({
      requestDrafts: {
        [TAB_ID]: {
          method: 'GET',
          url: '/test',
          headers: [{ id: 'h1', key: 'Authorization', value: 'Bearer typed-by-hand', enabled: true }],
          body: '',
        },
      },
    })
    renderEditor({ authType: 'bearer', authConfig: { type: 'bearer', token: 'endpoint-token' } })

    expect(screen.queryByRole('button', { name: 'Show authorization value' })).not.toBeInTheDocument()
  })

  it('matches the explicit header case-insensitively, as dispatch does', () => {
    useUIStore.setState({
      requestDrafts: {
        [TAB_ID]: {
          method: 'GET',
          url: '/test',
          headers: [{ id: 'h1', key: 'authorization', value: 'Bearer typed-by-hand', enabled: true }],
          body: '',
        },
      },
    })
    renderEditor({ authType: 'bearer', authConfig: { type: 'bearer', token: 'endpoint-token' } })

    expect(screen.queryByRole('button', { name: 'Show authorization value' })).not.toBeInTheDocument()
  })

  it('still shows the derived auth row when the explicit Authorization header is disabled', () => {
    useUIStore.setState({
      requestDrafts: {
        [TAB_ID]: {
          method: 'GET',
          url: '/test',
          headers: [{ id: 'h1', key: 'Authorization', value: 'Bearer typed-by-hand', enabled: false }],
          body: '',
        },
      },
    })
    renderEditor({ authType: 'bearer', authConfig: { type: 'bearer', token: 'endpoint-token' } })

    expect(screen.getByRole('button', { name: 'Show authorization value' })).toBeInTheDocument()
  })

  it('keeps an api_key auth row visible alongside an explicit Authorization header', () => {
    useUIStore.setState({
      requestDrafts: {
        [TAB_ID]: {
          method: 'GET',
          url: '/test',
          headers: [{ id: 'h1', key: 'Authorization', value: 'Bearer typed-by-hand', enabled: true }],
          body: '',
        },
      },
    })
    renderEditor({ authType: 'api_key', authConfig: { type: 'api_key', keyVariable: 'tenant_key' } })

    // Only the Authorization-carrying types collide; a custom key header still ships.
    expect(screen.getByText('X-API-Key')).toBeInTheDocument()
  })

  // ── API key preview: no double-wrapping (audit F-A2) ────────────────────────

  it('previews a {{variable}}-form keyVariable without wrapping it a second time', () => {
    seedDraft()
    renderEditor({ authType: 'api_key', authConfig: { type: 'api_key', keyVariable: '{{tenant_key}}' } })

    expect(screen.getByText('{{tenant_key}}')).toBeInTheDocument()
    expect(screen.queryByText('{{{{tenant_key}}}}')).not.toBeInTheDocument()
  })

  it('still wraps a bare keyVariable name for the preview', () => {
    seedDraft()
    renderEditor({ authType: 'api_key', authConfig: { type: 'api_key', keyVariable: 'tenant_key' } })

    expect(screen.getByText('{{tenant_key}}')).toBeInTheDocument()
  })

  // ── Locked auth row: masking ───────────────────────────────────────────────

  it('masks the auth-derived header value by default', () => {
    seedDraft()
    renderEditor({ authType: 'bearer', authConfig: { type: 'bearer', token: 'secret-token' } })

    expect(screen.queryByText('Bearer secret-token')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Show authorization value' })).toBeInTheDocument()
  })

  it('reveals the real auth-derived value when the toggle is clicked, and can hide it again', async () => {
    const user = userEvent.setup()
    seedDraft()
    renderEditor({ authType: 'bearer', authConfig: { type: 'bearer', token: 'secret-token' } })

    await user.click(screen.getByRole('button', { name: 'Show authorization value' }))
    expect(screen.getByText('Bearer secret-token')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Hide authorization value' }))
    expect(screen.queryByText('Bearer secret-token')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Show authorization value' })).toBeInTheDocument()
  })

  it('keeps the copy button copying the real value while the auth row is masked', async () => {
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)
    seedDraft()
    renderEditor({ authType: 'bearer', authConfig: { type: 'bearer', token: 'secret-token' } })

    expect(screen.queryByText('Bearer secret-token')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Copy header value' }))

    expect(writeText).toHaveBeenCalledWith('Bearer secret-token')
  })

  // ── Editable header rows: copy affordance ─────────────────────────────────

  it('shows a copy button for a manually-added header row and copies its value on click', async () => {
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)
    seedDraft()
    renderEditor()

    await user.click(screen.getByRole('button', { name: 'Add Header' }))
    await user.type(screen.getByRole('combobox', { name: 'Header value' }), 'application/json')

    const copyButton = screen.getByRole('button', { name: 'Copy header value' })
    await user.click(copyButton)

    expect(writeText).toHaveBeenCalledWith('application/json')
  })

  it('gives each header row its own independent copy button', async () => {
    const user = userEvent.setup()
    seedDraft()
    renderEditor()

    await user.click(screen.getByRole('button', { name: 'Add Header' }))
    await user.click(screen.getByRole('button', { name: 'Add Header' }))

    expect(screen.getAllByRole('button', { name: 'Copy header value' })).toHaveLength(2)
  })

  // ── Links to Project Settings (UX-settings-entry-hidden) ─────────────────

  it('links inherited project headers and inherited auth to their Project Settings tabs', async () => {
    const user = userEvent.setup()
    seedDraft()
    renderEditor({
      projectId: 'proj-1',
      projectDefaultHeaders: [
        { id: 'dh-1', project_id: 'proj-1', key: 'Accept', value: 'application/json', order: 0, created_at: '', updated_at: '' },
      ],
      authType: 'inherit',
      authConfig: null,
      projectDefaultAuthType: 'bearer',
      projectDefaultAuthConfig: { type: 'bearer', token: 'project-token' },
    })

    await user.click(screen.getByRole('button', { name: 'Project Settings → Headers' }))
    expect(useUIStore.getState().activeProjectSettingsSubTab['proj-1']).toBe('headers')
    expect(useUIStore.getState().openTabs.some((t) => t.type === 'project' && t.projectId === 'proj-1')).toBe(true)

    await user.click(screen.getByRole('button', { name: 'Project Settings → Auth' }))
    expect(useUIStore.getState().activeProjectSettingsSubTab['proj-1']).toBe('auth')
  })

  it('shows no Project Settings link when nothing is inherited', () => {
    seedDraft()
    renderEditor({ projectId: 'proj-1', projectDefaultHeaders: [], authType: 'bearer', authConfig: { type: 'bearer', token: 'own' } })

    expect(screen.queryByText(/Inherited rows are set in/)).not.toBeInTheDocument()
  })

  // ── Project default header de-duplication (Phase 6.2 P0-2) ────────────────

  it('renders a project default header only once when the project has two rows differing only by key case', () => {
    seedDraft()
    const duplicates: ProjectDefaultHeader[] = [
      { id: 'dh-1', project_id: 'proj-1', key: 'Content-Type', value: 'application/json', order: 0, created_at: '', updated_at: '' },
      { id: 'dh-2', project_id: 'proj-1', key: 'content-type', value: 'application/json', order: 1, created_at: '', updated_at: '' },
    ]
    renderEditor({ projectDefaultHeaders: duplicates })

    expect(screen.getAllByTitle('Content-Type')).toHaveLength(1)
  })

  it('keeps showing a project default header that only a disabled row of the same key shadows, as Send still sends it', () => {
    useUIStore.setState({
      requestDrafts: {
        [TAB_ID]: { method: 'POST', url: '/test', headers: [{ id: 'h1', key: 'Content-Type', value: 'multipart/form-data', enabled: false }], body: '' },
      },
    })
    const defaults: ProjectDefaultHeader[] = [
      { id: 'dh-1', project_id: 'proj-1', key: 'Content-Type', value: 'application/json', order: 0, created_at: '', updated_at: '' },
    ]
    renderEditor({ projectDefaultHeaders: defaults })

    expect(screen.getByTitle('application/json')).toBeInTheDocument()
  })

  // ── Query-param API key never previews as a header (audit F-A3/new) ────────
  // `keyLocation: 'query'` sends the credential in the URL, not a header — the earlier
  // fix for a bare-name-vs-{{var}} api_key preview (F-A2) didn't account for this, and
  // reintroduced the "preview lies about what's sent" failure mode F-A7 closed.

  it('renders no header row for an api_key config with keyLocation: query', () => {
    seedDraft()
    renderEditor({
      authType: 'api_key',
      authConfig: { type: 'api_key', keyVariable: 'tenant_key', keyLocation: 'query' },
    })

    expect(screen.queryByText('X-API-Key')).not.toBeInTheDocument()
    expect(screen.queryByText('{{tenant_key}}')).not.toBeInTheDocument()
  })

  it('still renders a header row for an api_key config with keyLocation: header (default)', () => {
    seedDraft()
    renderEditor({
      authType: 'api_key',
      authConfig: { type: 'api_key', keyVariable: 'tenant_key' },
    })

    expect(screen.getByText('X-API-Key')).toBeInTheDocument()
  })

  // ── Bearer preview reflects a custom scheme override, not a hardcoded "Bearer" ──
  // F-A3 added an optional `scheme` override (e.g. `Token`, `ApiKey`) to bearer auth,
  // wired into the wire-level resolver (authInjector.ts) — but this preview kept
  // hardcoding the literal word "Bearer", so a custom-scheme endpoint's Headers tab
  // showed a preview that lied about what was actually sent.

  it('previews a bearer auth header using its configured scheme override', async () => {
    const user = userEvent.setup()
    seedDraft()
    renderEditor({
      authType: 'bearer',
      authConfig: { type: 'bearer', token: 'own-token', scheme: 'Token' },
    })

    await user.click(screen.getByRole('button', { name: 'Show authorization value' }))
    expect(screen.getByText('Token own-token')).toBeInTheDocument()
    expect(screen.queryByText('Bearer own-token')).not.toBeInTheDocument()
  })

  it('masks a custom-scheme bearer value before it is revealed', () => {
    seedDraft()
    renderEditor({
      authType: 'bearer',
      authConfig: { type: 'bearer', token: 'own-token', scheme: 'Token' },
    })

    expect(screen.queryByText('Token own-token')).not.toBeInTheDocument()
    expect(screen.getByText(/^Token •+$/)).toBeInTheDocument()
  })

  // ── Auth wins over a colliding project default (audit F-A4) ─────────────────
  // Dispatch now makes the injected auth header win a key collision with a project
  // default outright — the preview must say so instead of showing two live-looking rows.

  it('marks a project default header struck-through when it collides with the auth-derived header', () => {
    seedDraft()
    const defaults: ProjectDefaultHeader[] = [
      { id: 'dh-1', project_id: 'proj-1', key: 'authorization', value: 'Basic PROJECTDEFAULT', order: 0, created_at: '', updated_at: '' },
    ]
    renderEditor({
      authType: 'bearer',
      authConfig: { type: 'bearer', token: 'endpoint-token' },
      projectDefaultHeaders: defaults,
    })

    const row = screen.getByTitle('Basic PROJECTDEFAULT')
    expect(row.className).toContain('line-through')
    expect(screen.getByText('overridden by auth')).toBeInTheDocument()
  })

  it('does not mark a non-colliding project default header as overridden', () => {
    seedDraft()
    const defaults: ProjectDefaultHeader[] = [
      { id: 'dh-1', project_id: 'proj-1', key: 'Accept', value: 'application/json', order: 0, created_at: '', updated_at: '' },
    ]
    renderEditor({
      authType: 'bearer',
      authConfig: { type: 'bearer', token: 'endpoint-token' },
      projectDefaultHeaders: defaults,
    })

    const row = screen.getByTitle('application/json')
    expect(row.className).not.toContain('line-through')
    expect(screen.getByText('project')).toBeInTheDocument()
  })

  // ── Browser-forbidden header warning (audit F-H5) ───────────────────────────
  // Browsers silently drop these when sent via fetch() from `dispatchDirect` — no
  // error surfaces anywhere on the wire, so the Headers tab has to say so instead.

  it('warns on a manually-typed header key the browser will not let script set', async () => {
    const user = userEvent.setup()
    seedDraft()
    renderEditor()

    await user.click(screen.getByRole('button', { name: 'Add Header' }))
    await user.type(screen.getByRole('combobox', { name: 'Header name' }), 'Cookie')

    expect(screen.getByLabelText('Warning: "Cookie" cannot be set by the browser and may be dropped')).toBeInTheDocument()
  })

  it('matches the forbidden header name case-insensitively', async () => {
    const user = userEvent.setup()
    seedDraft()
    renderEditor()

    await user.click(screen.getByRole('button', { name: 'Add Header' }))
    await user.type(screen.getByRole('combobox', { name: 'Header name' }), 'host')

    expect(screen.getByLabelText('Warning: "host" cannot be set by the browser and may be dropped')).toBeInTheDocument()
  })

  it('does not warn on an ordinary header key', async () => {
    const user = userEvent.setup()
    seedDraft()
    renderEditor()

    await user.click(screen.getByRole('button', { name: 'Add Header' }))
    await user.type(screen.getByRole('combobox', { name: 'Header name' }), 'Content-Type')

    expect(screen.queryByLabelText(/cannot be set by the browser/)).not.toBeInTheDocument()
  })

  it('does not warn on a disabled row carrying a forbidden header key', async () => {
    useUIStore.setState({
      requestDrafts: {
        [TAB_ID]: {
          method: 'GET',
          url: '/test',
          headers: [{ id: 'h1', key: 'Cookie', value: 'session=1', enabled: false }],
          body: '',
        },
      },
    })
    renderEditor()

    expect(screen.queryByLabelText(/cannot be set by the browser/)).not.toBeInTheDocument()
  })

  it('warns on a project default header whose key the browser forbids', () => {
    seedDraft()
    const defaults: ProjectDefaultHeader[] = [
      { id: 'dh-1', project_id: 'proj-1', key: 'Origin', value: 'https://example.com', order: 0, created_at: '', updated_at: '' },
    ]
    renderEditor({ projectDefaultHeaders: defaults })

    expect(screen.getByLabelText('Warning: "Origin" cannot be set by the browser and may be dropped')).toBeInTheDocument()
  })

  // ── Bulk edit ──────────────────────────────────────────────────────────────

  it('defaults to Table mode and hides the bulk textarea', () => {
    seedDraft()
    renderEditor()

    const tablist = within(screen.getByRole('tablist', { name: 'Header input mode' }))
    expect(tablist.getByRole('tab', { name: 'Table' })).toHaveAttribute('aria-selected', 'true')
    expect(tablist.getByRole('tab', { name: 'Bulk Edit' })).toHaveAttribute('aria-selected', 'false')
    expect(screen.queryByRole('textbox', { name: 'Bulk edit headers' })).not.toBeInTheDocument()
  })

  it('seeds the bulk textarea from existing headers when switching to Bulk Edit', async () => {
    const user = userEvent.setup()
    useUIStore.setState({
      requestDrafts: {
        [TAB_ID]: {
          method: 'GET',
          url: '/test',
          headers: [
            { id: 'h1', key: 'Content-Type', value: 'application/json', enabled: true },
            { id: 'h2', key: 'X-Debug', value: '1', enabled: false },
          ],
          body: '',
        },
      },
    })
    renderEditor()

    await user.click(within(screen.getByRole('tablist', { name: 'Header input mode' })).getByRole('tab', { name: 'Bulk Edit' }))

    const textarea = screen.getByRole('textbox', { name: 'Bulk edit headers' })
    expect(textarea).toHaveValue('Content-Type: application/json\n// X-Debug: 1')
  })

  it('parses bulk-edited text into header rows in the store, including disabled rows', async () => {
    const user = userEvent.setup()
    seedDraft()
    renderEditor()

    await user.click(within(screen.getByRole('tablist', { name: 'Header input mode' })).getByRole('tab', { name: 'Bulk Edit' }))
    await user.type(screen.getByRole('textbox', { name: 'Bulk edit headers' }), 'Authorization: Bearer abc123')

    const headers = useUIStore.getState().requestDrafts[TAB_ID].headers
    expect(headers).toEqual([
      expect.objectContaining({ key: 'Authorization', value: 'Bearer abc123', enabled: true }),
    ])
  })

  it('switches back to Table mode showing the bulk-edited rows', async () => {
    const user = userEvent.setup()
    seedDraft()
    renderEditor()

    const tablist = within(screen.getByRole('tablist', { name: 'Header input mode' }))
    await user.click(tablist.getByRole('tab', { name: 'Bulk Edit' }))
    await user.type(screen.getByRole('textbox', { name: 'Bulk edit headers' }), 'X-Test: value')
    await user.click(tablist.getByRole('tab', { name: 'Table' }))

    expect(screen.getByRole('combobox', { name: 'Header name' })).toHaveValue('X-Test')
    expect(screen.getByRole('combobox', { name: 'Header value' })).toHaveValue('value')
  })
})

describe('HeadersEditor — team notes (ADR 038 §3)', () => {
  beforeEach(() => resetUIStore())

  it('shows the note keyed by a header under its row, matching the name in any case', () => {
    useUIStore.setState({
      requestDrafts: {
        [TAB_ID]: { method: 'GET', url: '/test', headers: [{ id: 'h1', key: 'x-tenant', value: 'acme', enabled: true }], body: '' },
      },
    })
    renderEditor({ fieldNotes: { 'header:X-Tenant': 'The tenant slug' } })
    expect(screen.getByText('The tenant slug')).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Header value' })).toHaveAccessibleDescription('Team note: The tenant slug')
  })
})
