import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { playEffect } from '@/lib/sakuga'
import { ACCOUNT_MENU_POPUP, isFirstSignInOfSession, isFirstVisitOfBrowser, playMenuToggle } from './playChrome'

vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(() => Promise.resolve()), stopEffects: vi.fn() }))

describe('isFirstSignInOfSession', () => {
  it('is true once, then false for every later sign-in of the session', () => {
    expect(isFirstSignInOfSession()).toBe(true)
    expect(isFirstSignInOfSession()).toBe(false)
    expect(isFirstSignInOfSession()).toBe(false)
  })

  it('is false when storage is unavailable, so the title card never repeats', () => {
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied')
    })
    expect(isFirstSignInOfSession()).toBe(false)
    spy.mockRestore()
  })
})

describe('isFirstVisitOfBrowser', () => {
  beforeEach(() => window.localStorage.removeItem('postboy.welcomed'))
  afterEach(() => window.localStorage.removeItem('postboy.welcomed'))

  it('is true once per browser, then false', () => {
    expect(isFirstVisitOfBrowser()).toBe(true)
    expect(isFirstVisitOfBrowser()).toBe(false)
    expect(isFirstVisitOfBrowser()).toBe(false)
  })

  it('is false when storage throws, so the welcome never repeats', () => {
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied')
    })
    expect(isFirstVisitOfBrowser()).toBe(false)
    spy.mockRestore()
  })

  it('is false when the flag cannot be written, too', () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full')
    })
    expect(isFirstVisitOfBrowser()).toBe(false)
    spy.mockRestore()
  })
})

describe('playMenuToggle', () => {
  beforeEach(() => {
    vi.mocked(playEffect).mockClear()
    document.body.innerHTML = '<button id="trigger"></button><div data-slot="dropdown-menu-content" data-open></div>'
  })

  afterEach(() => {
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  it('plays a close at once, with the popup while it is still on screen', () => {
    const trigger = document.getElementById('trigger')
    playMenuToggle(trigger, false, ACCOUNT_MENU_POPUP)
    expect(playEffect).toHaveBeenCalledWith(trigger, 'menu-toggle', { open: false, menu: document.querySelector(ACCOUNT_MENU_POPUP) })
  })

  it('plays a close without the popup once it is gone', () => {
    document.querySelector(ACCOUNT_MENU_POPUP)?.remove()
    playMenuToggle(document.getElementById('trigger'), false, ACCOUNT_MENU_POPUP)
    expect(vi.mocked(playEffect).mock.calls[0][2]).toEqual({ open: false, menu: null })
  })

  it('plays an open on the next frame, when the popup is in the page', async () => {
    const trigger = document.getElementById('trigger')
    document.querySelector(ACCOUNT_MENU_POPUP)?.remove()
    playMenuToggle(trigger, true, ACCOUNT_MENU_POPUP)
    expect(playEffect).not.toHaveBeenCalled()
    const popup = document.createElement('div')
    popup.dataset.slot = 'dropdown-menu-content'
    popup.setAttribute('data-open', '')
    document.body.append(popup)
    await vi.waitFor(() => expect(playEffect).toHaveBeenCalledTimes(1))
    expect(playEffect).toHaveBeenCalledWith(trigger, 'menu-toggle', { open: true, menu: popup })
  })
})
