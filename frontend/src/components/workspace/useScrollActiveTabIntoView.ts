import { useEffect, type RefObject } from 'react'

/**
 * Scrolls the active tab into view whenever the active tab id or the number of tabs changes.
 * The tab strip uses `overflow-x-auto`, so a tab opened past the right edge was invisible.
 * This hook ensures the active tab is always visible by calling `scrollIntoView` with
 * `inline: 'nearest'` (no smooth behaviour — instant, no motion to worry about).
 */
export function useScrollActiveTabIntoView(
  stripRef: RefObject<HTMLElement | null>,
  activeTabId: string | null,
  tabCount: number
) {
  useEffect(() => {
    if (!activeTabId) return
    const strip = stripRef.current
    if (!strip) return
    const tab = strip.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
    tab?.scrollIntoView?.({ inline: 'nearest', block: 'nearest' })
  }, [activeTabId, tabCount, stripRef])
}