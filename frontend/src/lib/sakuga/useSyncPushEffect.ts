/**
 * Postboy's anime effects (frontend/src/lib/sakuga) are adapted from Sakuga VFX by
 * finktheartist, MIT licensed — see ./LICENSE.
 */

import { useEffect, useRef, type RefObject } from 'react'
import { playEffect } from '@/lib/sakuga'
import type { Endpoint } from '@/types/endpoint'

/**
 * `sync-push`: nothing tells the browser a Source Sync push landed, so the sidebar tree notices
 * it. When the endpoint list changes and holds synced endpoints (`source` set) the client had not
 * listed before, the effect plays on the tree with those rows as marks.
 *
 * It stays quiet where it would otherwise lie:
 * - the first list of a project (a mount, a reload, a project switch) only records what is there;
 * - nothing is read while the list is still loading or failed (`endpoints` is undefined), and the
 *   record only grows with every list that does arrive, so one push is announced once, a refetch
 *   that returns the same rows plays nothing, and neither does a row that left and came back;
 * - while a dialog is open (the user's own import adds synced rows too, and says so itself).
 */
export function useSyncPushEffect(projectId: string, endpoints: Endpoint[] | undefined, treeRef: RefObject<HTMLElement | null>): void {
  const seen = useRef<{ projectId: string; ids: Set<string> } | null>(null)
  useEffect(() => {
    if (!endpoints) return
    if (seen.current === null || seen.current.projectId !== projectId) {
      seen.current = { projectId, ids: new Set(endpoints.map((endpoint) => endpoint.id)) }
      return
    }
    const { ids } = seen.current
    const fresh = endpoints.filter((endpoint) => endpoint.source !== null && !ids.has(endpoint.id))
    for (const endpoint of endpoints) ids.add(endpoint.id)
    if (fresh.length === 0 || document.querySelector('[role="dialog"]') !== null) return
    const tree = treeRef.current
    if (!tree) return
    const rows = fresh
      .map((endpoint) => tree.querySelector(`[data-tree-row="${endpoint.id}"]`))
      .filter((row): row is Element => row !== null)
    void playEffect(tree, 'sync-push', { rows })
  }, [projectId, endpoints, treeRef])
}
