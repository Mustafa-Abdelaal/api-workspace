import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { playEffect } from '@/lib/sakuga'
import { mockEndpoints } from '@/test/handlers'
import type { Endpoint, EndpointSource } from '@/types/endpoint'
import { useSyncPushEffect } from './useSyncPushEffect'

vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(() => Promise.resolve()), stopEffects: vi.fn() }))

// Only "is there a source" matters to the detector.
const source = {} as EndpointSource
const handMade: Endpoint = { ...mockEndpoints[0], id: 'hand-made', source: null }
const synced = (id: string): Endpoint => ({ ...mockEndpoints[0], id, source })

describe('useSyncPushEffect', () => {
  const tree = document.createElement('div')
  tree.innerHTML = '<div data-tree-row="new-one"></div>'

  beforeEach(() => {
    vi.mocked(playEffect).mockClear()
  })

  function setup(first: Endpoint[] | undefined) {
    return renderHook(
      ({ projectId, endpoints }: { projectId: string; endpoints: Endpoint[] | undefined }) =>
        useSyncPushEffect(projectId, endpoints, { current: tree }),
      { initialProps: { projectId: 'p1', endpoints: first } },
    )
  }

  it('never plays on the first list, even one that arrives after loading', () => {
    const view = setup(undefined)
    view.rerender({ projectId: 'p1', endpoints: [synced('old')] })
    expect(playEffect).not.toHaveBeenCalled()
  })

  it('plays once on the tree when a synced endpoint the client had not seen arrives, with its row', () => {
    const view = setup([synced('old')])
    view.rerender({ projectId: 'p1', endpoints: [synced('old'), synced('new-one')] })
    view.rerender({ projectId: 'p1', endpoints: [synced('old'), synced('new-one')] })
    expect(playEffect).toHaveBeenCalledTimes(1)
    expect(playEffect).toHaveBeenCalledWith(tree, 'sync-push', { rows: [tree.firstElementChild] })
  })

  it('stays quiet for a hand-made row, and for a row that left and came back', () => {
    const view = setup([synced('old')])
    view.rerender({ projectId: 'p1', endpoints: [synced('old'), handMade] })
    view.rerender({ projectId: 'p1', endpoints: [handMade] })
    view.rerender({ projectId: 'p1', endpoints: [synced('old'), handMade] })
    expect(playEffect).not.toHaveBeenCalled()
  })

  it('records another project without playing', () => {
    const view = setup([synced('old')])
    view.rerender({ projectId: 'p2', endpoints: [synced('other')] })
    expect(playEffect).not.toHaveBeenCalled()
  })

  it('stays quiet while a dialog is open (the user is importing)', () => {
    const dialog = document.createElement('div')
    dialog.setAttribute('role', 'dialog')
    document.body.append(dialog)
    const view = setup([synced('old')])
    view.rerender({ projectId: 'p1', endpoints: [synced('old'), synced('new-one')] })
    dialog.remove()
    expect(playEffect).not.toHaveBeenCalled()
  })
})
