import type { WorkspaceTab } from '@/lib/store'

/** The workspace's two panes (UX-split-view). The first pane is the left one (Split right) or the top one (Split down). */
export type PaneId = 'first' | 'second'

export type SplitDirection = 'right' | 'down'

/**
 * The editor split: at most two panes. `openTabs` stays the one ordered list of every open tab; the panes
 * are a partition of it, so a tab belongs to the second pane when its id is in `secondIds` and to the first
 * pane otherwise. `active` is each pane's own active tab and `focused` the pane that owns `activeTabId`.
 * `ratio` is the first pane's share of the space (0.2 to 0.8).
 */
export interface SplitState {
  direction: SplitDirection
  ratio: number
  secondIds: string[]
  active: { first: string | null; second: string | null }
  focused: PaneId
}

export const MIN_SPLIT_RATIO = 0.2
export const MAX_SPLIT_RATIO = 0.8
export const DEFAULT_SPLIT_RATIO = 0.5

export function clampSplitRatio(ratio: number): number {
  if (!Number.isFinite(ratio)) return DEFAULT_SPLIT_RATIO
  return Math.min(MAX_SPLIT_RATIO, Math.max(MIN_SPLIT_RATIO, ratio))
}

/** What the pane is called to a person: left/right for Split right, top/bottom for Split down. */
export function paneName(direction: SplitDirection, pane: PaneId): string {
  if (direction === 'right') return pane === 'first' ? 'left' : 'right'
  return pane === 'first' ? 'top' : 'bottom'
}

/** Which pane holds a tab. With no split every tab is in the first pane. */
export function paneOfTab(split: SplitState | null, tabId: string): PaneId {
  return split !== null && split.secondIds.includes(tabId) ? 'second' : 'first'
}

/** The open tabs of one pane, in tab-strip order. With no split the first pane holds them all. */
export function tabsOfPane(openTabs: WorkspaceTab[], split: SplitState | null, pane: PaneId): WorkspaceTab[] {
  if (split === null) return pane === 'first' ? openTabs : []
  return openTabs.filter((t) => paneOfTab(split, t.id) === pane)
}

/** The tabs that share a tab's full screen: the two panes go full screen together, so a pane's active tab shares
 *  it with the other pane's. Any other tab is on its own. */
export function fullScreenGroup(split: SplitState | null, tabId: string): string[] {
  const shown = split === null ? [] : [split.active.first, split.active.second].filter((id): id is string => id !== null)
  return shown.includes(tabId) ? shown : [tabId]
}

/** Whether a tab's response is full screen: its own flag, or in a split the flag of the other pane's active tab. */
export function isTabFullScreen(split: SplitState | null, flags: Record<string, boolean>, tabId: string): boolean {
  return fullScreenGroup(split, tabId).some((id) => flags[id] ?? false)
}

function sameSplit(a: SplitState | null, b: SplitState | null): boolean {
  if (a === b) return true
  if (a === null || b === null) return false
  return (
    a.direction === b.direction &&
    a.ratio === b.ratio &&
    a.focused === b.focused &&
    a.active.first === b.active.first &&
    a.active.second === b.active.second &&
    a.secondIds.length === b.secondIds.length &&
    a.secondIds.every((id, i) => id === b.secondIds[i])
  )
}

/**
 * Brings a split back to a valid shape after any change to the open tabs or the active tab: tabs that
 * closed leave their pane, a tab that just opened joins the pane that was focused (`prevFocused`), each
 * pane's active tab is one of its own tabs, the focus follows `activeTabId`, and a pane left with no tab
 * removes the split. Returns the very same object when nothing changed, so the store can skip a write.
 */
export function normalizeSplit(
  split: SplitState | null,
  openTabs: WorkspaceTab[],
  activeTabId: string | null,
  prevOpenIds: ReadonlySet<string> | null,
): SplitState | null {
  if (split === null) return null
  const open = new Set(openTabs.map((t) => t.id))
  let secondIds = split.secondIds.filter((id) => open.has(id))
  if (prevOpenIds !== null && split.focused === 'second') {
    const fresh = openTabs.map((t) => t.id).filter((id) => !prevOpenIds.has(id) && !secondIds.includes(id))
    if (fresh.length > 0) secondIds = [...secondIds, ...fresh]
  }
  const second = openTabs.filter((t) => secondIds.includes(t.id))
  const first = openTabs.filter((t) => !secondIds.includes(t.id))
  if (first.length === 0 || second.length === 0) return null

  const pick = (tabs: WorkspaceTab[], stored: string | null): string => {
    if (activeTabId !== null && tabs.some((t) => t.id === activeTabId)) return activeTabId
    if (stored !== null && tabs.some((t) => t.id === stored)) return stored
    return tabs[tabs.length - 1].id
  }
  const next: SplitState = {
    direction: split.direction,
    ratio: clampSplitRatio(split.ratio),
    secondIds,
    active: { first: pick(first, split.active.first), second: pick(second, split.active.second) },
    focused: activeTabId !== null && secondIds.includes(activeTabId) ? 'second' : activeTabId !== null && open.has(activeTabId) ? 'first' : split.focused,
  }
  return sameSplit(split, next) ? split : next
}

/** The split after "Split right/down" on a tab: with no split the tab opens a second pane; with one it
 *  moves to the pane it is not in (the chosen direction becomes the layout). Null when the split is not possible. */
export function splitOffTab(
  split: SplitState | null,
  openTabs: WorkspaceTab[],
  tabId: string,
  direction: SplitDirection,
): SplitState | null {
  if (!openTabs.some((t) => t.id === tabId)) return split
  if (split === null) {
    if (openTabs.length < 2) return null
    const first = openTabs.filter((t) => t.id !== tabId)
    return {
      direction,
      ratio: DEFAULT_SPLIT_RATIO,
      secondIds: [tabId],
      active: { first: first[first.length - 1].id, second: tabId },
      focused: 'second',
    }
  }
  const toSecond = paneOfTab(split, tabId) === 'first'
  return {
    ...split,
    direction,
    secondIds: toSecond ? [...split.secondIds, tabId] : split.secondIds.filter((id) => id !== tabId),
  }
}

/** The split after a tab is moved into a pane (a drag onto the other pane). */
export function moveTabIntoPane(split: SplitState | null, tabId: string, pane: PaneId): SplitState | null {
  if (split === null || paneOfTab(split, tabId) === pane) return split
  return { ...split, secondIds: pane === 'second' ? [...split.secondIds, tabId] : split.secondIds.filter((id) => id !== tabId) }
}

// ── Persistence: per browser and user, like the open tabs ────────────────────

const SPLIT_KEY = 'postboy:split-panes'

function splitStorageKey(userId: string | null): string {
  return `${SPLIT_KEY}:${userId ?? '__anonymous__'}`
}

export function persistSplit(userId: string | null, split: SplitState | null): void {
  try {
    if (split === null) localStorage.removeItem(splitStorageKey(userId))
    else localStorage.setItem(splitStorageKey(userId), JSON.stringify(split))
  } catch {
    // Storage full or blocked: the split simply is not remembered.
  }
}

export function clearPersistedSplit(userId: string | null): void {
  try {
    localStorage.removeItem(splitStorageKey(userId))
  } catch {
    // nothing to clear
  }
}

/** Reads the remembered split and fits it to the tabs that were restored (a tab that is not persisted, or is gone, leaves its pane). */
export function readPersistedSplit(userId: string | null, openTabs: WorkspaceTab[], activeTabId: string | null): SplitState | null {
  try {
    const raw = localStorage.getItem(splitStorageKey(userId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<SplitState> | null
    if (!parsed || (parsed.direction !== 'right' && parsed.direction !== 'down') || !Array.isArray(parsed.secondIds)) return null
    const stored: SplitState = {
      direction: parsed.direction,
      ratio: typeof parsed.ratio === 'number' ? parsed.ratio : DEFAULT_SPLIT_RATIO,
      secondIds: parsed.secondIds.filter((id): id is string => typeof id === 'string'),
      active: {
        first: typeof parsed.active?.first === 'string' ? parsed.active.first : null,
        second: typeof parsed.active?.second === 'string' ? parsed.active.second : null,
      },
      focused: parsed.focused === 'second' ? 'second' : 'first',
    }
    return normalizeSplit(stored, openTabs, activeTabId, null)
  } catch {
    return null
  }
}
