import { describe, expect, it } from 'vitest'
import { useExecutionStore } from './executionStore'
import { useResponseViewState } from './responseViewStateStore'

describe('responseViewStateStore', () => {
  const responseA = { body: 'a' }
  const responseB = { body: 'b' }

  it('remembers the scroll position and folds of a tab for the same response', () => {
    const store = useResponseViewState.getState()
    store.setScrollTop('tab-1', responseA, 420)
    store.setFold('tab-1', responseA, 'data.items', false)
    const entry = useResponseViewState.getState().get('tab-1', responseA)
    expect(entry?.scrollTop).toBe(420)
    expect(entry?.folds).toEqual({ 'data.items': false })
  })

  it('keeps each tab apart', () => {
    const store = useResponseViewState.getState()
    store.setScrollTop('tab-1', responseA, 10)
    store.setScrollTop('tab-2', responseB, 99)
    expect(store.get('tab-1', responseA)?.scrollTop).toBe(10)
    expect(store.get('tab-2', responseB)?.scrollTop).toBe(99)
  })

  it('starts over for a new response', () => {
    const store = useResponseViewState.getState()
    store.setScrollTop('tab-1', responseA, 420)
    expect(store.get('tab-1', responseB)).toBeUndefined()
    store.setScrollTop('tab-1', responseB, 5)
    expect(store.get('tab-1', responseA)).toBeUndefined()
    expect(store.get('tab-1', responseB)?.scrollTop).toBe(5)
  })

  it('forgets a tab that was closed', () => {
    const store = useResponseViewState.getState()
    store.setScrollTop('tab-1', responseA, 420)
    store.clearTab('tab-1')
    expect(useResponseViewState.getState().get('tab-1', responseA)).toBeUndefined()
  })

  it('forgets a tab when its execution state is cleared, as closing the tab does', () => {
    useResponseViewState.getState().setScrollTop('tab-1', responseA, 420)
    useExecutionStore.getState().clearTab('tab-1')
    expect(useResponseViewState.getState().get('tab-1', responseA)).toBeUndefined()
  })
})
