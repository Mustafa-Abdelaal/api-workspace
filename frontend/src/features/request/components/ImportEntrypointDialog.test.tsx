import { describe, expect, it, vi } from 'vitest'
import { screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { ImportEntrypointDialog } from './ImportEntrypointDialog'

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
})
