import { beforeEach, describe, expect, it } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useUIStore, resetUIStore } from '@/lib/store'
import { UseAsVariableButton } from './UseAsVariableButton'

describe('UseAsVariableButton', () => {
  beforeEach(() => {
    resetUIStore()
  })

  it('defaults to Global scope and saves a value to the global variable store', async () => {
    const user = userEvent.setup()
    renderWithProviders(<UseAsVariableButton value="abc123" suggestedKey="token" />)

    await user.click(screen.getByRole('button', { name: 'Use as variable' }))
    expect(screen.getByLabelText('Variable scope')).toHaveTextContent('Global')

    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(useUIStore.getState().globalVariables).toEqual([
      expect.objectContaining({ key: 'token', value: 'abc123' }),
    ])
  })

  it('sanitizes a non-identifier suggested key into a valid variable name', async () => {
    const user = userEvent.setup()
    renderWithProviders(<UseAsVariableButton value="1699999999" suggestedKey="created-at" />)

    await user.click(screen.getByRole('button', { name: 'Use as variable' }))
    expect(screen.getByLabelText('Variable key')).toHaveValue('created_at')
  })

  it('prefers Environment scope over Project/Global when both are available', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <UseAsVariableButton value="v" suggestedKey="k" projectId="proj-1" environmentId="env-1" />,
    )

    await user.click(screen.getByRole('button', { name: 'Use as variable' }))
    expect(screen.getByLabelText('Variable scope')).toHaveTextContent('Environment')
  })

  it('prefers Project scope over Global when no environment is active', async () => {
    const user = userEvent.setup()
    renderWithProviders(<UseAsVariableButton value="v" suggestedKey="k" projectId="proj-1" />)

    await user.click(screen.getByRole('button', { name: 'Use as variable' }))
    expect(screen.getByLabelText('Variable scope')).toHaveTextContent('Project')
  })

  it('lets the key be edited before saving', async () => {
    const user = userEvent.setup()
    renderWithProviders(<UseAsVariableButton value="abc123" suggestedKey="token" />)

    await user.click(screen.getByRole('button', { name: 'Use as variable' }))
    const keyInput = screen.getByLabelText('Variable key')
    await user.clear(keyInput)
    await user.type(keyInput, 'authToken')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(useUIStore.getState().globalVariables).toEqual([
      expect.objectContaining({ key: 'authToken', value: 'abc123' }),
    ])
  })
})
