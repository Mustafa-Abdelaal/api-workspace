import { describe, it, expect, vi } from 'vitest'
import { screen, fireEvent } from '@testing-library/react'
import { renderWithProviders } from '@/test/renderWithProviders'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './dialog'

function renderDialog(maximizable?: boolean) {
  return renderWithProviders(
    <Dialog open onOpenChange={vi.fn()}>
      <DialogContent maximizable={maximizable}>
        <DialogHeader>
          <DialogTitle>Test Dialog</DialogTitle>
        </DialogHeader>
        <div>Body content</div>
      </DialogContent>
    </Dialog>,
  )
}

describe('DialogContent maximize toggle', () => {
  it('does not render a maximize toggle by default', () => {
    renderDialog()
    expect(screen.queryByRole('button', { name: /maximize/i })).not.toBeInTheDocument()
  })

  it('renders a maximize toggle when maximizable', () => {
    renderDialog(true)
    expect(screen.getByRole('button', { name: /maximize/i })).toBeInTheDocument()
  })

  it('expands to fill the viewport when the maximize toggle is clicked', () => {
    renderDialog(true)
    const popup = screen.getByRole('dialog')
    expect(popup.className).not.toMatch(/inset-4/)

    fireEvent.click(screen.getByRole('button', { name: /^maximize$/i }))
    expect(popup.className).toMatch(/inset-4/)
    expect(screen.getByRole('button', { name: /^restore$/i })).toBeInTheDocument()
  })

  it('restores original size when clicked again', () => {
    renderDialog(true)
    const toggle = () => screen.getByRole('button', { name: /maximize|restore/i })

    fireEvent.click(toggle())
    expect(screen.getByRole('dialog').className).toMatch(/inset-4/)

    fireEvent.click(toggle())
    expect(screen.getByRole('dialog').className).not.toMatch(/inset-4/)
    expect(screen.getByRole('button', { name: /^maximize$/i })).toBeInTheDocument()
  })

  it('close button still renders and works alongside the maximize toggle', () => {
    const onOpenChange = vi.fn()
    renderWithProviders(
      <Dialog open onOpenChange={onOpenChange}>
        <DialogContent maximizable>
          <DialogHeader>
            <DialogTitle>Test Dialog</DialogTitle>
          </DialogHeader>
        </DialogContent>
      </Dialog>,
    )
    fireEvent.click(screen.getByRole('button', { name: /^close$/i }))
    expect(onOpenChange).toHaveBeenCalled()
    expect(onOpenChange.mock.calls[0][0]).toBe(false)
  })
})
