/**
 * Postboy's anime effects (frontend/src/lib/sakuga) are adapted from Sakuga VFX by
 * finktheartist, MIT licensed — see ./LICENSE.
 */

import { playEffect } from '@/lib/sakuga'

/** The popup of the account menu (`DropdownMenuContent`) and of a select (`SelectContent`), while open. */
export const ACCOUNT_MENU_POPUP = '[data-slot="dropdown-menu-content"][data-open]'
export const SELECT_POPUP = '[data-slot="select-content"][data-open]'

/**
 * What opening or closing a menu plays: `menu-toggle` on its trigger, with the popup so the
 * slash or scan lines can run down its edge. The popup is not in the page when the menu is
 * asked to open, so an opening is looked up on the next frame; a closing menu is still on
 * screen (it fades out), so it plays at once, and without the popup if that is already gone.
 */
export function playMenuToggle(trigger: Element | null, open: boolean, popupSelector: string): void {
  if (!open) {
    void playEffect(trigger, 'menu-toggle', { open, menu: document.querySelector(popupSelector) })
    return
  }
  requestAnimationFrame(() => {
    void playEffect(trigger, 'menu-toggle', { open, menu: document.querySelector(popupSelector) })
  })
}

const SIGNED_IN_KEY = 'postboy.signedInThisSession'

/**
 * True for the first sign-in of this browser session (this tab, until it closes), false for
 * every later one, including after a sign-out. The title card of `sign-in` at Anime opening is
 * only for the first. Storage that throws (private mode) counts as "not first" so the card
 * never repeats on every sign-in.
 */
export function isFirstSignInOfSession(): boolean {
  try {
    if (window.sessionStorage.getItem(SIGNED_IN_KEY) !== null) return false
    window.sessionStorage.setItem(SIGNED_IN_KEY, '1')
    return true
  } catch {
    return false
  }
}

const WELCOMED_KEY = 'postboy.welcomed'

/**
 * True the first time it is asked in this browser, false ever after (the flag lives in
 * localStorage, so signing out, another account or a closed tab do not bring it back). It is
 * set when asked, whether or not an effect then plays, so turning the anime effects on a month
 * later does not welcome a veteran. Storage that throws (private mode) counts as "already
 * welcomed" so the welcome never repeats.
 */
export function isFirstVisitOfBrowser(): boolean {
  try {
    if (window.localStorage.getItem(WELCOMED_KEY) !== null) return false
    window.localStorage.setItem(WELCOMED_KEY, '1')
    return true
  } catch {
    return false
  }
}
