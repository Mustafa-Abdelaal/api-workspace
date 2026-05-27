import { beforeEach, describe, expect, it } from 'vitest'
import { screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useUIStore } from '@/lib/store'
import { BodyEditor } from './BodyEditor'
import type { HttpMethod } from '@/types/endpoint'

const TAB_ID = 'body-editor-test-tab'

function seedDraft(body = '') {
  useUIStore.setState({
    requestDrafts: {
      [TAB_ID]: { method: 'POST', url: '/test', headers: [], body },
    },
  })
}

function renderEditor(method: HttpMethod = 'POST') {
  return renderWithProviders(<BodyEditor tabId={TAB_ID} method={method} />)
}

describe('BodyEditor', () => {
  beforeEach(() => {
    useUIStore.setState({ requestDrafts: {}, responseResults: {} })
  })

  // ── Visibility by method ───────────────────────────────────────────────────

  it('renders the textarea for POST', () => {
    seedDraft()
    renderEditor('POST')
    expect(screen.getByRole('textbox', { name: 'Request body' })).toBeInTheDocument()
  })

  it('renders the textarea for PUT', () => {
    seedDraft()
    renderEditor('PUT')
    expect(screen.getByRole('textbox', { name: 'Request body' })).toBeInTheDocument()
  })

  it('renders the textarea for PATCH', () => {
    seedDraft()
    renderEditor('PATCH')
    expect(screen.getByRole('textbox', { name: 'Request body' })).toBeInTheDocument()
  })

  it('returns null for GET — no textarea rendered', () => {
    seedDraft()
    const { container } = renderEditor('GET')
    expect(container.firstChild).toBeNull()
    expect(screen.queryByRole('textbox', { name: 'Request body' })).not.toBeInTheDocument()
  })

  it('returns null for DELETE — no textarea rendered', () => {
    seedDraft()
    const { container } = renderEditor('DELETE')
    expect(container.firstChild).toBeNull()
  })

  // ── Content display ────────────────────────────────────────────────────────

  it('shows the current body from the store', () => {
    seedDraft('hello world')
    renderEditor()
    expect(screen.getByRole('textbox', { name: 'Request body' })).toHaveValue('hello world')
  })

  it('shows an empty textarea when the draft body is empty', () => {
    seedDraft('')
    renderEditor()
    expect(screen.getByRole('textbox', { name: 'Request body' })).toHaveValue('')
  })

  // ── Typing ─────────────────────────────────────────────────────────────────
  //
  // Use fireEvent.change for JSON strings — userEvent.type interprets "{" as a
  // keyboard modifier open-brace and would throw a parse error on '{"key": 1}'.

  it('calls setDraftBody when the textarea value changes', () => {
    seedDraft()
    renderEditor()

    fireEvent.change(screen.getByRole('textbox', { name: 'Request body' }), {
      target: { value: '{"x":1}' },
    })

    expect(useUIStore.getState().requestDrafts[TAB_ID].body).toBe('{"x":1}')
  })

  it('updates the store for plain text input', async () => {
    const user = userEvent.setup()
    seedDraft()
    renderEditor()

    // Plain text has no special characters — safe to use userEvent.type
    await user.type(screen.getByRole('textbox', { name: 'Request body' }), 'some text')

    expect(useUIStore.getState().requestDrafts[TAB_ID].body).toBe('some text')
  })

  // ── JSON validation warning ────────────────────────────────────────────────

  it('does NOT show the JSON warning when the body is empty', () => {
    seedDraft('')
    renderEditor()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('does NOT show the JSON warning when the body is whitespace-only', () => {
    // body.trim() === '' → JSON.parse is never called → isValidJson stays true.
    // Removing the trim() guard would cause JSON.parse('   ') to throw (SyntaxError)
    // and show a spurious warning on an effectively absent body.
    seedDraft('   ')
    renderEditor()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('does NOT show the JSON warning when the body is valid JSON', () => {
    seedDraft('{"key":"value"}')
    renderEditor()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows the JSON warning when the body is invalid JSON', () => {
    seedDraft('{broken')
    renderEditor()
    expect(screen.getByRole('alert')).toHaveTextContent('Invalid JSON')
  })

  it('hides the JSON warning after the textarea is updated to valid JSON', () => {
    seedDraft('{broken')
    renderEditor()

    // Warning is showing
    expect(screen.getByRole('alert')).toBeInTheDocument()

    // Fix it via fireEvent.change (avoids { escape issues with userEvent.type)
    fireEvent.change(screen.getByRole('textbox', { name: 'Request body' }), {
      target: { value: '{"ok":true}' },
    })

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
