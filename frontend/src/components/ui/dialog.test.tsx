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
    expect(popup.className).not.toMatch(/\btop-4\b/)

    fireEvent.click(screen.getByRole('button', { name: /^maximize$/i }))
    // Explicit top/right/bottom/left utilities, not the `inset-4` shorthand — `inset-*`
    // and `top-*`/`left-*` are different tailwind-merge groups, so `inset-4` doesn't
    // override the base `top-1/2 left-1/2` classes and the dialog only fills half the
    // viewport (found live: maximize made the dialog take the left half of the screen).
    expect(popup.className).toMatch(/\btop-4\b/)
    expect(popup.className).toMatch(/\bright-4\b/)
    expect(popup.className).toMatch(/\bbottom-4\b/)
    expect(popup.className).toMatch(/\bleft-4\b/)
    expect(popup.className).not.toMatch(/top-1\/2/)
    expect(popup.className).not.toMatch(/left-1\/2/)
    expect(screen.getByRole('button', { name: /^restore$/i })).toBeInTheDocument()
  })

  it('restores original size when clicked again', () => {
    renderDialog(true)
    const toggle = () => screen.getByRole('button', { name: /maximize|restore/i })

    fireEvent.click(toggle())
    expect(screen.getByRole('dialog').className).toMatch(/\btop-4\b/)

    fireEvent.click(toggle())
    expect(screen.getByRole('dialog').className).not.toMatch(/\btop-4\b/)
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

describe('DialogContent defaultMaximized', () => {
  it('opens already maximized when maximizable and defaultMaximized are both set', () => {
    renderWithProviders(
      <Dialog open onOpenChange={vi.fn()}>
        <DialogContent maximizable defaultMaximized>
          <DialogHeader>
            <DialogTitle>Test Dialog</DialogTitle>
          </DialogHeader>
          <div>Body content</div>
        </DialogContent>
      </Dialog>,
    )
    const popup = screen.getByRole('dialog')
    expect(popup.className).toMatch(/\btop-4\b/)
    expect(screen.getByRole('button', { name: /^restore$/i })).toBeInTheDocument()
  })

  it('ignores defaultMaximized when maximizable is not set', () => {
    renderWithProviders(
      <Dialog open onOpenChange={vi.fn()}>
        <DialogContent defaultMaximized>
          <DialogHeader>
            <DialogTitle>Test Dialog</DialogTitle>
          </DialogHeader>
          <div>Body content</div>
        </DialogContent>
      </Dialog>,
    )
    expect(screen.getByRole('dialog').className).not.toMatch(/\btop-4\b/)
  })
})

describe('DialogContent resizable', () => {
  function renderResizableDialog(extraProps: { maximizable?: boolean } = {}) {
    return renderWithProviders(
      <Dialog open onOpenChange={vi.fn()}>
        <DialogContent resizable {...extraProps}>
          <DialogHeader>
            <DialogTitle>Test Dialog</DialogTitle>
          </DialogHeader>
          <div>Body content</div>
        </DialogContent>
      </Dialog>,
    )
  }

  it('does not render resize handles by default', () => {
    renderDialog()
    expect(screen.getByRole('dialog').querySelectorAll('[data-slot="dialog-resize-handle"]')).toHaveLength(0)
  })

  it('renders all 8 edge/corner resize handles when resizable', () => {
    renderResizableDialog()
    expect(screen.getByRole('dialog').querySelectorAll('[data-slot="dialog-resize-handle"]')).toHaveLength(8)
  })

  it('dragging the bottom-right handle grows the dialog from that corner', () => {
    renderResizableDialog()
    const popup = screen.getByRole('dialog')
    vi.spyOn(popup, 'getBoundingClientRect').mockReturnValue({
      top: 100, left: 100, width: 400, height: 300, right: 500, bottom: 400, x: 100, y: 100, toJSON() {},
    } as DOMRect)

    const seHandle = popup.querySelector('[data-slot="dialog-resize-handle"][data-direction="se"]') as HTMLElement
    fireEvent.mouseDown(seHandle, { clientX: 500, clientY: 400 })
    fireEvent.mouseMove(document.body, { clientX: 600, clientY: 450 })
    fireEvent.mouseUp(document.body)

    // Top-left corner stays put; only width/height grow with the mouse delta.
    expect(popup.style.top).toBe('100px')
    expect(popup.style.left).toBe('100px')
    expect(popup.style.width).toBe('500px')
    expect(popup.style.height).toBe('350px')
  })

  it('dragging the top-left handle grows the dialog while keeping its bottom-right corner fixed', () => {
    renderResizableDialog()
    const popup = screen.getByRole('dialog')
    vi.spyOn(popup, 'getBoundingClientRect').mockReturnValue({
      top: 100, left: 100, width: 400, height: 300, right: 500, bottom: 400, x: 100, y: 100, toJSON() {},
    } as DOMRect)

    const nwHandle = popup.querySelector('[data-slot="dialog-resize-handle"][data-direction="nw"]') as HTMLElement
    fireEvent.mouseDown(nwHandle, { clientX: 100, clientY: 100 })
    fireEvent.mouseMove(document.body, { clientX: 50, clientY: 60 })
    fireEvent.mouseUp(document.body)

    expect(popup.style.top).toBe('60px')
    expect(popup.style.left).toBe('50px')
    expect(popup.style.width).toBe('450px')
    expect(popup.style.height).toBe('340px')
  })

  it('does not shrink the dialog below the minimum size', () => {
    renderResizableDialog()
    const popup = screen.getByRole('dialog')
    vi.spyOn(popup, 'getBoundingClientRect').mockReturnValue({
      top: 100, left: 100, width: 400, height: 300, right: 500, bottom: 400, x: 100, y: 100, toJSON() {},
    } as DOMRect)

    const seHandle = popup.querySelector('[data-slot="dialog-resize-handle"][data-direction="se"]') as HTMLElement
    fireEvent.mouseDown(seHandle, { clientX: 500, clientY: 400 })
    fireEvent.mouseMove(document.body, { clientX: -1000, clientY: -1000 })
    fireEvent.mouseUp(document.body)

    expect(popup.style.width).toBe('320px')
    expect(popup.style.height).toBe('240px')
  })

  it('hides resize handles while maximized', () => {
    renderResizableDialog({ maximizable: true })
    fireEvent.click(screen.getByRole('button', { name: /^maximize$/i }))
    expect(screen.getByRole('dialog').querySelectorAll('[data-slot="dialog-resize-handle"]')).toHaveLength(0)
  })
})
