import { useCallback, useEffect, useRef } from 'react'
import type { RefObject } from 'react'
import { useUIStore } from '@/lib/store'
import { isTabFullScreen, paneOfTab } from '@/lib/splitPanes'
import { isEditableTarget } from '@/lib/isEditableTarget'
import { useWindowWidth } from '@/hooks/useWindowWidth'

/** Below this window width the full-screen side menu lies over the response instead of squeezing it. */
const FULL_SCREEN_NARROW_WIDTH = 900

/**
 * The full-screen response's behaviour, shared by every request panel that offers it (RequestPanel for endpoint,
 * Example and History tabs; ScratchpadPanel): the per-tab flag and the side menu's open state (both in the UI
 * store), focus into the region on entry and back to the Full screen button on leaving, the side menu toggle's
 * focus return, and Esc. `container` is the panel's root element (it receives focus on entry); `escapeOwnedInside`
 * is true while the panel has its own Esc-closing surface open (the cURL preview, the cURL editor).
 */
export function useResponseFullScreen(tabId: string, container: RefObject<HTMLElement | null>, escapeOwnedInside: boolean) {
  const fullScreen = useUIStore((s) => isTabFullScreen(s.split, s.responseFullScreen, tabId))
  // In a split both panels run this hook: only the focused pane's may answer Esc or take the focus.
  const paneFocused = useUIStore((s) => s.split === null || s.split.focused === paneOfTab(s.split, tabId))
  const sideBySide = useUIStore((s) => s.split?.direction === 'right')
  const setResponseFullScreen = useUIStore((s) => s.setResponseFullScreen)
  const sideMenuOpen = useUIStore((s) => s.responseSideMenuOpen)
  const setSideMenuOpen = useUIStore((s) => s.setResponseSideMenuOpen)
  // A side-by-side pane is as tight as a narrow window, so there the side menu lies over its response too.
  const narrowWindow = useWindowWidth() < FULL_SCREEN_NARROW_WIDTH || sideBySide
  const fullScreenButtonRef = useRef<HTMLButtonElement>(null)
  const sideMenuToggleRef = useRef<HTMLButtonElement>(null)
  const wasFullScreenRef = useRef(fullScreen)

  const enterFullScreen = useCallback(() => setResponseFullScreen(tabId, true), [setResponseFullScreen, tabId])

  const leaveFullScreen = useCallback(() => {
    setResponseFullScreen(tabId, false)
    // The button stays on screen in both modes, so focus goes back to where the user started.
    requestAnimationFrame(() => fullScreenButtonRef.current?.focus())
  }, [setResponseFullScreen, tabId])

  const closeSideMenu = useCallback(() => {
    setSideMenuOpen(false)
    // The menu's own close button unmounts with it, so focus goes to the toggle that reopens it.
    requestAnimationFrame(() => sideMenuToggleRef.current?.focus())
  }, [setSideMenuOpen])

  // Focus moves into the region when it opens, so a keyboard or screen-reader user lands in it.
  useEffect(() => {
    if (fullScreen && !wasFullScreenRef.current && paneFocused) container.current?.focus()
    wasFullScreenRef.current = fullScreen
  }, [fullScreen, paneFocused, container])

  // Esc leaves full screen, unless it is meant for something open inside: a dialog or menu, a suggestion list
  // (those call preventDefault), the cURL preview or the cURL edit mode, which close on Esc themselves, or the
  // field being typed in (below).
  useEffect(() => {
    if (!fullScreen || !paneFocused) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Escape' || e.defaultPrevented || escapeOwnedInside) return
      if (e.target instanceof Element && e.target.closest('[role="combobox"][aria-expanded="true"]')) return
      // An open dialog or menu owns Esc, even with the cursor in one of its own fields: focus must not be
      // pulled out from under it to the region behind.
      const openPopup = Array.from(document.querySelectorAll('[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]'))
        .some((el) => !el.closest('[hidden]'))
      if (openPopup) return
      // Esc while typing in a field only leaves the field (the way it does in other apps), focus going back to
      // the region; the next Esc leaves full screen.
      if (isEditableTarget(e.target)) {
        container.current?.focus()
        return
      }
      // In a narrow window the side menu lies over the response: the first Esc closes it, the next leaves.
      if (narrowWindow && sideMenuOpen) {
        closeSideMenu()
        return
      }
      leaveFullScreen()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [fullScreen, paneFocused, escapeOwnedInside, container, leaveFullScreen, closeSideMenu, narrowWindow, sideMenuOpen])

  return {
    fullScreen,
    enterFullScreen,
    leaveFullScreen,
    sideMenuOpen,
    setSideMenuOpen,
    closeSideMenu,
    narrowWindow,
    fullScreenButtonRef,
    sideMenuToggleRef,
    sideMenuId: `${tabId}-request-side-menu`,
    /** Attributes for the panel's root element: a labelled, focusable region while full screen. */
    regionProps: fullScreen
      ? ({ role: 'region', 'aria-label': 'Response full screen', tabIndex: -1 } as const)
      : ({} as const),
  }
}
