/** The per-browser "preview tabs" preference: a single sidebar click opens a preview tab. */

export const PREVIEW_TABS_KEY = 'postboy:preview-tabs'

/** True unless the user switched preview tabs off; on by default and on any storage error. */
export function readPreviewTabs(): boolean {
  try {
    return localStorage.getItem(PREVIEW_TABS_KEY) !== 'off'
  } catch {
    return true
  }
}

export function writePreviewTabs(on: boolean): void {
  try {
    localStorage.setItem(PREVIEW_TABS_KEY, on ? 'on' : 'off')
  } catch {
    // A browser that refuses storage keeps the setting for this page load only.
  }
}
