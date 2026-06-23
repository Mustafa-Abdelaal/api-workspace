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
      onCloseActiveTab: (callback: () => void) => void
      removeCloseActiveTab: (callback: () => void) => void
    }
  }
}
