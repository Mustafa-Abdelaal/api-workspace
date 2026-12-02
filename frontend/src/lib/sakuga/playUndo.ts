/**
 * Postboy's anime effects (frontend/src/lib/sakuga) are adapted from Sakuga VFX by
 * finktheartist, MIT licensed — see ./LICENSE.
 */

import { playEffect } from '@/lib/sakuga'

/**
 * What an Undo toast action plays: the `undo` effect on the button that was pressed, which is
 * the one thing still on screen when the row it brings back is gone (a deleted endpoint is only
 * re-created after the click). Call it first in the action's `onClick`.
 */
export function playUndo(event?: { currentTarget: Element }): void {
  void playEffect(event?.currentTarget ?? null, 'undo')
}
