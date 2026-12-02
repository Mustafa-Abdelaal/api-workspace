import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { resetUIStore } from '@/lib/store'
import { resetScenarioRunStore } from '@/stores/scenarioRunStore'
import { mockProjects, mockUser } from '@/test/handlers'
import { playEffect } from '@/lib/sakuga'
import { ScenarioSuiteEditView } from './ScenarioSuiteEditView'

vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(() => Promise.resolve()) }))

const DRAG_KINDS = ['row-pickup', 'row-drop', 'step-reorder']
const dragCalls = () => vi.mocked(playEffect).mock.calls.filter(([, kind]) => DRAG_KINDS.includes(kind))
const valueOf = (element: unknown) => (element as Element).querySelector<HTMLInputElement>('input[placeholder="Label"]')?.value
const labels = () => screen.getAllByPlaceholderText('Label').map((input) => (input as HTMLInputElement).value)

/** The cards stacked 100px apart: jsdom lays nothing out, and dnd-kit needs rects to move over. */
function layOutCards() {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const index = Array.from(document.querySelectorAll('[data-step-key]')).indexOf(this)
    if (index === -1) return new DOMRect(0, 0, 0, 0)
    return new DOMRect(0, index * 108, 500, 100)
  })
}

function renderWithTwoSteps() {
  renderWithProviders(<ScenarioSuiteEditView tabId="sakuga-tab" projectId={mockProjects[0].id} onSaved={vi.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: /add step/i }))
  fireEvent.click(screen.getByRole('button', { name: /add step/i }))
  const [first, second] = screen.getAllByPlaceholderText('Label')
  fireEvent.change(first, { target: { value: 'Log in' } })
  fireEvent.change(second, { target: { value: 'Race' } })
  vi.mocked(playEffect).mockClear()
}

/** Picks up step 1 from the keyboard, presses `arrows`, and drops it. */
async function keyboardMove(...arrows: string[]) {
  const handle = screen.getByRole('button', { name: 'Reorder step 1' })
  handle.focus()
  fireEvent.keyDown(handle, { code: 'Space', key: ' ' })
  await waitFor(() => expect(dragCalls()).toHaveLength(1))
  // dnd-kit attaches its keyboard listener a tick after the pick-up.
  await new Promise((resolve) => setTimeout(resolve, 0))
  for (const arrow of arrows) {
    fireEvent.keyDown(document, { code: arrow, key: arrow })
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
  fireEvent.keyDown(document, { code: 'Space', key: ' ' })
}

describe('ScenarioSuiteEditView anime effects', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetUIStore()
    resetScenarioRunStore()
    layOutCards()
    vi.mocked(playEffect).mockClear()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.mocked(playEffect).mockClear()
  })

  it('a keyboard move asks for the pick-up, then the drop and the reorder at the new slot', async () => {
    renderWithTwoSteps()

    await keyboardMove('ArrowDown')

    await waitFor(() => expect(dragCalls().map(([, kind]) => kind)).toEqual(DRAG_KINDS))
    expect(labels()).toEqual(['Race', 'Log in'])
    const [pickup, drop, reorder] = dragCalls()
    expect((pickup[0] as Element).hasAttribute('data-step-key')).toBe(true)
    expect(valueOf(drop[0])).toBe('Log in')
    expect(valueOf(reorder[0])).toBe('Log in')
    // The old slot is where the other step now sits.
    expect(valueOf(reorder[2]?.from)).toBe('Race')
  })

  it('a pointer drag asks for the same three', async () => {
    renderWithTwoSteps()
    const handle = screen.getByRole('button', { name: 'Reorder step 1' })
    const at = (clientY: number) => ({ button: 0, isPrimary: true, clientX: 10, clientY })
    const pointer = (target: Element | Document, type: string, clientY: number) => {
      const event = new MouseEvent(type, { bubbles: true, cancelable: true, ...at(clientY) })
      Object.defineProperty(event, 'isPrimary', { value: true })
      fireEvent(target, event)
    }

    pointer(handle, 'pointerdown', 10)
    pointer(document, 'pointermove', 40)
    await waitFor(() => expect(dragCalls()).toHaveLength(1))
    pointer(document, 'pointermove', 120)
    await new Promise((resolve) => setTimeout(resolve, 0))
    pointer(document, 'pointerup', 120)

    await waitFor(() => expect(dragCalls().map(([, kind]) => kind)).toEqual(DRAG_KINDS))
    expect(labels()).toEqual(['Race', 'Log in'])
    // dnd-kit swallows clicks for 50ms after a pointer drag, and test files share one document.
    await new Promise((resolve) => setTimeout(resolve, 60))
  })

  it('a step dropped back in its own place asks only for the pick-up', async () => {
    renderWithTwoSteps()

    await keyboardMove()
    await new Promise((resolve) => setTimeout(resolve, 20))

    expect(dragCalls().map(([, kind]) => kind)).toEqual(['row-pickup'])
    expect(labels()).toEqual(['Log in', 'Race'])
  })
})
