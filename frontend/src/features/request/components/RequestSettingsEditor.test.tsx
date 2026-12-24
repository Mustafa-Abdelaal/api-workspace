import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useUIStore } from '@/lib/store'
import { RequestSettingsEditor } from './RequestSettingsEditor'

const draftWait = () => useUIStore.getState().requestDrafts.t1.waitSeconds

describe('RequestSettingsEditor', () => {
  beforeEach(() => {
    useUIStore.setState({ requestDrafts: { t1: { method: 'GET', url: '/report', headers: [], body: '' } } })
  })

  it('opens empty without a saved wait and keeps what is typed in the tab', async () => {
    render(<RequestSettingsEditor tabId="t1" />)
    const input = screen.getByRole('textbox', { name: 'Wait up to' })
    expect(input).toHaveValue('')

    await userEvent.type(input, '45')

    expect(input).toHaveValue('45')
    expect(draftWait()).toBe(45)
  })

  it('shows the saved wait, and clearing it goes back to the default', async () => {
    render(<RequestSettingsEditor tabId="t1" savedWaitSeconds={60} />)
    const input = screen.getByRole('textbox', { name: 'Wait up to' })
    expect(input).toHaveValue('60')

    await userEvent.clear(input)

    expect(input).toHaveValue('')
    expect(draftWait()).toBeNull()
  })

  it('takes whole numbers only and stops at 300', async () => {
    render(<RequestSettingsEditor tabId="t1" />)
    const input = screen.getByRole('textbox', { name: 'Wait up to' })

    await userEvent.type(input, 'a9-99')

    expect(input).toHaveValue('300')
    expect(draftWait()).toBe(300)
  })

  it('drops a decimal part instead of joining it to the seconds', async () => {
    render(<RequestSettingsEditor tabId="t1" />)
    const input = screen.getByRole('textbox', { name: 'Wait up to' })

    await userEvent.type(input, '1.5')
    expect(draftWait()).toBe(1)

    await userEvent.tab()
    expect(input).toHaveValue('1')
  })

  it('explains the limits in a tip, not in text on screen', () => {
    render(<RequestSettingsEditor tabId="t1" />)

    expect(screen.getByRole('textbox', { name: 'Wait up to' })).toHaveAccessibleDescription(
      '1–300 s. Empty: 120 s direct, 30 s via the Postboy server',
    )
    expect(screen.getByRole('button', { name: 'About Wait up to' })).toBeInTheDocument()
  })
})
