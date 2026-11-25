/** The per-browser "anime effects" preference, stored like the theme. */

export const ANIME_EFFECTS_KEY = 'animeEffects'

/** True only when the user switched effects on; off by default and on any storage error. */
export function readAnimeEffects(): boolean {
  try {
    return localStorage.getItem(ANIME_EFFECTS_KEY) === 'on'
  } catch {
    return false
  }
}

export function writeAnimeEffects(on: boolean): void {
  try {
    localStorage.setItem(ANIME_EFFECTS_KEY, on ? 'on' : 'off')
  } catch {
    // A browser that refuses storage keeps the setting for this page load only.
  }
}
