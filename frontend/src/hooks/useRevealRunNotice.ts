import { useCallback, useEffect, useRef } from 'react'

/**
 * Brings the pause note or the blocked-run banner into view after a re-run clicked in History,
 * which sits below both (UX-workflow-run-note-into-view). Put `noteRef` and `bannerRef` on those
 * two, `arm` on a History re-run and `disarm` on a Run. `run` is the run on screen.
 */
export function useRevealRunNotice(run: unknown) {
  const noteRef = useRef<HTMLDivElement>(null)
  const bannerRef = useRef<HTMLDivElement>(null)
  // The run that was on screen at the click; `null` when nothing is waiting to be revealed.
  const clicked = useRef<{ run: unknown } | null>(null)

  const arm = useCallback(() => {
    clicked.current = { run }
  }, [run])
  const disarm = useCallback(() => {
    clicked.current = null
  }, [])

  // No dependency array: a banner can appear renders after the click (a login before the run
  // fails), and a second click leaves the note as it is.
  useEffect(() => {
    if (!clicked.current) return
    // A banner left from an earlier run isn't this click's: until the run changes, only the note is.
    if (!noteRef.current && run === clicked.current.run) return
    const notice = noteRef.current ?? bannerRef.current
    notice?.scrollIntoView?.({ block: 'nearest' })
    clicked.current = null
  })

  return { noteRef, bannerRef, arm, disarm }
}
