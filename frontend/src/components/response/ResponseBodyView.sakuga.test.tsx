import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
import { renderWithProviders } from '@/test/renderWithProviders'
import { playEffect } from '@/lib/sakuga'
import { ResponseBodyView } from './ResponseBodyView'

vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(() => Promise.resolve()), stopEffects: vi.fn() }))

/** jsdom has no layout: give the scrolling box a height, a visible height and a scroll position. */
function sizeBox(el: HTMLElement, scrollTop: number) {
  Object.defineProperty(el, 'scrollHeight', { configurable: true, value: 500 })
  Object.defineProperty(el, 'clientHeight', { configurable: true, value: 200 })
  el.scrollTop = scrollTop
}

describe('ResponseBodyView anime effects', () => {
  beforeEach(() => {
    vi.mocked(playEffect).mockClear()
  })

  it('asks for scroll-bump at the top edge when the wheel pushes up there', () => {
    renderWithProviders(<ResponseBodyView body='{"a":1}' bodyMode="pretty" />)
    const box = screen.getByLabelText('Response tree')
    sizeBox(box, 0)
    fireEvent.wheel(box, { deltaY: -40 })
    expect(playEffect).toHaveBeenCalledWith(box, 'scroll-bump', { edge: 'top' })
  })

  it('asks for scroll-bump at the bottom edge when the wheel pushes down there', () => {
    renderWithProviders(<ResponseBodyView body='{"a":1}' bodyMode="pretty" />)
    const box = screen.getByLabelText('Response tree')
    sizeBox(box, 300)
    fireEvent.wheel(box, { deltaY: 40 })
    expect(playEffect).toHaveBeenCalledWith(box, 'scroll-bump', { edge: 'bottom' })
  })

  it('plays nothing in the middle, or when everything fits without scrolling', () => {
    renderWithProviders(<ResponseBodyView body='{"a":1}' bodyMode="pretty" />)
    const box = screen.getByLabelText('Response tree')
    sizeBox(box, 100)
    fireEvent.wheel(box, { deltaY: 40 })
    fireEvent.wheel(box, { deltaY: -40 })
    Object.defineProperty(box, 'scrollHeight', { configurable: true, value: 200 })
    box.scrollTop = 0
    fireEvent.wheel(box, { deltaY: -40 })
    expect(playEffect).not.toHaveBeenCalled()
  })

  it('marks the body as an area the effects must not cover', () => {
    renderWithProviders(<ResponseBodyView body='{"a":1}' bodyMode="pretty" />)
    expect(screen.getByLabelText('Response tree')).toHaveAttribute('data-sakuga-protected')
  })
})
