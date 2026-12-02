import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { resetUIStore, useUIStore } from '@/lib/store'
import { playEffect } from '@/lib/sakuga'
import { VariableInput } from './VariableInput'
import type { VariableSuggestion } from '@/hooks/useAllVariableSuggestions'

vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(() => Promise.resolve()), stopEffects: vi.fn() }))

const SUGGESTIONS: VariableSuggestion[] = [{ key: 'baseUrl', value: 'https://api.example.com', scope: 'env' }]

function calls(kind: string) {
  return vi.mocked(playEffect).mock.calls.filter((call) => call[1] === kind)
}

function Field({ chips = false, concealed = false, onKeyDown }: { chips?: boolean; concealed?: boolean; onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void }) {
  const [value, setValue] = useState('')
  return (
    <VariableInput
      value={value}
      onChange={setValue}
      suggestions={SUGGESTIONS}
      aria-label="Value"
      chips={chips}
      concealed={concealed}
      onKeyDown={onKeyDown}
    />
  )
}

const field = () => screen.getByRole('combobox', { name: 'Value' })

function tuneOn(...kinds: string[]) {
  useUIStore.setState({
    animeTune: {
      effects: Object.fromEntries(kinds.map((kind) => [kind, { on: true }])),
      sounds: {},
      stepCombo: true,
      greenStreak: true,
    },
  })
}

describe('VariableInput anime effects', () => {
  beforeEach(() => {
    resetUIStore()
    useUIStore.setState({ animeLevel: 'bold' })
    vi.mocked(playEffect).mockClear()
  })

  it('type-key plays on every key typed, at the caret point, with the typed character', async () => {
    tuneOn('type-key')
    const user = userEvent.setup()
    renderWithProviders(<Field />)
    await user.type(field(), 'ab')
    expect(calls('type-key')).toHaveLength(2)
    const [target, , options] = calls('type-key')[0]
    expect(target).toMatchObject({ x: expect.any(Number), y: expect.any(Number) })
    expect(target).not.toBeInstanceOf(Element)
    expect(options).toEqual({ char: 'a' })
    expect(calls('type-key')[1][2]).toEqual({ char: 'b' })
  })

  it('still asks for the typing sound when the type-key visual is off, without a point', async () => {
    const user = userEvent.setup()
    renderWithProviders(<Field />)
    await user.type(field(), 'a')
    expect(calls('type-key')).toHaveLength(1)
    expect(calls('type-key')[0][0]).toBe(field())
  })

  it('floats no character out of a field that shows dots', async () => {
    tuneOn('type-key')
    const user = userEvent.setup()
    renderWithProviders(<Field concealed />)
    await user.type(field(), 'p')
    expect(calls('type-key')).toHaveLength(1)
    expect(calls('type-key')[0][2]).toBeUndefined()
  })

  it('works in chips mode, where the field is the combobox under the chip overlay', async () => {
    tuneOn('type-key')
    const user = userEvent.setup()
    renderWithProviders(<Field chips />)
    await user.type(field(), 'x')
    expect(calls('type-key')).toHaveLength(1)
  })

  it('plays nothing, and measures nothing, below Bold', async () => {
    useUIStore.setState({ animeLevel: 'subtle', animeSound: true })
    const user = userEvent.setup()
    renderWithProviders(<Field />)
    const measure = vi.spyOn(field(), 'getBoundingClientRect')
    await user.type(field(), 'ab{Enter}')
    expect(playEffect).not.toHaveBeenCalled()
    expect(measure).not.toHaveBeenCalled()
  })

  it('type-enter plays on the field for a plain Enter the autocomplete did not take, with the caret', async () => {
    const user = userEvent.setup()
    const onKeyDown = vi.fn()
    renderWithProviders(<Field onKeyDown={onKeyDown} />)
    await user.type(field(), 'ab{Enter}')
    expect(calls('type-enter')).toHaveLength(1)
    expect(calls('type-enter')[0][0]).toBe(field())
    // The caller still gets the Enter, and nothing was prevented.
    const enter = onKeyDown.mock.calls.map(([event]) => event).filter((event) => event.key === 'Enter')
    expect(enter).toHaveLength(1)
    expect(enter[0].defaultPrevented).toBe(false)
  })

  it('type-enter is silent for a shortcut Enter and for the Enter that picks a suggestion', async () => {
    const user = userEvent.setup()
    renderWithProviders(<Field />)
    await user.type(field(), '{Control>}{Enter}{/Control}')
    expect(calls('type-enter')).toHaveLength(0)
    await user.type(field(), '{{{{ba')
    await user.keyboard('{Enter}')
    expect(calls('type-enter')).toHaveLength(0)
    expect(field()).toHaveValue('{{baseUrl}}')
  })

  it('focus-ignite plays on the field when it takes focus, and the caller still hears onFocus', async () => {
    const user = userEvent.setup()
    const onFocus = vi.fn()
    renderWithProviders(<VariableInput value="" onChange={vi.fn()} suggestions={SUGGESTIONS} aria-label="Value" onFocus={onFocus} />)
    await user.click(field())
    expect(calls('focus-ignite')).toHaveLength(1)
    expect(calls('focus-ignite')[0][0]).toBe(field())
    expect(onFocus).toHaveBeenCalledTimes(1)
  })
})
