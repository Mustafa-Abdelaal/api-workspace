import { beforeEach, describe, expect, it } from 'vitest'
import { act, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useUIStore, resetUIStore } from '@/lib/store'
import { useExecutionStore, resetExecutionStore } from '@/stores/executionStore'
import { UrlencodedBodyEditor } from './UrlencodedBodyEditor'
import type { ExecutionResponse } from '@/types/execution'

const TAB_ID = 'urlencoded-body-editor-tab'

function seedRows() {
  useUIStore.setState({
    urlencodedRows: {
      [TAB_ID]: [
        { id: 'row-1', key: 'grant_type', value: 'client_credentials', enabled: true },
        { id: 'row-2', key: 'client_id', value: 'abc-123', enabled: true },
      ],
    },
  })
}

describe('UrlencodedBodyEditor', () => {
  beforeEach(() => resetUIStore())

  // ── Empty state ────────────────────────────────────────────────────────────

  it('shows column headers and Add Row button when there are no rows', () => {
    renderWithProviders(<UrlencodedBodyEditor tabId={TAB_ID} />)
    expect(screen.getByText('Key')).toBeInTheDocument()
    expect(screen.getByText('Value')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add Row' })).toBeInTheDocument()
    expect(screen.queryAllByLabelText('Row key')).toHaveLength(0)
  })

  it('hides the Load from Fields button when the Form tab has no rows', () => {
    renderWithProviders(<UrlencodedBodyEditor tabId={TAB_ID} />)
    expect(screen.queryByRole('button', { name: 'Load from Fields' })).not.toBeInTheDocument()
  })

  // ── Happy path — row rendering ─────────────────────────────────────────────

  it('renders all rows from the store', () => {
    seedRows()
    renderWithProviders(<UrlencodedBodyEditor tabId={TAB_ID} />)
    expect(screen.getAllByLabelText('Row key')).toHaveLength(2)
    expect(screen.getAllByLabelText('Row value')).toHaveLength(2)
  })

  it('prefills key and value inputs from stored row data', () => {
    seedRows()
    renderWithProviders(<UrlencodedBodyEditor tabId={TAB_ID} />)
    const keyInputs = screen.getAllByLabelText<HTMLInputElement>('Row key')
    const valInputs = screen.getAllByLabelText<HTMLInputElement>('Row value')
    expect(keyInputs[0]).toHaveValue('grant_type')
    expect(valInputs[0]).toHaveValue('client_credentials')
    expect(keyInputs[1]).toHaveValue('client_id')
    expect(valInputs[1]).toHaveValue('abc-123')
  })

  it('adds a new blank enabled row when Add Row is clicked', async () => {
    const user = userEvent.setup()
    renderWithProviders(<UrlencodedBodyEditor tabId={TAB_ID} />)
    await user.click(screen.getByRole('button', { name: 'Add Row' }))
    const rows = useUIStore.getState().urlencodedRows[TAB_ID]
    expect(rows).toHaveLength(1)
    expect(rows[0].key).toBe('')
    expect(rows[0].value).toBe('')
    expect(rows[0].enabled).toBe(true)
  })

  // ── Interactions ──────────────────────────────────────────────────────────

  it('updates the key in the store when a key input changes', async () => {
    const user = userEvent.setup()
    seedRows()
    renderWithProviders(<UrlencodedBodyEditor tabId={TAB_ID} />)
    const keyInput = screen.getAllByLabelText('Row key')[0]
    await user.clear(keyInput)
    await user.type(keyInput, 'client_secret')
    expect(useUIStore.getState().urlencodedRows[TAB_ID][0].key).toBe('client_secret')
  })

  it('updates the value in the store when a value input changes', async () => {
    const user = userEvent.setup()
    seedRows()
    renderWithProviders(<UrlencodedBodyEditor tabId={TAB_ID} />)
    const valInput = screen.getAllByLabelText('Row value')[0]
    await user.clear(valInput)
    await user.type(valInput, 'password')
    expect(useUIStore.getState().urlencodedRows[TAB_ID][0].value).toBe('password')
  })

  it('editing the second row key does not affect the first row', async () => {
    const user = userEvent.setup()
    seedRows()
    renderWithProviders(<UrlencodedBodyEditor tabId={TAB_ID} />)
    const keyInputs = screen.getAllByLabelText('Row key')
    await user.clear(keyInputs[1])
    await user.type(keyInputs[1], 'other')
    const rows = useUIStore.getState().urlencodedRows[TAB_ID]
    expect(rows[0].key).toBe('grant_type')
    expect(rows[1].key).toBe('other')
  })

  // ── Disabled/loading state — checkbox ──────────────────────────────────────

  it('toggles a row to disabled when its checkbox is unchecked', async () => {
    const user = userEvent.setup()
    seedRows()
    renderWithProviders(<UrlencodedBodyEditor tabId={TAB_ID} />)
    const checkboxes = screen.getAllByRole('checkbox')
    await user.click(checkboxes[0])
    expect(useUIStore.getState().urlencodedRows[TAB_ID][0].enabled).toBe(false)
  })

  it('toggles a row back to enabled when its checkbox is clicked twice', async () => {
    const user = userEvent.setup()
    seedRows()
    renderWithProviders(<UrlencodedBodyEditor tabId={TAB_ID} />)
    const checkboxes = screen.getAllByRole('checkbox')
    await user.click(checkboxes[0])
    await user.click(checkboxes[0])
    expect(useUIStore.getState().urlencodedRows[TAB_ID][0].enabled).toBe(true)
  })

  // ── Error handling — remove ───────────────────────────────────────────────

  it('removes the correct row when its Remove button is clicked', async () => {
    const user = userEvent.setup()
    seedRows()
    renderWithProviders(<UrlencodedBodyEditor tabId={TAB_ID} />)
    const removeButtons = screen.getAllByRole('button', { name: /Remove row/i })
    await user.click(removeButtons[0])
    const rows = useUIStore.getState().urlencodedRows[TAB_ID]
    expect(rows).toHaveLength(1)
    expect(rows[0].id).toBe('row-2')
  })

  // ── Load from Fields (quick-load) ────────────────────────────────────────────

  it('shows the Load from Fields button when the Form tab has rows', () => {
    useUIStore.setState({
      formRows: { [TAB_ID]: [{ id: 'f1', key: 'client_id', value: 'abc', enabled: true }] },
    })
    renderWithProviders(<UrlencodedBodyEditor tabId={TAB_ID} />)
    expect(screen.getByRole('button', { name: 'Load from Fields' })).toBeInTheDocument()
  })

  it('hides the Load from Fields button when Form rows only have blank keys', () => {
    useUIStore.setState({
      formRows: { [TAB_ID]: [{ id: 'f1', key: '', value: 'abc', enabled: true }] },
    })
    renderWithProviders(<UrlencodedBodyEditor tabId={TAB_ID} />)
    expect(screen.queryByRole('button', { name: 'Load from Fields' })).not.toBeInTheDocument()
  })

  it('replaces urlencoded rows with a copy of the Form tab\'s rows when clicked', async () => {
    const user = userEvent.setup()
    seedRows()
    useUIStore.setState({
      formRows: {
        [TAB_ID]: [{ id: 'f1', key: 'username', value: 'alice', enabled: true }],
      },
    })
    renderWithProviders(<UrlencodedBodyEditor tabId={TAB_ID} />)

    await user.click(screen.getByRole('button', { name: 'Load from Fields' }))

    const rows = useUIStore.getState().urlencodedRows[TAB_ID]
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ key: 'username', value: 'alice', enabled: true })
    // The loaded row is an independent copy, not the same row object as the Form tab's.
    expect(rows[0].id).not.toBe('f1')
  })
})

const TAB_ID_422 = 'urlencoded-body-editor-422-tab'

describe('UrlencodedBodyEditor — 422 marks', () => {
  beforeEach(() => {
    resetUIStore()
    resetExecutionStore()
  })

  function seedResponse(response: ExecutionResponse | null) {
    useExecutionStore.setState({
      tabs: { [TAB_ID_422]: { status: 'success', response, error: null, lastExecutedRequest: null } },
    })
  }

  function rowByKey(key: string) {
    return (
      screen
        .getAllByLabelText('Row key')
        .find((input) => (input as HTMLInputElement).value === key)
        ?.closest('div.group\\/mark') ?? null
    )
  }

  function valueInputOf(row: Element | null) {
    return row
      ? screen.getAllByLabelText('Row value').find((input) => input.closest('div.group\\/mark') === row) ?? null
      : null
  }

  it('marks the row a 422 names', () => {
    useUIStore.setState({
      urlencodedRows: {
        [TAB_ID_422]: [
          { id: 'row-email', key: 'email', value: '', enabled: true },
          { id: 'row-name', key: 'name', value: 'Alice', enabled: true },
        ],
      },
    })
    seedResponse({
      status: 422,
      statusText: 'Unprocessable',
      headers: {},
      body: JSON.stringify({ errors: { email: ['The email field is required.'] } }),
      durationMs: 10,
    })
    renderWithProviders(<UrlencodedBodyEditor tabId={TAB_ID_422} />)

    const emailRow = rowByKey('email')
    const nameRow = rowByKey('name')
    expect(emailRow).toHaveAttribute('title', 'The email field is required.')
    expect(nameRow).not.toHaveAttribute('title')
    const emailVal = valueInputOf(emailRow)
    expect(emailVal).toHaveAccessibleDescription('The email field is required.')
    expect(valueInputOf(nameRow)).not.toHaveAccessibleDescription()
  })

  it('marks a bracket key by its dotted path', () => {
    useUIStore.setState({
      urlencodedRows: {
        [TAB_ID_422]: [{ id: 'row-address', key: 'address[city]', value: '', enabled: true }],
      },
    })
    seedResponse({
      status: 422,
      statusText: 'Unprocessable',
      headers: {},
      body: JSON.stringify({ errors: { 'address.city': ['The address.city field is required.'] } }),
      durationMs: 10,
    })
    renderWithProviders(<UrlencodedBodyEditor tabId={TAB_ID_422} />)

    expect(rowByKey('address[city]')).toHaveAttribute('title', 'The address.city field is required.')
  })

  it('editing the row clears its mark', async () => {
    const user = userEvent.setup()
    useUIStore.setState({
      urlencodedRows: {
        [TAB_ID_422]: [{ id: 'row-email', key: 'email', value: '', enabled: true }],
      },
    })
    seedResponse({
      status: 422,
      statusText: 'Unprocessable',
      headers: {},
      body: JSON.stringify({ errors: { email: ['The email field is required.'] } }),
      durationMs: 10,
    })
    renderWithProviders(<UrlencodedBodyEditor tabId={TAB_ID_422} />)

    expect(rowByKey('email')).toHaveAttribute('title', 'The email field is required.')
    const emailVal = valueInputOf(rowByKey('email'))
    await user.type(emailVal!, 'a@b.com')

    expect(rowByKey('email')).not.toHaveAttribute('title')
    expect(valueInputOf(rowByKey('email'))).not.toHaveAccessibleDescription()
  })

  it('a 200 marks nothing', () => {
    useUIStore.setState({
      urlencodedRows: {
        [TAB_ID_422]: [{ id: 'row-email', key: 'email', value: '', enabled: true }],
      },
    })
    // A 422 marks the row first — this assertion is what fails without the change.
    seedResponse({
      status: 422,
      statusText: 'Unprocessable',
      headers: {},
      body: JSON.stringify({ errors: { email: ['The email field is required.'] } }),
      durationMs: 10,
    })
    renderWithProviders(<UrlencodedBodyEditor tabId={TAB_ID_422} />)
    expect(rowByKey('email')).toHaveAttribute('title', 'The email field is required.')

    // Switching to a 200 clears the mark.
    act(() => {
      seedResponse({
        status: 200,
        statusText: 'OK',
        headers: {},
        body: JSON.stringify({ errors: { email: ['x'] } }),
        durationMs: 11,
      })
    })
    expect(rowByKey('email')).not.toHaveAttribute('title')
    expect(valueInputOf(rowByKey('email'))).not.toHaveAccessibleDescription()
  })

  it('a recorded (History) view of the 422 marks nothing', () => {
    useUIStore.setState({
      urlencodedRows: {
        [TAB_ID_422]: [{ id: 'row-email', key: 'email', value: '', enabled: true }],
      },
    })
    const recorded422: ExecutionResponse = {
      status: 422,
      statusText: 'Unprocessable',
      headers: {},
      body: JSON.stringify({ errors: { email: ['The email field is required.'] } }),
      durationMs: 10,
    }
    // The tab holds the 422 response but is showing its recorded view: the guard must suppress marks.
    act(() => {
      useExecutionStore.setState({
        tabs: { [TAB_ID_422]: { status: 'success', response: recorded422, error: null, lastExecutedRequest: null, showsRecorded: true } },
      })
    })
    renderWithProviders(<UrlencodedBodyEditor tabId={TAB_ID_422} />)

    expect(rowByKey('email')).not.toHaveAttribute('title')
    expect(valueInputOf(rowByKey('email'))).not.toHaveAccessibleDescription()
  })
})
