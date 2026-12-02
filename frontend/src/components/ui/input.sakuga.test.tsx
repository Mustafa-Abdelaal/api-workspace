import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { resetUIStore, useUIStore } from '@/lib/store'
import { playEffect } from '@/lib/sakuga'
import { Input } from './input'

vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(() => Promise.resolve()), stopEffects: vi.fn() }))

function calls(kind: string) {
  return vi.mocked(playEffect).mock.calls.filter((call) => call[1] === kind)
}

describe('Input anime effects', () => {
  beforeEach(() => {
    resetUIStore()
    useUIStore.setState({
      animeLevel: 'bold',
      animeTune: { effects: { 'type-key': { on: true } }, sounds: {}, stepCombo: true, greenStreak: true },
    })
    vi.mocked(playEffect).mockClear()
  })

  it('type-key plays on every key typed, at the caret point, and the caller still hears onInput', async () => {
    const user = userEvent.setup()
    const onInput = vi.fn()
    render(<Input aria-label="Name" onInput={onInput} />)
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'ab')
    expect(calls('type-key')).toHaveLength(2)
    expect(calls('type-key')[0][0]).toMatchObject({ x: expect.any(Number), y: expect.any(Number) })
    expect(calls('type-key')[0][2]).toEqual({ char: 'a' })
    expect(onInput).toHaveBeenCalledTimes(2)
  })

  it('floats no character out of a password', async () => {
    const user = userEvent.setup()
    render(<Input aria-label="Secret" type="password" />)
    await user.type(screen.getByLabelText('Secret'), 'p')
    expect(calls('type-key')).toHaveLength(1)
    expect(calls('type-key')[0][2]).toBeUndefined()
  })

  it('focus-ignite plays on the field, and the caller still hears onFocus', async () => {
    const user = userEvent.setup()
    const onFocus = vi.fn()
    render(<Input aria-label="Name" onFocus={onFocus} />)
    await user.click(screen.getByRole('textbox', { name: 'Name' }))
    expect(calls('focus-ignite')).toHaveLength(1)
    expect(calls('focus-ignite')[0][0]).toBe(screen.getByRole('textbox', { name: 'Name' }))
    expect(onFocus).toHaveBeenCalledTimes(1)
  })

  it('plays nothing for a checkbox, which has no caret', async () => {
    const user = userEvent.setup()
    render(<Input aria-label="Agree" type="checkbox" />)
    await user.click(screen.getByRole('checkbox', { name: 'Agree' }))
    expect(playEffect).not.toHaveBeenCalled()
  })

  it('plays nothing at all while the effects are off', async () => {
    useUIStore.setState({ animeLevel: 'off' })
    const user = userEvent.setup()
    render(<Input aria-label="Name" />)
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'ab')
    expect(playEffect).not.toHaveBeenCalled()
  })
})
