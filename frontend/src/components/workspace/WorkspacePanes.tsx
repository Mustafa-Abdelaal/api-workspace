import { useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { cn } from '@/lib/utils'
import { useUIStore } from '@/lib/store'
import { DEFAULT_SPLIT_RATIO, paneName, type PaneId, type SplitState } from '@/lib/splitPanes'
import { TabBar } from '@/components/workspace/TabBar'
import { TabPaneBody } from '@/components/workspace/TabPaneBody'

const KEYBOARD_STEP = 0.05

/** The draggable divider between the two panes: pointer drag, arrow keys, double-click to reset to half and half. */
function SplitDivider({ split, containerRef }: { split: SplitState; containerRef: React.RefObject<HTMLDivElement | null> }) {
  const setSplitRatio = useUIStore((s) => s.setSplitRatio)
  const vertical = split.direction === 'right' // side by side, so the divider line is vertical
  const dragging = useRef(false)

  const ratioAt = (e: PointerEvent<HTMLDivElement>): number | null => {
    const rect = containerRef.current?.getBoundingClientRect()
    if (!rect) return null
    const size = vertical ? rect.width : rect.height
    if (size <= 0) return null
    return ((vertical ? e.clientX - rect.left : e.clientY - rect.top)) / size
  }
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault()
    dragging.current = true
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return
    const ratio = ratioAt(e)
    if (ratio !== null) setSplitRatio(ratio)
  }
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    dragging.current = false
    e.currentTarget.releasePointerCapture?.(e.pointerId)
  }
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const back = vertical ? 'ArrowLeft' : 'ArrowUp'
    const forward = vertical ? 'ArrowRight' : 'ArrowDown'
    if (e.key === back) setSplitRatio(split.ratio - KEYBOARD_STEP)
    else if (e.key === forward) setSplitRatio(split.ratio + KEYBOARD_STEP)
    else if (e.key === 'Home') setSplitRatio(0)
    else if (e.key === 'End') setSplitRatio(1)
    else return
    e.preventDefault()
  }

  return (
    <div
      role="separator"
      aria-orientation={vertical ? 'vertical' : 'horizontal'}
      aria-label="Resize panes"
      aria-valuemin={20}
      aria-valuemax={80}
      aria-valuenow={Math.round(split.ratio * 100)}
      tabIndex={0}
      title="Drag to resize · Double-click to reset"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onKeyDown={onKeyDown}
      onDoubleClick={() => setSplitRatio(DEFAULT_SPLIT_RATIO)}
      className={cn(
        'shrink-0 bg-border hover:bg-primary/40 focus-visible:bg-primary/60 outline-none transition-colors touch-none',
        vertical ? 'w-1 cursor-col-resize' : 'h-1 cursor-row-resize',
      )}
    />
  )
}

/**
 * The center of the workspace: the tab strip and the active tab's body. With no split that is one strip and one
 * body; with a split (UX-split-view) it is two panes, each with its own strip, its own active tab and its own
 * request/response panel, with a draggable divider between them.
 */
export function WorkspacePanes({ fullScreen }: { fullScreen: boolean }) {
  const openTabs = useUIStore((s) => s.openTabs)
  const activeTabId = useUIStore((s) => s.activeTabId)
  const split = useUIStore((s) => s.split)
  const setActiveTab = useUIStore((s) => s.setActiveTab)
  const containerRef = useRef<HTMLDivElement>(null)

  if (split === null) {
    const tab = openTabs.find((t) => t.id === activeTabId)
    return (
      <>
        {/* Stays mounted (its shortcuts and scroll position) while the response is full screen. */}
        <div hidden={fullScreen} className="contents">
          <TabBar />
        </div>
        {tab && <TabPaneBody key={tab.id} tab={tab} focused />}
      </>
    )
  }

  const renderPane = (pane: PaneId) => {
    const tab = openTabs.find((t) => t.id === split.active[pane])
    const focused = split.focused === pane
    return (
      <section
        key={pane}
        data-pane={pane}
        aria-label={`${paneName(split.direction, pane)} pane`}
        // Focusable so the "Focus other pane" and split commands can move the keyboard focus here.
        tabIndex={-1}
        // A click anywhere in a pane focuses it (its own active tab becomes the one the shortcuts act on).
        onPointerDownCapture={() => {
          if (!focused && tab) setActiveTab(tab.id)
        }}
        // Full screen keeps both panes, as VS Code's Zen mode keeps its editor groups; the top border marks the focused one.
        className={cn('min-w-0 min-h-0 flex flex-col overflow-hidden border-t-2 outline-none', focused ? 'border-t-primary/60' : 'border-t-transparent')}
        style={pane === 'first' ? { flex: `0 0 ${split.ratio * 100}%` } : { flex: '1 1 0%' }}
      >
        <div hidden={fullScreen} className="contents">
          <TabBar pane={pane} />
        </div>
        {tab && <TabPaneBody key={tab.id} tab={tab} focused={focused} />}
      </section>
    )
  }

  return (
    <div
      ref={containerRef}
      className={cn('flex-1 min-h-0 min-w-0 flex overflow-hidden', split.direction === 'right' ? 'flex-row' : 'flex-col')}
    >
      {renderPane('first')}
      <SplitDivider split={split} containerRef={containerRef} />
      {renderPane('second')}
    </div>
  )
}
