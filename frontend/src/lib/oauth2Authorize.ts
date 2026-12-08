/**
 * The Authorization Code sign-in step (ADR 026 §5): opens the provider's authorize page and
 * waits for it to redirect back with a `code`. The browser build opens a popup and hears the
 * callback page on a `BroadcastChannel`; the desktop build asks the main process to open a
 * sign-in window that intercepts the loopback redirect.
 */

/** The browser build's callback route — rendered outside the app (`main.tsx`). */
export const OAUTH2_CALLBACK_PATH = '/oauth2/callback'

/** Same-origin by construction: only this app's own pages can post on it. */
export const OAUTH2_CHANNEL_NAME = 'postboy-oauth2'

/** RFC 8252 §7.3 loopback redirect. Nothing listens there — the desktop sign-in window
 *  cancels the navigation before it's made. */
const DESKTOP_REDIRECT_URI = 'http://127.0.0.1/oauth2/callback'

/** The browser can't reliably tell that the popup was closed — a provider that sends
 *  `Cross-Origin-Opener-Policy` makes `popup.closed` read true while the user is still
 *  signing in — so a wait that never hears back ends here, or on **Cancel**. */
export const SIGN_IN_TIMEOUT_MS = 10 * 60 * 1000

export type AuthorizationResult =
  | { ok: true; code: string }
  | { ok: false; error: string }

/** The redirect URI this build can receive at; the editor shows it for registration. */
export function oauth2RedirectUri(): string {
  return window.electronAPI ? DESKTOP_REDIRECT_URI : `${window.location.origin}${OAUTH2_CALLBACK_PATH}`
}

/** Whether a waiting sign-in can be cancelled from the app. On desktop, closing the
 *  sign-in window is the cancel. */
export function canCancelAuthorization(): boolean {
  return !window.electronAPI
}

/** The callback's query parameters, as the callback page posts them. */
export interface OAuth2CallbackMessage {
  state: string | null
  code: string | null
  error: string | null
  error_description: string | null
}

function describeError(error: string, description: string | null | undefined): string {
  return `Sign-in failed — ${description ? `${error}: ${description}` : error}`
}

/** The flow's result for a callback, or `null` when the callback belongs to another flow. */
function resultFor(message: unknown, expectedState: string): AuthorizationResult | null {
  if (message === null || typeof message !== 'object') return null
  const { state, code, error, error_description: description } = message as Partial<OAuth2CallbackMessage>
  if (state !== expectedState) return null
  if (error) return { ok: false, error: describeError(error, description) }
  if (!code) return { ok: false, error: 'Sign-in returned no authorization code' }
  return { ok: true, code }
}

let cancelActive: (() => void) | null = null

/** Ends the sign-in that's waiting, if any, as cancelled. */
export function cancelAuthorization(): void {
  cancelActive?.()
}

/**
 * Opens the provider's sign-in at `authorizationUrl` and resolves with the `code` of the
 * callback whose `state` matches — any other callback is ignored. One flow at a time: a
 * new one cancels a flow still waiting. `purpose` picks the desktop window's cookie partition.
 */
export function authorize(authorizationUrl: string, state: string, purpose?: 'iam'): Promise<AuthorizationResult> {
  cancelActive?.()
  // Defense in depth: the popup starts in the app's origin, so only a web URL may load there.
  if (!/^https?:\/\//i.test(authorizationUrl)) {
    return Promise.resolve({ ok: false, error: 'Auth URL must start with http:// or https://' })
  }

  return new Promise((resolve) => {
    let settled = false
    const cleanups: Array<() => void> = []
    const finish = (result: AuthorizationResult) => {
      if (settled) return
      settled = true
      if (cancelActive === cancel) cancelActive = null
      for (const cleanup of cleanups) cleanup()
      resolve(result)
    }
    const cancel = () => finish({ ok: false, error: 'Sign-in was cancelled' })
    cancelActive = cancel

    const electronAPI = window.electronAPI
    if (electronAPI) {
      const args = [authorizationUrl, DESKTOP_REDIRECT_URI] as const
      const opened = purpose ? electronAPI.oauth2Authorize(...args, purpose) : electronAPI.oauth2Authorize(...args)
      void opened.then((message) => {
        if ('cancelled' in message) return finish({ ok: false, error: 'Sign-in was cancelled' })
        // The main process refuses a request it won't open (no state of ours to match).
        if (message.state === null && message.error) return finish({ ok: false, error: describeError(message.error, message.error_description) })
        finish(resultFor(message, state) ?? { ok: false, error: 'Sign-in returned a different state — try again' })
      })
      return
    }

    // Opened blank, then cut from the app before it navigates, so the provider's page gets no
    // `window.opener` to redirect the app tab with. The callback reaches us on the channel.
    const popup = window.open('about:blank', 'postboy-oauth2', 'popup,width=520,height=680')
    if (!popup) {
      finish({ ok: false, error: 'The sign-in popup was blocked — allow popups for this site, then try again' })
      return
    }
    popup.opener = null
    popup.location.href = authorizationUrl
    const channel = new BroadcastChannel(OAUTH2_CHANNEL_NAME)
    channel.onmessage = (event: MessageEvent) => {
      const result = resultFor(event.data, state)
      if (result) finish(result)
    }
    const timer = setTimeout(() => finish({ ok: false, error: 'Sign-in timed out — try again' }), SIGN_IN_TIMEOUT_MS)
    cleanups.push(() => {
      clearTimeout(timer)
      channel.close()
      // A no-op once the provider has cut the opener link, or after the callback closed it.
      try { popup.close() } catch { /* cross-origin-isolated popup */ }
    })
  })
}

/** Run by the callback page: hands the redirect's query parameters to the waiting flow. */
export function publishOAuth2Callback(search: string): void {
  const params = new URLSearchParams(search)
  const message: OAuth2CallbackMessage = {
    state: params.get('state'),
    code: params.get('code'),
    error: params.get('error'),
    error_description: params.get('error_description'),
  }
  const channel = new BroadcastChannel(OAUTH2_CHANNEL_NAME)
  channel.postMessage(message)
  channel.close()
}
