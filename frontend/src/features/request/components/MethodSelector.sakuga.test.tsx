import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useUIStore, resetUIStore } from '@/lib/store'
import { playEffect } from '@/lib/sakuga'
import { MethodSelector } from './MethodSelector'

vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(() => Promise.resolve()), stopEffects: vi.fn() }))

const TAB_ID = 'method-selector-sakuga-tab'

async function choose(user: ReturnType<typeof userEvent.setup>, method: string) {
  await user.click(screen.getByRole('combobox', { name: 'HTTP method' }))
  await user.click(await screen.findByRole('option', { name: method }))
}

describe('MethodSelector anime effects', () => {
  beforeEach(() => {
    resetUIStore()
    useUIStore.setState({ requestDrafts: { [TAB_ID]: { method: 'GET', url: '/test', headers: [], body: '' } } })
    vi.mocked(playEffect).mockClear()
  })

  it.each([
    ['POST', '#22c55e'],
    ['DELETE', '#ef4444'],
    ['PUT', '#eab308'],
    ['PATCH', '#f97316'],
  ])('method-change for %s carries the method colour %s and its name', async (method, colour) => {
    const user = userEvent.setup()
    renderWithProviders(<MethodSelector tabId={TAB_ID} />)
    await choose(user, method)
    expect(playEffect).toHaveBeenCalledTimes(1)
    expect(playEffect).toHaveBeenCalledWith(expect.any(HTMLElement), 'method-change', { colour, name: method })
  })

  it('plays nothing when the open list closes without a new method', async () => {
    const user = userEvent.setup()
    renderWithProviders(<MethodSelector tabId={TAB_ID} />)
    await user.click(screen.getByRole('combobox', { name: 'HTTP method' }))
    await user.keyboard('{Escape}')
    expect(playEffect).not.toHaveBeenCalled()
  })
})
