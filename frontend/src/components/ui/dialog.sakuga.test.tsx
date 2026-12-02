import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StrictMode, useState } from 'react'
import { playEffect } from '@/lib/sakuga'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './dialog'
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogTitle } from './alert-dialog'

vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(() => Promise.resolve()), stopEffects: vi.fn() }))

function callsFor(kind: string) {
  return vi.mocked(playEffect).mock.calls.filter((call) => call[1] === kind)
}

function Harness({ initiallyOpen = false, effects }: { initiallyOpen?: boolean; effects?: boolean }) {
  const [open, setOpen] = useState(initiallyOpen)
  const [clicks, setClicks] = useState(0)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Open it</button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent effects={effects}>
          <DialogTitle>Sakuga dialog</DialogTitle>
          <DialogDescription>Body</DialogDescription>
          <button type="button" onClick={() => setClicks((n) => n + 1)}>Count {clicks}</button>
        </DialogContent>
      </Dialog>
    </>
  )
}

describe('DialogContent anime effects', () => {
  beforeEach(() => {
    vi.mocked(playEffect).mockClear()
  })

  it('plays nothing while the dialog stays closed, even though its content is mounted by the page', () => {
    render(<Harness />)
    expect(playEffect).not.toHaveBeenCalled()
  })

  it('plays dialog-open once on the popup when the dialog opens', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Open it' }))
    const dialog = await screen.findByRole('dialog')
    await waitFor(() => expect(callsFor('dialog-open')).toHaveLength(1))
    expect(callsFor('dialog-open')[0][0]).toBe(dialog)
    expect(callsFor('dialog-close')).toHaveLength(0)
  })

  it('does not replay when the content re-renders', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Open it' }))
    await screen.findByRole('dialog')
    await user.click(screen.getByRole('button', { name: 'Count 0' }))
    await user.click(screen.getByRole('button', { name: 'Count 1' }))
    expect(screen.getByRole('button', { name: 'Count 2' })).toBeInTheDocument()
    expect(callsFor('dialog-open')).toHaveLength(1)
  })

  it('plays once under StrictMode, which mounts effects twice in development', async () => {
    render(
      <StrictMode>
        <Harness initiallyOpen />
      </StrictMode>,
    )
    await screen.findByRole('dialog')
    await waitFor(() => expect(callsFor('dialog-open')).toHaveLength(1))
  })

  it('plays nothing, open or close, for a dialog that opts out with effects={false}', async () => {
    const user = userEvent.setup()
    render(<Harness effects={false} />)
    await user.click(screen.getByRole('button', { name: 'Open it' }))
    await screen.findByRole('dialog')
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(playEffect).not.toHaveBeenCalled()
  })

  it('plays nothing for an alert dialog: confirmations stay plain', async () => {
    const user = userEvent.setup()
    function Confirm() {
      const [open, setOpen] = useState(false)
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>Ask</button>
          <AlertDialog open={open} onOpenChange={setOpen}>
            <AlertDialogContent>
              <AlertDialogTitle>Sure?</AlertDialogTitle>
              <AlertDialogDescription>Really.</AlertDialogDescription>
            </AlertDialogContent>
          </AlertDialog>
        </>
      )
    }
    render(<Confirm />)
    await user.click(screen.getByRole('button', { name: 'Ask' }))
    await screen.findByRole('dialog')
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(playEffect).not.toHaveBeenCalled()
  })

  describe('with an exit animation (the popup stays mounted, marked data-closed, until it ends)', () => {
    let endAnimation: () => void = () => undefined

    beforeEach(() => {
      // jsdom has no animations; give Base UI one it has to wait for, like a browser's fade-out.
      const finished = new Promise<void>((resolve) => { endAnimation = resolve })
      Object.defineProperty(Element.prototype, 'getAnimations', {
        configurable: true,
        value: () => [{ finished }],
      })
    })

    afterEach(() => {
      Reflect.deleteProperty(Element.prototype, 'getAnimations')
    })

    it('plays dialog-close once on the popup when the dialog closes, and the next open plays dialog-open again', async () => {
      const user = userEvent.setup()
      render(<Harness />)
      await user.click(screen.getByRole('button', { name: 'Open it' }))
      const dialog = await screen.findByRole('dialog')
      await user.keyboard('{Escape}')
      await waitFor(() => expect(callsFor('dialog-close')).toHaveLength(1))
      expect(callsFor('dialog-close')[0][0]).toBe(dialog)
      expect(screen.getByRole('dialog')).toBe(dialog)

      endAnimation()
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      expect(callsFor('dialog-close')).toHaveLength(1)
      expect(callsFor('dialog-open')).toHaveLength(1)

      await user.click(screen.getByRole('button', { name: 'Open it' }))
      await screen.findByRole('dialog')
      await waitFor(() => expect(callsFor('dialog-open')).toHaveLength(2))
    })
  })
})
