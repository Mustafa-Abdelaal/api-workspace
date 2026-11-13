import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, fireEvent } from '@testing-library/react'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { resetUIStore } from '@/lib/store'
import { mockUser, mockProjects } from '@/test/handlers'
import { ScenarioSuiteEditView } from './ScenarioSuiteEditView'

const TAB_ID = 'test-scenario-tab'
const projectId = mockProjects[0].id

describe('ScenarioStepDuplicate', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetUIStore()
  })

  it('Duplicate step inserts a copy right after the original', () => {
    renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /add step/i }))
    fireEvent.click(screen.getByRole('button', { name: /add step/i }))
    const labels = screen.getAllByPlaceholderText('Label')
    fireEvent.change(labels[0], { target: { value: 'A' } })
    fireEvent.change(labels[1], { target: { value: 'B' } })

    fireEvent.click(screen.getByRole('button', { name: 'Duplicate step 1' }))

    const after = screen.getAllByPlaceholderText('Label')
    expect(after).toHaveLength(3)
    expect((after[0] as HTMLInputElement).value).toBe('A')
    expect((after[1] as HTMLInputElement).value).toBe('A')
    expect((after[2] as HTMLInputElement).value).toBe('B')
  })

  it('the copy can be edited without changing the original', () => {
    renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /add step/i }))
    const labels = screen.getAllByPlaceholderText('Label')
    fireEvent.change(labels[0], { target: { value: 'A' } })

    fireEvent.click(screen.getByRole('button', { name: 'Duplicate step 1' }))

    const after = screen.getAllByPlaceholderText('Label')
    fireEvent.change(after[1], { target: { value: 'A2' } })

    const finalLabels = screen.getAllByPlaceholderText('Label')
    expect((finalLabels[0] as HTMLInputElement).value).toBe('A')
    expect((finalLabels[1] as HTMLInputElement).value).toBe('A2')
  })

  it('Duplicate step is offered for every step', () => {
    renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /add step/i }))
    fireEvent.click(screen.getByRole('button', { name: /add step/i }))

    expect(screen.getByRole('button', { name: 'Duplicate step 1' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Duplicate step 2' })).toBeInTheDocument()
  })
})
