import { useEffect, useRef, useState } from 'react'
import { useExecuteRequest } from '@/hooks/useExecuteRequest'
import { useExecutionStore } from '@/stores/executionStore'

/** How long to wait for the second environment to load before letting the Send say it has not. */
const LOAD_WAIT_MS = 10_000
/** A second Send still queued after this (the tab was left before it went out) is dropped, never sent late. */
const STALE_MS = 15_000

/**
 * Makes the second Send of a comparison. `useExecuteRequest` binds its environment when it renders, so the
 * second environment gets an instance of its own, mounted while the comparison needs it, which sends once
 * that environment has loaded.
 */
export function CompareSender({ tabId, options }: { tabId: string; options: Parameters<typeof useExecuteRequest>[1] }) {
  const { execute, targetReady } = useExecuteRequest(tabId, options)
  const executeRef = useRef(execute)
  useEffect(() => {
    executeRef.current = execute
  })
  const [gaveUp, setGaveUp] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setGaveUp(true), LOAD_WAIT_MS)
    return () => clearTimeout(timer)
  }, [])

  useEffect(() => {
    if (!targetReady && !gaveUp) return
    const { comparisons, setSecondState } = useExecutionStore.getState()
    const comparison = comparisons[tabId]
    if (comparison?.secondState !== 'queued') return
    const { queuedAt } = comparison
    if (Date.now() - queuedAt > STALE_MS) {
      setSecondState(tabId, 'done', queuedAt)
      return
    }
    setSecondState(tabId, 'sending', queuedAt)
    // Stopped and sent again before this one ends: it must not mark the newer comparison done.
    void executeRef.current().finally(() => useExecutionStore.getState().setSecondState(tabId, 'done', queuedAt))
  }, [targetReady, gaveUp, tabId])

  return null
}
