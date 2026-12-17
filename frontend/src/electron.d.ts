// Type declarations for Electron's contextBridge API injected into window.
// Only present when the app runs inside the Electron desktop shell.

export {}

declare global {
  interface Window {
    electronAPI?: {
      versions: {
        node: string
        chrome: string
        electron: string
      }
      isDesktop: true
      onCertificateError: (callback: (...args: unknown[]) => void) => void
      acceptCertificate: (fingerprint: string) => void
      /** Sends a GET with a body from the main process, since `fetch` refuses one. Optional:
       *  a shell without it can't send such a request to a private host. */
      sendGetWithBody?: (
        id: number,
        request: { url: string; headers: Record<string, string>; body: Uint8Array },
      ) => Promise<
        | { status: number; statusText: string; headers: Record<string, string>; body: Uint8Array }
        | { error: 'connect' | 'certificate' | 'failed'; message: string }
      >
      abortGetWithBody?: (id: number) => void
      /** Opens an OAuth2 sign-in window and resolves with the redirect's query parameters,
       *  or `{ cancelled: true }` when the user closes the window (ADR 026 §5). */
      oauth2Authorize: (
        authUrl: string,
        redirectUri: string,
        /** `'iam'` signs in to Postboy itself, in its own cookie partition (ADR 040 §9). */
        purpose?: 'iam',
      ) => Promise<{ cancelled: true } | { state: string | null; code: string | null; error: string | null; error_description: string | null }>
    }
  }
}
