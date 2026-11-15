import type { CSSProperties } from 'react'
import { useExecutionStore } from '@/stores/executionStore'

/** The request pane never shrinks below this once the user has dragged the divider. */
export const MIN_REQUEST_HEIGHT = 100
/** The response pane keeps this much room once there is a response (or the user dragged the divider). */
export const MIN_RESPONSE_HEIGHT = 200
/** Before the first Send the request pane keeps at least this much, so a long body shows several rows. */
const MIN_REQUEST_HEIGHT_BEFORE_SEND = 180

export interface RequestPaneLayout {
  request: CSSProperties
  response: CSSProperties
  /** True before the first Send with no dragged split: the response is only its header row. */
  collapsed: boolean
}

/**
 * Sizes of the Run view's two panes (UX-run-view-editor-space).
 * - A height the user dragged to (stored px) wins in every case, including before the first Send.
 * - No split, nothing sent: the request pane takes all the room and the response is a thin header row.
 * - No split, a Send done: both panes share the Run view's height equally.
 * - Full screen keeps the bar at its natural height and the response taking the rest.
 */
export function requestPaneLayout({ split, started, fullScreen }: { split: number | null; started: boolean; fullScreen: boolean }): RequestPaneLayout {
  if (fullScreen) {
    return { request: {}, response: { minHeight: MIN_RESPONSE_HEIGHT, flex: '1 1 0%' }, collapsed: false }
  }
  if (split !== null) {
    return {
      request: { height: split, minHeight: MIN_REQUEST_HEIGHT, flexShrink: 0 },
      response: { minHeight: MIN_RESPONSE_HEIGHT, flex: '1 1 0%' },
      collapsed: false,
    }
  }
  if (!started) {
    return {
      request: { flex: '1 1 0%', minHeight: MIN_REQUEST_HEIGHT_BEFORE_SEND },
      response: { flexShrink: 0 },
      collapsed: true,
    }
  }
  return {
    request: { flex: '1 1 0%', minHeight: MIN_REQUEST_HEIGHT_BEFORE_SEND },
    response: { flex: '1 1 0%', minHeight: MIN_RESPONSE_HEIGHT },
    collapsed: false,
  }
}

/**
 * Whether the tab has a response to show: a Send finished, is running or failed, or a History or
 * Example tab put a recorded response there.
 */
export function useHasSent(tabId: string): boolean {
  return useExecutionStore((s) => {
    const tab = s.tabs[tabId]
    return !!tab && (tab.response != null || tab.status === 'loading' || tab.status === 'error')
  })
}
