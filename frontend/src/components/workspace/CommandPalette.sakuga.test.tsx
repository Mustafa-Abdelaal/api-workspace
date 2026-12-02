import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { mockUser } from '@/test/handlers'
import { playEffect } from '@/lib/sakuga'
import { CommandPalette } from './CommandPalette'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }))
vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(() => Promise.resolve()), stopEffects: vi.fn() }))

function calls(kind: string) {
  return vi.mocked(playEffect).mock.calls.filter((call) => call[1] === kind)
}

function renderPalette(open = true) {
  const onOpenChange = vi.fn()
  const rendered = renderWithProviders(<CommandPalette open={open} onOpenChange={onOpenChange} />)
  return { onOpenChange, ...rendered }
}

const input = () => screen.getByRole('textbox', { name: /search everywhere/i })

describe('CommandPalette anime effects', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    useUIStore.setState({ animeLevel: 'bold' })
    vi.mocked(playEffect).mockClear()
  })

  it('search-open plays on the panel and search-results once, with the rows, when it opens', async () => {
    renderPalette()
    await waitFor(() => expect(calls('search-open')).toHaveLength(1))
    expect(calls('search-open')[0][0]).toBe(screen.getByRole('dialog', { name: 'Search everywhere' }))
    expect(calls('search-results')).toHaveLength(1)
    const rows = calls('search-results')[0][2]?.rows ?? []
    expect(rows.length).toBeGreaterThan(0)
    expect(rows.every((row) => row.tagName === 'BUTTON')).toBe(true)
  })

  it('plays none of the dialog open and close effects: Search everywhere has its own', async () => {
    const { rerender, onOpenChange } = renderPalette()
    await waitFor(() => expect(calls('search-open')).toHaveLength(1))
    rerender(<CommandPalette open={false} onOpenChange={onOpenChange} />)
    expect(calls('dialog-open')).toHaveLength(0)
    expect(calls('dialog-close')).toHaveLength(0)
  })

  it('search-results does not play again for keystrokes', async () => {
    const user = userEvent.setup()
    renderPalette()
    await waitFor(() => expect(calls('search-results')).toHaveLength(1))
    await user.type(input(), 'users')
    expect(calls('search-results')).toHaveLength(1)
    expect(calls('search-open')).toHaveLength(1)
  })

  it('plays again for a second open, not for a re-render of an open palette', async () => {
    const { rerender, onOpenChange } = renderPalette(false)
    expect(calls('search-open')).toHaveLength(0)
    rerender(<CommandPalette open onOpenChange={onOpenChange} />)
    await waitFor(() => expect(calls('search-open')).toHaveLength(1))
    rerender(<CommandPalette open onOpenChange={onOpenChange} />)
    rerender(<CommandPalette open={false} onOpenChange={onOpenChange} />)
    rerender(<CommandPalette open onOpenChange={onOpenChange} />)
    await waitFor(() => expect(calls('search-open')).toHaveLength(2))
    expect(calls('search-results')).toHaveLength(2)
  })

  it('search-key plays on every key typed, at the caret', async () => {
    const user = userEvent.setup()
    renderPalette()
    await user.type(input(), 'ab')
    expect(calls('search-key')).toHaveLength(2)
    expect(calls('search-key')[0][0]).toMatchObject({ x: expect.any(Number), y: expect.any(Number) })
  })

  it('plays no key effect, and measures nothing, while effects and sound are off', async () => {
    useUIStore.setState({ animeLevel: 'off', animeSound: false })
    const user = userEvent.setup()
    renderPalette()
    await user.type(input(), 'ab')
    expect(calls('search-key')).toHaveLength(0)
  })

  it('does not measure the caret below Bold even with Sound on', async () => {
    useUIStore.setState({ animeLevel: 'subtle', animeSound: true })
    const user = userEvent.setup()
    renderPalette()
    await user.type(input(), 'ab')
    expect(calls('search-key')).toHaveLength(0)
  })

  it('arrow keys play search-move on the new row with the old one as from', async () => {
    const user = userEvent.setup()
    renderPalette()
    await user.click(input())
    await user.keyboard('{ArrowDown}')
    // From the input to the first row.
    expect(calls('search-move')).toHaveLength(1)
    const first = screen.getAllByRole('button').find((b) => b === document.activeElement)
    expect(first).toBeDefined()
    expect(calls('search-move')[0][0]).toBe(first)
    expect(calls('search-move')[0][2]?.from).toBe(input())
    await user.keyboard('{ArrowDown}')
    expect(calls('search-move')).toHaveLength(2)
    expect(calls('search-move')[1][2]?.from).toBe(first)
    expect(calls('search-move')[1][0]).toBe(document.activeElement)
    await user.keyboard('{ArrowUp}')
    expect(calls('search-move')).toHaveLength(3)
    expect(calls('search-move')[2][2]?.from).toBe(calls('search-move')[1][0])
  })

  it('arrow keys in a list of search results play search-move too', async () => {
    const user = userEvent.setup()
    renderPalette()
    await user.type(input(), 'new')
    await user.keyboard('{ArrowDown}')
    const before = calls('search-move').length
    await user.keyboard('{ArrowDown}')
    expect(calls('search-move').length).toBe(before + 1)
  })

  it('search-choose plays on the picked row before the palette closes', async () => {
    const user = userEvent.setup()
    const { onOpenChange } = renderPalette()
    const order: string[] = []
    vi.mocked(playEffect).mockImplementation((_target, kind) => {
      order.push(kind)
      return Promise.resolve()
    })
    onOpenChange.mockImplementation(() => order.push('close'))
    const row = await screen.findByRole('button', { name: /toggle theme/i })
    await user.click(row)
    expect(calls('search-choose')).toHaveLength(1)
    expect(calls('search-choose')[0][0]).toBe(row)
    expect(order.indexOf('search-choose')).toBeLessThan(order.indexOf('close'))
  })

  it('Enter on the typed query picks the first row and plays search-choose on it', async () => {
    const user = userEvent.setup()
    renderPalette()
    await user.type(input(), 'toggle theme')
    await user.keyboard('{Enter}')
    expect(calls('search-choose')).toHaveLength(1)
    expect((calls('search-choose')[0][0] as Element).tagName).toBe('BUTTON')
  })

  it('Escape closes without search-choose', async () => {
    const user = userEvent.setup()
    const { onOpenChange } = renderPalette()
    await user.keyboard('{Escape}')
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(calls('search-choose')).toHaveLength(0)
  })
})
