import { beforeEach, beforeAll, afterAll, describe, it, expect, vi } from 'vitest'
import { playUndo } from '@/lib/sakuga/playUndo'

vi.mock('@/lib/sakuga/playUndo', () => ({ playUndo: vi.fn() }))
import { screen, waitFor, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast, Toaster } from 'sonner'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { resetUIStore } from '@/lib/store'
import { mockUser, mockProjects } from '@/test/handlers'
import { ScenarioSuiteEditView } from './ScenarioSuiteEditView'

const projectId = mockProjects[0].id
// Fixed tab id is safe to reuse — `resetUIStore()` in every `beforeEach` wipes the drafts.
const TAB_ID = 'test-scenario-tab'

// JSDOM does not implement Element#setPointerCapture, which Sonner's toast calls on pointerdown;
// a real userEvent click on the toast throws it as an unhandled error. Stub it for this file and
// put the originals back after, so nothing leaks to other files sharing the worker.
const realSetPointerCapture = Element.prototype.setPointerCapture
const realReleasePointerCapture = Element.prototype.releasePointerCapture
beforeAll(() => {
  Element.prototype.setPointerCapture = () => {}
  Element.prototype.releasePointerCapture = () => {}
})
afterAll(() => {
  Element.prototype.setPointerCapture = realSetPointerCapture
  Element.prototype.releasePointerCapture = realReleasePointerCapture
})

describe('ScenarioSuiteEditView — remove step undo', () => {
  let toastSuccessSpy: ReturnType<typeof vi.spyOn>
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetUIStore()
  })
  afterEach(() => toastSuccessSpy.mockRestore())

  it('Undo puts a removed step back at its position with its label', async () => {
    toastSuccessSpy = vi.spyOn(toast, 'success')
    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />,
    )

    fireEvent.click(screen.getByRole('button', { name: /add step/i }))
    fireEvent.click(screen.getByRole('button', { name: /add step/i }))

    const user = userEvent.setup()
    const labels = screen.getAllByPlaceholderText('Label')
    expect(labels).toHaveLength(2)
    await user.type(labels[0], 'First')
    await user.type(labels[1], 'Second')

    fireEvent.click(screen.getByRole('button', { name: /remove step 1/i }))

    await waitFor(() =>
      expect(toastSuccessSpy).toHaveBeenCalledWith(
        'Removed step 1',
        expect.objectContaining({ action: expect.objectContaining({ label: 'Undo' }) }),
      ),
    )

    const remaining = screen.getAllByPlaceholderText('Label')
    expect(remaining).toHaveLength(1)
    expect(remaining[0]).toHaveValue('Second')

    const call = toastSuccessSpy.mock.calls.find((call: unknown[]) => call[0] === 'Removed step 1')
    expect(call).toBeDefined()
    const [, options] = call as Parameters<typeof toast.success>
    const action = options?.action as unknown as { onClick: (e: unknown) => void }
    expect(action).toBeDefined()
    const pressed = { currentTarget: document.createElement('button') }
    action.onClick(pressed)
    expect(playUndo).toHaveBeenCalledWith(pressed)

    await waitFor(() => {
      const labelsAgain = screen.getAllByPlaceholderText('Label')
      expect(labelsAgain).toHaveLength(2)
    })
    const labelsAgain = screen.getAllByPlaceholderText('Label')
    expect(labelsAgain[0]).toHaveValue('First')
    expect(labelsAgain[1]).toHaveValue('Second')
  })

  it('Undo moves focus to the restored step', async () => {
    toastSuccessSpy = vi.spyOn(toast, 'success')
    renderWithProviders(
      <>
        <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />
        <Toaster />
      </>,
    )

    fireEvent.click(screen.getByRole('button', { name: /add step/i }))
    fireEvent.click(screen.getByRole('button', { name: /add step/i }))

    const user = userEvent.setup()
    const labels = screen.getAllByPlaceholderText('Label')
    expect(labels).toHaveLength(2)
    await user.type(labels[0], 'First')
    await user.type(labels[1], 'Second')

    fireEvent.click(screen.getByRole('button', { name: /remove step 1/i }))

    // Wait for the real toast to render, then reach it the way a keyboard user does: the
    // surviving step's toggle is focused, then the toast's Undo button. Sonner records the
    // toggle (relatedTarget) as the element to restore focus to when focus leaves the toast list.
    await screen.findByText('Removed step 1')
    const surviving = document.querySelector<HTMLElement>('[data-step-toggle]')
    expect(surviving).not.toBeNull()
    surviving?.focus()
    const undoButton = screen.getByRole('button', { name: /undo/i })
    // The fix blurs the toast button before it restores the step, so Sonner's focus restore runs
    // first and the effect then wins. Record whether that blur happens while the button is still
    // mounted: without it the button is gone before any blur, and a keyboard user lands on the
    // step that was focused before, not the one that came back.
    const blurWhileConnected: boolean[] = []
    const realBlur = undoButton.blur.bind(undoButton)
    vi.spyOn(undoButton, 'blur').mockImplementation(function (this: HTMLElement) {
      blurWhileConnected.push(this.isConnected)
      realBlur()
    })
    undoButton.focus()

    await user.click(undoButton)

    await waitFor(() => {
      expect(screen.getAllByPlaceholderText('Label')).toHaveLength(2)
    })

    const toggles = Array.from(document.querySelectorAll<HTMLElement>('[data-step-toggle]'))
    expect(toggles).toHaveLength(2)
    // The restored step (step 1) is back at the front and holds focus.
    expect(document.activeElement).toBe(toggles[0])
    expect((document.activeElement as HTMLElement).dataset.stepToggle).not.toBe(toggles[1].dataset.stepToggle)
    // Undo blurred the still-mounted toast button; that is what makes the restored step win
    // against Sonner's focus restore.
    expect(blurWhileConnected).toContain(true)
    // Sonner removes a used toast on a 200ms timer it never clears. Wait for it, or it fires after
    // this file's jsdom is gone and fails the whole run with "window is not defined".
    await waitFor(() => expect(document.querySelector('[data-sonner-toast]')).toBeNull())
  })
})
