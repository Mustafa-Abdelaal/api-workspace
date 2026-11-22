import { beforeEach, describe, it, expect, vi } from 'vitest'
import { screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { resetUIStore } from '@/lib/store'
import { mockUser, mockProjects } from '@/test/handlers'
import { ScenarioSuiteEditView } from './ScenarioSuiteEditView'

// A memo'd stand-in for the step card that counts its renders per step: it re-renders exactly
// when the view hands it a prop that changed, which is what this test is about.
const cardRenders = vi.hoisted(() => ({}) as Record<string, number>)
vi.mock('@/features/scenarios/components/ScenarioStepCard', async () => {
  const { memo, createElement } = await import('react')
  return {
    ScenarioStepCard: memo(function CountingCard(props: {
      step: { key: string; label: string }
      onUpdate: (key: string, patch: { label: string }) => void
    }) {
      cardRenders[props.step.key] = (cardRenders[props.step.key] ?? 0) + 1
      return createElement('input', {
        placeholder: 'Label',
        value: props.step.label,
        onChange: (e: { target: { value: string } }) => props.onUpdate(props.step.key, { label: e.target.value }),
      })
    }),
  }
})

const projectId = mockProjects[0].id
const TAB_ID = 'render-count-tab'

describe('ScenarioSuiteEditView render cost', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetUIStore()
    for (const key of Object.keys(cardRenders)) delete cardRenders[key]
  })

  it('typing in one step does not re-render the other step cards', async () => {
    renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /add step/i }))
    fireEvent.click(screen.getByRole('button', { name: /add step/i }))

    const inputs = screen.getAllByPlaceholderText('Label')
    expect(inputs).toHaveLength(2)
    const [firstKey, secondKey] = Object.keys(cardRenders)
    const secondBefore = cardRenders[secondKey]
    const firstBefore = cardRenders[firstKey]

    // Type into the second card; steps are listed in the order they were added.
    await userEvent.setup().type(inputs[1], 'abc')

    expect(cardRenders[secondKey]).toBeGreaterThan(secondBefore)
    expect(cardRenders[firstKey]).toBe(firstBefore)
  })
})
