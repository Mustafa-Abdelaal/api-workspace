import type { ComponentProps } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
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
    expect(screen.queryByRole('textbox', { name: 'Header name' })).not.toBeInTheDocument()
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
    expect(screen.getByRole('textbox', { name: 'Header name' })).toBeInTheDocument()
  })

  it('appends multiple rows independently', async () => {
    const user = userEvent.setup()
    seedDraft()
    renderEditor()

    await user.click(screen.getByRole('button', { name: 'Add Header' }))
    await user.click(screen.getByRole('button', { name: 'Add Header' }))

    expect(useUIStore.getState().requestDrafts[TAB_ID].headers).toHaveLength(2)
    expect(screen.getAllByRole('textbox', { name: 'Header name' })).toHaveLength(2)
  })

  // ── Editing a header row ───────────────────────────────────────────────────

  it('updates the header key in the store when the name input changes', async () => {
    const user = userEvent.setup()
    seedDraft()
    renderEditor()

    await user.click(screen.getByRole('button', { name: 'Add Header' }))
    await user.type(screen.getByRole('textbox', { name: 'Header name' }), 'Authorization')

    const [header] = useUIStore.getState().requestDrafts[TAB_ID].headers
    expect(header.key).toBe('Authorization')
  })

  it('updates the header value in the store when the value input changes', async () => {
    const user = userEvent.setup()
    seedDraft()
    renderEditor()

    await user.click(screen.getByRole('button', { name: 'Add Header' }))
    await user.type(screen.getByRole('textbox', { name: 'Header value' }), 'Bearer token123')

    const [header] = useUIStore.getState().requestDrafts[TAB_ID].headers
    expect(header.value).toBe('Bearer token123')
  })

  // ── Removing a header row ─────────────────────────────────────────────────

  it('removes the row when the Remove button is clicked', async () => {
    const user = userEvent.setup()
    seedDraft()
    renderEditor()

    await user.click(screen.getByRole('button', { name: 'Add Header' }))
    expect(screen.getByRole('textbox', { name: 'Header name' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Remove header' }))

    expect(useUIStore.getState().requestDrafts[TAB_ID].headers).toHaveLength(0)
    expect(screen.queryByRole('textbox', { name: 'Header name' })).not.toBeInTheDocument()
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

    const nameInputs = screen.getAllByRole('textbox', { name: 'Header name' })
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
    await user.type(screen.getByRole('textbox', { name: 'Header value' }), 'application/json')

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
})
