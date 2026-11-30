import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useUIStore, resetUIStore } from '@/lib/store'
import { clearPickedFiles, getPickedFile } from '@/lib/multipartFiles'
import { MultipartBodyEditor } from './MultipartBodyEditor'

const TAB_ID = 'multipart-body-editor-tab'

describe('MultipartBodyEditor', () => {
  beforeEach(() => {
    resetUIStore()
    clearPickedFiles()
  })
  afterEach(() => clearPickedFiles())

  it('shows the column headers and both add buttons when there are no rows', () => {
    renderWithProviders(<MultipartBodyEditor tabId={TAB_ID} />)

    expect(screen.getByText('Key')).toBeInTheDocument()
    expect(screen.getByText('Type')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add text' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add file' })).toBeInTheDocument()
    expect(screen.queryAllByLabelText('Row key')).toHaveLength(0)
  })

  it('adds a Text row and a File row', async () => {
    const user = userEvent.setup()
    renderWithProviders(<MultipartBodyEditor tabId={TAB_ID} />)

    await user.click(screen.getByRole('button', { name: 'Add text' }))
    await user.click(screen.getByRole('button', { name: 'Add file' }))

    expect(useUIStore.getState().multipartRows[TAB_ID].map((r) => r.kind)).toEqual(['text', 'file'])
    expect(screen.getByRole('button', { name: 'Choose file' })).toBeInTheDocument()
  })

  it('asks to choose the file again for a File row that only has the saved file name', () => {
    useUIStore.setState({
      multipartRows: { [TAB_ID]: [{ id: 'f1', key: 'avatar', value: '', enabled: true, kind: 'file', fileName: 'face.png' }] },
    })
    renderWithProviders(<MultipartBodyEditor tabId={TAB_ID} />)

    expect(screen.getByRole('button', { name: 'Choose the file again' })).toBeInTheDocument()
    expect(screen.getByText('face.png')).toBeInTheDocument()
  })

  it('keeps a picked file in memory and the row with its name, and shows its size', async () => {
    useUIStore.setState({
      multipartRows: { [TAB_ID]: [{ id: 'f1', key: 'avatar', value: '', enabled: true, kind: 'file' }] },
    })
    const user = userEvent.setup()
    renderWithProviders(<MultipartBodyEditor tabId={TAB_ID} />)

    await user.upload(screen.getByLabelText('File for avatar'), new File(['12345'], 'face.png', { type: 'image/png' }))

    expect(getPickedFile('f1')?.name).toBe('face.png')
    expect(useUIStore.getState().multipartRows[TAB_ID][0].fileName).toBe('face.png')
    expect(screen.getByText('face.png · 5 B')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Change file' })).toBeInTheDocument()
  })

  it('switching a row to Text forgets its file; removing a row forgets it too', async () => {
    useUIStore.setState({
      multipartRows: { [TAB_ID]: [{ id: 'f1', key: 'avatar', value: '', enabled: true, kind: 'file', fileName: 'face.png' }] },
    })
    const user = userEvent.setup()
    renderWithProviders(<MultipartBodyEditor tabId={TAB_ID} />)
    await user.upload(screen.getByLabelText('File for avatar'), new File(['1'], 'face.png'))
    expect(getPickedFile('f1')).toBeDefined()

    await user.click(screen.getByRole('button', { name: 'Text' }))
    expect(getPickedFile('f1')).toBeUndefined()
    expect(useUIStore.getState().multipartRows[TAB_ID][0]).toMatchObject({ kind: 'text', fileName: undefined })

    act(() => useUIStore.getState().updateMultipartRow(TAB_ID, 'f1', { kind: 'file' }))
    await user.click(screen.getByRole('button', { name: 'Remove row avatar' }))
    expect(useUIStore.getState().multipartRows[TAB_ID]).toEqual([])
  })
})
