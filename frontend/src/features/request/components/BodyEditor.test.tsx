import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, screen, fireEvent, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { renderWithProviders } from '@/test/renderWithProviders'
import { server } from '@/test/server'
import { useUIStore, resetUIStore } from '@/lib/store'
import { useAuthStore } from '@/lib/authStore'
import { mockDTO, mockDTOFields, mockUser } from '@/test/handlers'
import { BodyEditor } from './BodyEditor'
import { newBinaryRow } from '@/lib/multipartBody'
import type { HttpMethod } from '@/types/endpoint'
import { HistoryChangesContext, type HistoryChanges } from '@/components/journal/HistoryChangesContext'
import type { RequestChangeLine } from '@/lib/requestChanges'

const TAB_ID = 'body-editor-test-tab'

const JSON_CT = { id: 'ct', key: 'Content-Type', value: 'application/json', enabled: true }

// Forces Raw mode explicitly — these tests exercise Raw-specific behavior
// (JSON textarea, validation warnings), independent of whichever mode is the
// default. The default itself is covered separately below.
function seedDraft(body = '', headers: typeof JSON_CT[] = []) {
  useUIStore.setState({
    requestDrafts: {
      [TAB_ID]: { method: 'POST', url: '/test', headers, body },
    },
    bodyModes: { [TAB_ID]: 'raw' },
  })
}

function seedDraftJson(body = '') {
  seedDraft(body, [JSON_CT])
}

function renderEditor(method: HttpMethod = 'POST') {
  return renderWithProviders(<BodyEditor tabId={TAB_ID} method={method} />)
}

describe('BodyEditor', () => {
  beforeEach(() => {
    resetUIStore()
  })

  // ── Keyboard navigation of the Form / Urlencoded / Raw strip ───────────────

  it('arrow keys move focus along the body-mode tabs without switching mode; Enter opens the focused one', async () => {
    const user = userEvent.setup()
    seedDraftJson('{"a":1}')
    useUIStore.setState({ bodyModes: { [TAB_ID]: 'form' } })
    renderEditor('POST')
    const strip = within(screen.getByRole('tablist', { name: 'Body input mode' }))
    strip.getByRole('tab', { name: 'Fields' }).focus()

    await user.keyboard('{ArrowRight}')
    expect(strip.getByRole('tab', { name: 'Urlencoded' })).toHaveFocus()
    // Passing over Urlencoded must not rewrite the Content-Type header or change the mode.
    expect(useUIStore.getState().bodyModes[TAB_ID]).toBe('form')
    expect(useUIStore.getState().requestDrafts[TAB_ID].headers[0].value).toBe('application/json')

    await user.keyboard('{ArrowRight}')
    expect(strip.getByRole('tab', { name: 'Form-data' })).toHaveFocus()
    expect(useUIStore.getState().bodyModes[TAB_ID]).toBe('form')

    await user.keyboard('{ArrowRight}')
    expect(strip.getByRole('tab', { name: 'Binary' })).toHaveFocus()
    await user.keyboard('{ArrowRight}')
    expect(strip.getByRole('tab', { name: 'Raw' })).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(useUIStore.getState().bodyModes[TAB_ID]).toBe('raw')
  })

  it('Binary asks for the file again when only its name was saved, then shows the picked file', async () => {
    const user = userEvent.setup()
    seedDraftJson('{"a":1}')
    useUIStore.setState({ bodyModes: { [TAB_ID]: 'binary' }, multipartRows: { [TAB_ID]: [newBinaryRow('face.png')] } })
    renderEditor('POST')
    expect(screen.getByRole('button', { name: 'Choose the file again' })).toBeInTheDocument()
    // The request's own Content-Type header is what goes out, so the chip shows it.
    expect(screen.getByRole('button', { name: /^Content-Type application\/json\./ })).toHaveTextContent('application/json')

    await user.upload(screen.getByLabelText('Body file'), new File(['abc'], 'other.png', { type: 'image/png' }))

    expect(screen.getByText('other.png · 3 B')).toBeInTheDocument()
    act(() => useUIStore.setState((s) => ({ requestDrafts: { ...s.requestDrafts, [TAB_ID]: { ...s.requestDrafts[TAB_ID], headers: [] } } })))
    expect(screen.getByRole('button', { name: /^Content-Type image\/png\./ })).toHaveTextContent('image/png')
    expect(screen.getByRole('button', { name: 'Change file' })).toBeInTheDocument()
    expect(useUIStore.getState().multipartRows[TAB_ID][0].fileName).toBe('other.png')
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

  it('renders the textarea and the ignored-body hint icon for GET', () => {
    seedDraft()
    renderEditor('GET')
    expect(screen.getByRole('textbox', { name: 'Request body' })).toBeInTheDocument()
    expect(screen.getByLabelText('Some servers ignore a GET body')).toBeInTheDocument()
  })

  it('renders the textarea and the ignored-body hint icon for DELETE', () => {
    seedDraft()
    renderEditor('DELETE')
    expect(screen.getByRole('textbox', { name: 'Request body' })).toBeInTheDocument()
    expect(screen.getByLabelText('Some servers ignore a DELETE body')).toBeInTheDocument()
  })

  it('shows no ignored-body hint for POST', () => {
    seedDraft()
    renderEditor('POST')
    expect(screen.queryByLabelText(/Some servers ignore/)).not.toBeInTheDocument()
  })

  it('returns null for a method without a body (HEAD)', () => {
    seedDraft()
    const { container } = renderEditor('HEAD' as HttpMethod)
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
    seedDraftJson('')
    renderEditor()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('does NOT show the JSON warning when the body is whitespace-only', () => {
    // body.trim() === '' → JSON.parse is never called → isValidJson stays true.
    // Removing the trim() guard would cause JSON.parse('   ') to throw (SyntaxError)
    // and show a spurious warning on an effectively absent body.
    seedDraftJson('   ')
    renderEditor()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('does NOT show the JSON warning when the body is valid JSON', () => {
    seedDraftJson('{"key":"value"}')
    renderEditor()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows the JSON warning when the body is invalid JSON', () => {
    seedDraftJson('{broken')
    renderEditor()
    expect(screen.getByRole('alert')).toHaveTextContent('Invalid JSON')
  })

  it('shows the line and column of the JSON parse error for a single-line body', () => {
    seedDraftJson('{"a":1,}')
    renderEditor()
    expect(screen.getByRole('alert')).toHaveTextContent('line 1, column 8')
  })

  it('shows the line and column of the JSON parse error for a multi-line body', () => {
    seedDraftJson('{\n  "a": 1,\n  "b": 2,\n}')
    renderEditor()
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Invalid JSON')
    expect(alert).toHaveTextContent(/line \d+, column \d+/)
  })

  it('hides the JSON warning after the textarea is updated to valid JSON', () => {
    seedDraftJson('{broken')
    renderEditor()

    // Warning is showing
    expect(screen.getByRole('alert')).toBeInTheDocument()

    // Fix it via fireEvent.change (avoids { escape issues with userEvent.type)
    fireEvent.change(screen.getByRole('textbox', { name: 'Request body' }), {
      target: { value: '{"ok":true}' },
    })

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  // ── Form / Raw mode toggle ─────────────────────────────────────────────────

  it('renders Form, Urlencoded, and Raw toggle tabs for body methods', () => {
    seedDraft()
    renderEditor('POST')
    expect(screen.getByRole('tab', { name: 'Fields' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Urlencoded' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Raw' })).toBeInTheDocument()
  })

  it('Form tab is selected by default when no bodyMode is set for the tab', () => {
    // Unlike seedDraft(), this does not force a bodyMode — it verifies the
    // actual fallback (Task 7.3: Form is the default, not Raw).
    useUIStore.setState({
      requestDrafts: {
        [TAB_ID]: { method: 'POST', url: '/test', headers: [], body: '' },
      },
    })
    renderEditor()
    expect(screen.getByRole('tab', { name: 'Fields' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'Raw' })).toHaveAttribute('aria-selected', 'false')
  })

  it('does not render Form/Urlencoded/Raw toggle for HEAD (body not supported)', () => {
    seedDraft()
    renderEditor('HEAD' as HttpMethod)
    expect(screen.queryByRole('tab', { name: 'Fields' })).not.toBeInTheDocument()
    expect(screen.queryByRole('tab', { name: 'Urlencoded' })).not.toBeInTheDocument()
    expect(screen.queryByRole('tab', { name: 'Raw' })).not.toBeInTheDocument()
  })

  it('switching to Form mode hides the textarea and shows the Add Row interface', async () => {
    const user = userEvent.setup()
    seedDraft()
    renderEditor()
    await user.click(screen.getByRole('tab', { name: 'Fields' }))
    expect(screen.queryByRole('textbox', { name: 'Request body' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add Row' })).toBeInTheDocument()
    expect(useUIStore.getState().bodyModes[TAB_ID]).toBe('form')
  })

  it('switching back to Raw mode restores the textarea', async () => {
    const user = userEvent.setup()
    seedDraft()
    renderEditor()
    await user.click(screen.getByRole('tab', { name: 'Fields' }))
    await user.click(screen.getByRole('tab', { name: 'Raw' }))
    expect(screen.getByRole('textbox', { name: 'Request body' })).toBeInTheDocument()
    expect(useUIStore.getState().bodyModes[TAB_ID]).toBe('raw')
  })

  it('parses an existing JSON body into form rows when switching to Form mode', async () => {
    const user = userEvent.setup()
    seedDraft('{"name":"Alice","role":"admin"}')
    renderEditor()
    await user.click(screen.getByRole('tab', { name: 'Fields' }))
    const rows = useUIStore.getState().formRows[TAB_ID]
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({ key: 'name', value: 'Alice', enabled: true })
    expect(rows[1]).toMatchObject({ key: 'role', value: 'admin', enabled: true })
  })

  it('starts with empty form rows when raw body is not valid JSON', async () => {
    const user = userEvent.setup()
    seedDraft('{not valid json}')
    renderEditor()
    await user.click(screen.getByRole('tab', { name: 'Fields' }))
    expect(useUIStore.getState().formRows[TAB_ID]).toHaveLength(0)
  })

  it('serializes form rows back to JSON when switching from Form to Raw', async () => {
    const user = userEvent.setup()
    seedDraft('{"x":"1"}')
    renderEditor()
    // Parse into form
    await user.click(screen.getByRole('tab', { name: 'Fields' }))
    expect(useUIStore.getState().formRows[TAB_ID]).toHaveLength(1)
    // Serialize back to raw
    await user.click(screen.getByRole('tab', { name: 'Raw' }))
    const body = useUIStore.getState().requestDrafts[TAB_ID].body
    expect(JSON.parse(body)).toEqual({ x: '1' })
  })

  // ── Urlencoded mode ─────────────────────────────────────────────────────────

  it('switching to Urlencoded mode hides the textarea and shows the Add Row interface', async () => {
    const user = userEvent.setup()
    seedDraft()
    renderEditor()
    await user.click(screen.getByRole('tab', { name: 'Urlencoded' }))
    expect(screen.queryByRole('textbox', { name: 'Request body' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add Row' })).toBeInTheDocument()
    expect(useUIStore.getState().bodyModes[TAB_ID]).toBe('urlencoded')
  })

  it('quick-loads the Form tab\'s rows on first switch to Urlencoded', async () => {
    const user = userEvent.setup()
    seedDraft()
    renderEditor()
    await user.click(screen.getByRole('tab', { name: 'Fields' }))
    await user.click(screen.getByRole('button', { name: 'Add Row' }))
    const formRowId = useUIStore.getState().formRows[TAB_ID][0].id
    useUIStore.getState().updateFormRow(TAB_ID, formRowId, { key: 'client_id', value: 'abc' })

    await user.click(screen.getByRole('tab', { name: 'Urlencoded' }))

    const rows = useUIStore.getState().urlencodedRows[TAB_ID]
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ key: 'client_id', value: 'abc' })
  })

  it('serializes urlencoded rows back to a key=value&... string when switching to Raw', async () => {
    const user = userEvent.setup()
    seedDraft()
    renderEditor()
    await user.click(screen.getByRole('tab', { name: 'Urlencoded' }))
    await user.click(screen.getByRole('button', { name: 'Add Row' }))
    const rowId = useUIStore.getState().urlencodedRows[TAB_ID][0].id
    useUIStore.getState().updateUrlencodedRow(TAB_ID, rowId, { key: 'grant_type', value: 'client_credentials' })

    await user.click(screen.getByRole('tab', { name: 'Raw' }))

    expect(useUIStore.getState().requestDrafts[TAB_ID].body).toBe('grant_type=client_credentials')
  })

  it('corrects an explicit Content-Type: application/json header when switching to Urlencoded', async () => {
    const user = userEvent.setup()
    seedDraft('', [JSON_CT])
    renderEditor()
    await user.click(screen.getByRole('tab', { name: 'Urlencoded' }))
    expect(useUIStore.getState().requestDrafts[TAB_ID].headers[0].value).toBe(
      'application/x-www-form-urlencoded',
    )
  })

  // ── DTO seeding on mount (P0-4) ─────────────────────────────────────────────
  //
  // handleSwitchToForm() already seeded form rows from dtoFields on an explicit
  // Raw→Form click; these cover the same seeding happening on mount for a tab
  // that opens directly in Form mode (the default), with no click at all.

  describe('DTO seeding on mount', () => {
    const ENDPOINT_ID = mockDTO.endpoint_id

    beforeEach(() => {
      resetUIStore()
      useAuthStore.setState({ token: 'valid-token', user: mockUser })
    })

    it('seeds form rows from the linked DTO on mount, with no manual toggle', async () => {
      useUIStore.setState({
        requestDrafts: {
          [TAB_ID]: { method: 'POST', url: '/test', headers: [], body: '' },
        },
      })
      renderWithProviders(<BodyEditor tabId={TAB_ID} method="POST" endpointId={ENDPOINT_ID} />)

      await screen.findByDisplayValue('email')
      await screen.findByDisplayValue('role')

      const rows = useUIStore.getState().formRows[TAB_ID]
      expect(rows).toHaveLength(2)
      expect(rows[0]).toMatchObject({ key: 'email' })
      expect(rows[1]).toMatchObject({ key: 'role', value: 'user' })
    })

    it('does not overwrite existing draft rows once the DTO loads', async () => {
      useUIStore.setState({
        requestDrafts: {
          [TAB_ID]: { method: 'POST', url: '/test', headers: [], body: '' },
        },
        formRows: {
          [TAB_ID]: [{ id: 'existing', key: 'email', value: 'keep-me', enabled: true }],
        },
      })
      renderWithProviders(<BodyEditor tabId={TAB_ID} method="POST" endpointId={ENDPOINT_ID} />)

      // Wait for the DTO to load (the type badge next to the `email` row only
      // renders once dtoFields resolves) before asserting rows were untouched.
      await screen.findByText('string')

      expect(useUIStore.getState().formRows[TAB_ID]).toEqual([
        { id: 'existing', key: 'email', value: 'keep-me', enabled: true },
      ])
    })

    it('seeds nothing when no DTO is linked', () => {
      useUIStore.setState({
        requestDrafts: {
          [TAB_ID]: { method: 'POST', url: '/test', headers: [], body: '' },
        },
      })
      renderEditor('POST')
      expect(useUIStore.getState().formRows[TAB_ID] ?? []).toHaveLength(0)
    })
  })

  // ── Missing required field warning (Raw mode) ──────────────────────────────
  //
  // The warning uses aria-label="Missing required fields" so it can be queried
  // independently from the "Invalid JSON" alert (which has no aria-label).

  describe('missing required field warning', () => {
    // mockDTO.endpoint_id = '01JRTEST000000ENDP0000002'
    // mockDTOFields: email (required: true), role (required: false)
    const ENDPOINT_ID = mockDTO.endpoint_id

    beforeEach(() => {
      resetUIStore()
      useAuthStore.setState({ token: 'valid-token', user: mockUser })
    })

    it('does not show warning when no DTO is linked (no endpointId)', () => {
      seedDraft('{}')
      renderEditor('POST') // no endpointId → dtoFields = [] → no required fields
      expect(screen.queryByRole('alert', { name: 'Missing required fields' })).not.toBeInTheDocument()
    })

    it('shows warning when a required field is absent from the body', async () => {
      seedDraftJson('{"role":"admin"}') // email is required but missing; CT header enables validation
      renderWithProviders(<BodyEditor tabId={TAB_ID} method="POST" endpointId={ENDPOINT_ID} />)
      await waitFor(() => {
        const alert = screen.getByRole('alert', { name: 'Missing required fields' })
        expect(alert).toHaveTextContent('`email`')
      })
    })

    it('lists all missing required fields when multiple are absent', async () => {
      server.use(
        http.get(`http://localhost:8000/api/dtos/${mockDTO.id}/fields`, () =>
          HttpResponse.json({
            data: [
              { ...mockDTOFields[0], name: 'email', required: true },
              { ...mockDTOFields[1], name: 'name', required: true },
            ],
          }),
        ),
      )
      seedDraftJson('{}') // both required fields absent; CT header enables validation
      renderWithProviders(<BodyEditor tabId={TAB_ID} method="POST" endpointId={ENDPOINT_ID} />)
      await waitFor(() => {
        const alert = screen.getByRole('alert', { name: 'Missing required fields' })
        expect(alert).toHaveTextContent('2 required fields missing')
        expect(alert).toHaveTextContent('`email`')
        expect(alert).toHaveTextContent('`name`')
      })
    })

    it('does not show missing-fields warning when body is malformed JSON', async () => {
      seedDraftJson('{not valid json}') // CT header enables validation
      renderWithProviders(<BodyEditor tabId={TAB_ID} method="POST" endpointId={ENDPOINT_ID} />)
      // The invalid-JSON alert fires, not the missing-fields one
      expect(screen.queryByRole('alert', { name: 'Missing required fields' })).not.toBeInTheDocument()
      expect(screen.getByRole('alert')).toHaveTextContent('Invalid JSON')
    })

    it('clears the warning once the missing required field is added to the body', async () => {
      seedDraftJson('{"role":"admin"}') // email absent → warning shown; CT header enables validation
      renderWithProviders(<BodyEditor tabId={TAB_ID} method="POST" endpointId={ENDPOINT_ID} />)
      await waitFor(() =>
        expect(screen.getByRole('alert', { name: 'Missing required fields' })).toBeInTheDocument(),
      )
      // Supply the missing field
      fireEvent.change(screen.getByRole('textbox', { name: 'Request body' }), {
        target: { value: '{"role":"admin","email":"x@example.com"}' },
      })
      expect(screen.queryByRole('alert', { name: 'Missing required fields' })).not.toBeInTheDocument()
    })
  })

  // ── Request→DTO symmetry ("Save this shape as the request schema") ────────

  describe('save shape as request schema', () => {
    const ENDPOINT_ID = mockDTO.endpoint_id

    it('shows the action when the raw body is a JSON object and an endpointId is present', () => {
      seedDraft('{"email":"a@b.com"}')
      renderWithProviders(<BodyEditor tabId={TAB_ID} method="POST" endpointId={ENDPOINT_ID} />)
      expect(
        screen.getByRole('button', { name: /save this shape as the request schema/i }),
      ).toBeInTheDocument()
    })

    it('hides the action when there is no endpointId', () => {
      seedDraft('{"email":"a@b.com"}')
      renderEditor('POST')
      expect(
        screen.queryByRole('button', { name: /save this shape as the request schema/i }),
      ).not.toBeInTheDocument()
    })

    it('hides the action when the body is not a JSON object', () => {
      seedDraft('[1,2,3]')
      renderWithProviders(<BodyEditor tabId={TAB_ID} method="POST" endpointId={ENDPOINT_ID} />)
      expect(
        screen.queryByRole('button', { name: /save this shape as the request schema/i }),
      ).not.toBeInTheDocument()
    })

    it('opens the GenerateDTODialog when clicked', async () => {
      const user = userEvent.setup()
      seedDraft('{"email":"a@b.com"}')
      renderWithProviders(<BodyEditor tabId={TAB_ID} method="POST" endpointId={ENDPOINT_ID} />)

      await user.click(screen.getByRole('button', { name: /save this shape as the request schema/i }))

      expect(screen.getByText('Generate Request Schema from Body')).toBeInTheDocument()
    })
  })

  // ── Raw body: the Changes switch ──────────────────────────────────────────

  const historyChanges = (lines: RequestChangeLine[]): HistoryChanges => ({
    lines,
    count: lines.length,
    descriptions: [],
    sections: { params: false, headers: false, body: false, auth: false },
    baselineName: 'the recording',
    loginHeldBack: false,
    authChanged: false,
    defaultHeadersSwapped: false,
    revert: vi.fn(),
  })

  const changedBodyLine = (overrides: Partial<RequestChangeLine> = {}): RequestChangeLine => ({
    kind: 'changed',
    label: 'Body',
    location: 'body',
    key: '',
    index: 0,
    from: '{"a":1}',
    to: '{"a":2}',
    hidden: null,
    ...overrides,
  })

  describe('Changes switch', () => {
    it('shows the switch in Raw mode for a visible body change, and toggles the diff and the editor back', () => {
      seedDraft('{"a": 1}')
      renderWithProviders(
        <HistoryChangesContext.Provider value={historyChanges([changedBodyLine()])}>
          <BodyEditor tabId={TAB_ID} method="POST" />
        </HistoryChangesContext.Provider>,
      )
      expect(screen.getByRole('button', { name: 'Changes' })).toHaveAttribute('aria-pressed', 'false')
      expect(screen.getByRole('textbox', { name: 'Request body' })).toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: 'Changes' }))
      const pre = screen.getByLabelText('Changes from the recording')
      const removed = pre.querySelector('del')
      expect(removed?.textContent).toBe('1')
      expect(removed).toHaveClass('line-through')
      expect(pre.querySelector('ins')?.textContent).toBe('2')
      expect(screen.queryByRole('textbox', { name: 'Request body' })).not.toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: 'Changes' }))
      expect(screen.getByRole('textbox', { name: 'Request body' })).toBeInTheDocument()
      expect(screen.queryByLabelText('Changes from the recording')).not.toBeInTheDocument()
    })

    it('resets the switch when the body stops being diffable and stays off when it returns', () => {
      seedDraft('{"a": 1}')
      const { rerender } = renderWithProviders(
        <HistoryChangesContext.Provider value={historyChanges([changedBodyLine()])}>
          <BodyEditor tabId={TAB_ID} method="POST" />
        </HistoryChangesContext.Provider>,
      )
      fireEvent.click(screen.getByRole('button', { name: 'Changes' }))
      expect(screen.queryByRole('textbox', { name: 'Request body' })).not.toBeInTheDocument()
      // With no body line the body is no longer diffable, so the switch state is dropped.
      rerender(
        <HistoryChangesContext.Provider value={historyChanges([])}>
          <BodyEditor tabId={TAB_ID} method="POST" />
        </HistoryChangesContext.Provider>,
      )
      expect(screen.queryByRole('button', { name: 'Changes' })).not.toBeInTheDocument()
      // Bringing the changed body back must not resurrect the open diff: the editor shows.
      rerender(
        <HistoryChangesContext.Provider value={historyChanges([changedBodyLine()])}>
          <BodyEditor tabId={TAB_ID} method="POST" />
        </HistoryChangesContext.Provider>,
      )
      expect(screen.getByRole('textbox', { name: 'Request body' })).toBeInTheDocument()
      expect(screen.queryByLabelText('Changes from the recording')).not.toBeInTheDocument()
    })

    it('shows the switch for a visible body change and hides it when the value is hidden', () => {
      seedDraft('{"a": 1}')
      const { rerender } = renderWithProviders(
        <HistoryChangesContext.Provider value={historyChanges([changedBodyLine()])}>
          <BodyEditor tabId={TAB_ID} method="POST" />
        </HistoryChangesContext.Provider>,
      )
      // A visible body change shows the switch — only the new code produces it (absent on 64d2ddbd9).
      expect(screen.getByRole('button', { name: 'Changes' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /revert body/i })).toBeInTheDocument()
      rerender(
        <HistoryChangesContext.Provider value={historyChanges([changedBodyLine({ hidden: 'secret', from: null, to: null })])}>
          <BodyEditor tabId={TAB_ID} method="POST" />
        </HistoryChangesContext.Provider>,
      )
      expect(screen.queryByRole('button', { name: 'Changes' })).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: /revert body/i })).toBeInTheDocument()
      expect(screen.getByRole('textbox', { name: 'Request body' })).toBeInTheDocument()
    })

    it('shows the switch with the HistoryChanges provider', () => {
      seedDraft('{"a": 1}')
      renderWithProviders(
        <HistoryChangesContext.Provider value={historyChanges([changedBodyLine()])}>
          <BodyEditor tabId={TAB_ID} method="POST" />
        </HistoryChangesContext.Provider>,
      )
      // The switch exists only where the change code added it — absent on 64d2ddbd9.
      expect(screen.getByRole('button', { name: 'Changes' })).toBeInTheDocument()
      expect(screen.getByRole('textbox', { name: 'Request body' })).toBeInTheDocument()
    })

    it('hides the switch without the HistoryChanges provider', () => {
      seedDraft('{"a": 1}')
      renderEditor('POST')
      expect(screen.queryByRole('button', { name: 'Changes' })).not.toBeInTheDocument()
    })

    it('hides the switch in Form mode and shows it in Raw mode', () => {
      seedDraft('{"a": 1}')
      useUIStore.setState({ bodyModes: { [TAB_ID]: 'form' } })
      renderWithProviders(
        <HistoryChangesContext.Provider value={historyChanges([changedBodyLine()])}>
          <BodyEditor tabId={TAB_ID} method="POST" />
        </HistoryChangesContext.Provider>,
      )
      expect(screen.queryByRole('button', { name: 'Changes' })).not.toBeInTheDocument()
      expect(screen.queryByRole('textbox', { name: 'Request body' })).not.toBeInTheDocument()
      // The same tab in Raw mode shows the switch — only the new code produces it (absent on 64d2ddbd9).
      const strip = within(screen.getByRole('tablist', { name: 'Body input mode' }))
      fireEvent.click(strip.getByRole('tab', { name: 'Raw' }))
      expect(screen.getByRole('button', { name: 'Changes' })).toBeInTheDocument()
      expect(screen.getByRole('textbox', { name: 'Request body' })).toBeInTheDocument()
    })
  })
})
