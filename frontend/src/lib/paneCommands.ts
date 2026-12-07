import { toast } from 'sonner'
import { useUIStore } from '@/lib/store'
import type { PaneId, SplitDirection } from '@/lib/splitPanes'

// The split's keyboard and Search everywhere commands (UX-split-view), after VS Code's editor groups:
// the focus always follows the command into the pane it acted on.

/** Moves DOM focus to a pane once it has rendered (a split that was just opened is not on screen yet). */
function focusPaneElement(pane: PaneId) {
  requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-pane="${pane}"]`)?.focus())
}

/** "Split right" / "Split down" on the active tab. With a split already open, either one moves it to the other pane. */
export function splitActiveTab(direction: SplitDirection): void {
  const { activeTabId, split, openTabs, splitTab, moveTabToPane } = useUIStore.getState()
  if (split === null) {
    if (activeTabId === null || openTabs.length < 2) {
      toast.info('Needs two tabs')
      return
    }
    splitTab(activeTabId, direction)
    focusPaneElement('second')
  } else if (activeTabId !== null) {
    const other = split.focused === 'first' ? 'second' : 'first'
    moveTabToPane(activeTabId, other)
    // Moving a pane's only tab closes the split, and then there is no pane element to focus.
    focusPaneElement(other)
  }
}

/** Hands the focus to the other pane's active tab; nothing to do without a split. */
export function focusOtherPane(): void {
  const { split, setActiveTab } = useUIStore.getState()
  if (split === null) return
  const other = split.focused === 'first' ? 'second' : 'first'
  const tabId = split.active[other]
  if (tabId === null) return
  setActiveTab(tabId)
  focusPaneElement(other)
}
