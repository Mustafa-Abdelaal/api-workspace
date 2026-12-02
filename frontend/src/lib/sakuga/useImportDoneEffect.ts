/**
 * Postboy's anime effects (frontend/src/lib/sakuga) are adapted from Sakuga VFX by
 * finktheartist, MIT licensed — see ./LICENSE.
 */

import { useEffect, useRef } from 'react'
import { playEffect } from '@/lib/sakuga'

/**
 * Plays `import-done` on the element that gets the returned ref when `done` turns true: an
 * import dialog's "Import complete" line. `done` must only turn true once the server has
 * confirmed the import (the dialog sets its done phase after the import call resolved), so a
 * failed import, a preview or a progress screen plays nothing, and a re-render with `done`
 * unchanged never replays it.
 */
export function useImportDoneEffect(done: boolean) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (done) void playEffect(ref.current, 'import-done')
  }, [done])
  return ref
}
