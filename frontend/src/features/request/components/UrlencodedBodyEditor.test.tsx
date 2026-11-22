import { beforeEach, describe, expect, it } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useUIStore, resetUIStore } from '@/lib/store'
import { UrlencodedBodyEditor } from './UrlencodedBodyEditor'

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
