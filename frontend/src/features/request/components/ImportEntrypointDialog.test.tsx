import { describe, expect, it, vi } from 'vitest'
import { screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { toast } from 'sonner'
import { ImportEntrypointDialog } from './ImportEntrypointDialog'

vi.mock('sonner', () => ({ toast: { warning: vi.fn(), success: vi.fn(), error: vi.fn() } }))

function renderDialog(props?: Partial<React.ComponentProps<typeof ImportEntrypointDialog>>) {
  const onOpenChange = vi.fn()
  const onFileSelected = vi.fn()
  renderWithProviders(
    <ImportEntrypointDialog
      open={true}
      onOpenChange={onOpenChange}
      onFileSelected={onFileSelected}
      {...props}
    />
  )
  return { onOpenChange, onFileSelected }
}

describe('ImportEntrypointDialog', () => {
  it('renders title and format note', () => {
    renderDialog()
    expect(screen.getByText('Import a Collection or OpenAPI File')).toBeInTheDocument()
    expect(screen.getByText(/Supports Postman Collection v2\.0 and v2\.1/)).toBeInTheDocument()
  })

  it('renders a drop zone and Browse files button', () => {
    renderDialog()
    expect(screen.getByRole('region', { name: 'Drop zone' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Browse files' })).toBeInTheDocument()
  })

  it('renders a Cancel button that closes the dialog', async () => {
    const user = userEvent.setup()
    const { onOpenChange } = renderDialog()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('does not render when open is false', () => {
    renderDialog({ open: false })
    expect(screen.queryByText('Import a Collection or OpenAPI File')).not.toBeInTheDocument()
  })

  it('calls onFileSelected and closes dialog when a .json file is dropped', () => {
    const { onOpenChange, onFileSelected } = renderDialog()
    const dropZone = screen.getByRole('region', { name: 'Drop zone' })
    const file = new File(['{}'], 'collection.json', { type: 'application/json' })

    fireEvent.dragOver(dropZone, { dataTransfer: { files: [file] } })
    fireEvent.drop(dropZone, {
      dataTransfer: { files: [file], items: [], types: ['Files'] },
    })

    expect(onFileSelected).toHaveBeenCalledWith([file])
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('does not call onFileSelected when a non-.json file is dropped', () => {
    const { onFileSelected } = renderDialog()
    const dropZone = screen.getByRole('region', { name: 'Drop zone' })
    const file = new File([''], 'collection.csv', { type: 'text/csv' })

    fireEvent.drop(dropZone, {
      dataTransfer: { files: [file], items: [], types: ['Files'] },
    })

    expect(onFileSelected).not.toHaveBeenCalled()
  })

  it('names a skipped non-.json file in an alert and stays open', () => {
    const { onFileSelected, onOpenChange } = renderDialog()
    const dropZone = screen.getByRole('region', { name: 'Drop zone' })
    const file = new File(['a: 1'], 'api.yaml', { type: 'text/yaml' })

    fireEvent.drop(dropZone, { dataTransfer: { files: [file], items: [], types: ['Files'] } })

    expect(screen.getByRole('alert')).toHaveTextContent('api.yaml was skipped: only .json files can be imported.')
    expect(onFileSelected).not.toHaveBeenCalled()
    expect(onOpenChange).not.toHaveBeenCalled()
  })

  it('accepts an upper-case .JSON file name', () => {
    const { onFileSelected, onOpenChange } = renderDialog()
    const dropZone = screen.getByRole('region', { name: 'Drop zone' })
    const file = new File(['{}'], 'Collection.JSON', { type: 'application/json' })

    fireEvent.drop(dropZone, { dataTransfer: { files: [file], items: [], types: ['Files'] } })

    expect(onFileSelected).toHaveBeenCalledWith([file])
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('imports the .json files of a mixed drop and leaves the others out', () => {
    const { onFileSelected, onOpenChange } = renderDialog()
    const dropZone = screen.getByRole('region', { name: 'Drop zone' })
    const good = new File(['{}'], 'collection.json', { type: 'application/json' })
    const bad = new File([''], 'notes.txt', { type: 'text/plain' })

    fireEvent.drop(dropZone, { dataTransfer: { files: [good, bad], items: [], types: ['Files'] } })

    expect(onFileSelected).toHaveBeenCalledWith([good])
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(toast.warning).toHaveBeenCalledWith('notes.txt was skipped: only .json files can be imported.')
  })
})
