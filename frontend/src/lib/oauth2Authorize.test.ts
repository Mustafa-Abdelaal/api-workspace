import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  authorize,
  cancelAuthorization,
  canCancelAuthorization,
  oauth2RedirectUri,
  publishOAuth2Callback,
  SIGN_IN_TIMEOUT_MS,
} from './oauth2Authorize'

const AUTH_URL = 'https://auth.example.com/authorize?state=s-1'

describe('oauth2Authorize — browser build', () => {
  let popup: { close: ReturnType<typeof vi.fn>; opener: unknown; location: { href: string } }
  let open: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    delete (window as { electronAPI?: unknown }).electronAPI
    popup = { close: vi.fn(), opener: window, location: { href: 'about:blank' } }
    open = vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window)
  })

  afterEach(() => {
    cancelAuthorization()
    vi.useRealTimers()
    open.mockRestore()
  })

  it('redirects to the app’s own callback route, and can be cancelled', () => {
    expect(oauth2RedirectUri()).toBe(`${window.location.origin}/oauth2/callback`)
    expect(canCancelAuthorization()).toBe(true)
  })

  it('opens the sign-in popup and resolves with the code of the callback whose state matches', async () => {
    const result = authorize(AUTH_URL, 's-1')
    // Blank first, cut from the app, then sent to the provider: its page gets no opener.
    expect(open).toHaveBeenCalledWith('about:blank', 'postboy-oauth2', expect.stringContaining('popup'))
    expect(popup.opener).toBeNull()
    expect(popup.location.href).toBe(AUTH_URL)

    publishOAuth2Callback('?state=someone-else&code=not-mine')
    publishOAuth2Callback('?state=s-1&code=the-code')

    await expect(result).resolves.toEqual({ ok: true, code: 'the-code' })
    expect(popup.close).toHaveBeenCalled()
  })

  it("reports the provider's error from the callback", async () => {
    const result = authorize(AUTH_URL, 's-1')
    publishOAuth2Callback('?state=s-1&error=access_denied&error_description=User+said+no')
    await expect(result).resolves.toEqual({ ok: false, error: 'Sign-in failed — access_denied: User said no' })
  })

  it('never opens a URL that is not http(s)', async () => {
    await expect(authorize('javascript:alert(1)//', 's-1')).resolves.toEqual({
      ok: false,
      error: 'Auth URL must start with http:// or https://',
    })
    expect(open).not.toHaveBeenCalled()
  })

  it('says so when the popup is blocked', async () => {
    open.mockReturnValue(null)
    await expect(authorize(AUTH_URL, 's-1')).resolves.toEqual({
      ok: false,
      error: 'The sign-in popup was blocked — allow popups for this site, then try again',
    })
  })

  it('ends as cancelled on Cancel, and a new flow cancels one still waiting', async () => {
    const first = authorize(AUTH_URL, 's-1')
    const second = authorize(AUTH_URL, 's-2')
    await expect(first).resolves.toEqual({ ok: false, error: 'Sign-in was cancelled' })

    cancelAuthorization()
    await expect(second).resolves.toEqual({ ok: false, error: 'Sign-in was cancelled' })
  })

  it('times out when no callback ever arrives', async () => {
    vi.useFakeTimers()
    const result = authorize(AUTH_URL, 's-1')
    vi.advanceTimersByTime(SIGN_IN_TIMEOUT_MS)
    await expect(result).resolves.toEqual({ ok: false, error: 'Sign-in timed out — try again' })
  })
})

describe('oauth2Authorize — desktop build', () => {
  it('uses the loopback redirect and the sign-in window, which is cancelled by closing it', async () => {
    const signIn = vi.fn(async () => ({ state: 's-1', code: 'desk-code', error: null, error_description: null }))
    window.electronAPI!.oauth2Authorize = signIn

    expect(oauth2RedirectUri()).toBe('http://127.0.0.1/oauth2/callback')
    expect(canCancelAuthorization()).toBe(false)
    await expect(authorize(AUTH_URL, 's-1')).resolves.toEqual({ ok: true, code: 'desk-code' })
    expect(signIn).toHaveBeenCalledWith(AUTH_URL, 'http://127.0.0.1/oauth2/callback')

    window.electronAPI!.oauth2Authorize = async () => ({ cancelled: true })
    await expect(authorize(AUTH_URL, 's-1')).resolves.toEqual({ ok: false, error: 'Sign-in was cancelled' })
  })

  it("shows the main process's reason when it refuses to open the window", async () => {
    window.electronAPI!.oauth2Authorize = async () => ({
      state: null, code: null, error: 'invalid_request', error_description: 'Unexpected redirect URI',
    })
    await expect(authorize(AUTH_URL, 's-1')).resolves.toEqual({ ok: false, error: 'Sign-in failed — invalid_request: Unexpected redirect URI' })
  })

  it('rejects a redirect carrying a different state', async () => {
    window.electronAPI!.oauth2Authorize = async () => ({ state: 'forged', code: 'x', error: null, error_description: null })
    await expect(authorize(AUTH_URL, 's-1')).resolves.toEqual({ ok: false, error: 'Sign-in returned a different state — try again' })
  })
})
