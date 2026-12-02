import { beforeEach, describe, it, expect, vi } from 'vitest'
import { playUndo } from '@/lib/sakuga/playUndo'

vi.mock('@/lib/sakuga/playUndo', () => ({ playUndo: vi.fn() }))
import { screen, waitFor, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { resetUIStore } from '@/lib/store'
import { mockUser, mockProjects } from '@/test/handlers'
import { ScenarioSuiteEditView } from './ScenarioSuiteEditView'

const projectId = mockProjects[0].id
// Fixed tab id is safe to reuse — `resetUIStore()` in every `beforeEach` wipes the drafts.
const TAB_ID = 'test-scenario-tab'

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
})
