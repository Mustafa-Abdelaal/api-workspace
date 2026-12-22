/** Remembers which folders are open in the Endpoints sidebar, per user and per project,
 *  so they stay open across reloads and project switches. Kept out of `lib/store.ts`
 *  (3095 lines) as a small standalone store, persisted to localStorage. */

import { create } from 'zustand'
import { useCallback } from 'react'
import { useAuthStore } from '@/lib/authStore'

/** Storage key for the remembered open folders, per user (or anonymous). */
const STORAGE_KEY = 'postboy:open-folders'

function storageKey(userId: string | null): string {
  return `${STORAGE_KEY}:${userId ?? '__anonymous__'}`
}

/** Reads the remembered open folders for one user, keyed by project id.
 *  Bad JSON or a non-object reads as nothing open; a missing key reads as nothing open.
 *  Every value is coerced to a string array so a corrupt entry can't crash a render. */
function readStorage(userId: string | null): Record<string, string[]> {
  try {
    const raw = localStorage.getItem(storageKey(userId))
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const out: Record<string, string[]> = {}
    for (const [projectId, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (Array.isArray(value)) out[projectId] = value.filter((v): v is string => typeof v === 'string')
    }
    return out
  } catch {
    return {}
  }
}

function writeStorage(userId: string | null, data: Record<string, string[]>): void {
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify(data))
  } catch {
    // Storage full or blocked: open folders are simply not remembered.
  }
}

interface SidebarFoldersState {
  /** Open folder ids per `<userId>:<projectId>` key. A missing key is read from storage on
   *  each call until the first write. */
  openByKey: Record<string, string[]>
  /** Open folder ids for one project: the in-memory list once written, otherwise storage. */
  getOpen(userId: string | null, projectId: string): string[]
  setOpen(userId: string | null, projectId: string, folderId: string, open: boolean): void
  keepOnly(userId: string | null, projectId: string, folderIds: string[]): void
  collapseAll(userId: string | null, projectId: string): void
}

export const useSidebarFoldersStore = create<SidebarFoldersState>((set, get) => ({
  openByKey: {},
  getOpen: (userId, projectId) => {
    const key = `${userId ?? '__anonymous__'}:${projectId}`
    const cached = get().openByKey[key]
    if (cached !== undefined) return cached
    return readStorage(userId)[projectId] ?? []
  },
  setOpen: (userId, projectId, folderId, open) => {
    const key = `${userId ?? '__anonymous__'}:${projectId}`
    const current = get().getOpen(userId, projectId)
    const next = open
      ? current.includes(folderId)
        ? current
        : [...current, folderId]
      : current.filter((id) => id !== folderId)
    writeStorage(userId, { ...readStorage(userId), [projectId]: next })
    set({ openByKey: { ...get().openByKey, [key]: next } })
  },
  keepOnly: (userId, projectId, folderIds) => {
    const key = `${userId ?? '__anonymous__'}:${projectId}`
    const current = get().getOpen(userId, projectId)
    const next = current.filter((id) => folderIds.includes(id))
    if (next.length === current.length) return
    writeStorage(userId, { ...readStorage(userId), [projectId]: next })
    set({ openByKey: { ...get().openByKey, [key]: next } })
  },
  collapseAll: (userId, projectId) => {
    const key = `${userId ?? '__anonymous__'}:${projectId}`
    writeStorage(userId, { ...readStorage(userId), [projectId]: [] })
    set({ openByKey: { ...get().openByKey, [key]: [] } })
  },
}))

export function useFolderOpen(projectId: string, folderId: string): [boolean, (open: boolean) => void] {
  const userId = useAuthStore((s) => s.user?.id ?? null)
  const isOpen = useSidebarFoldersStore((s) => s.getOpen(userId, projectId).includes(folderId))
  const setOpen = useCallback(
    (open: boolean) => {
      useSidebarFoldersStore.getState().setOpen(userId, projectId, folderId, open)
    },
    [userId, projectId, folderId],
  )
  return [isOpen, setOpen]
}

export function useHasOpenFolders(projectId: string): boolean {
  const userId = useAuthStore((s) => s.user?.id ?? null)
  return useSidebarFoldersStore((s) => s.getOpen(userId, projectId).length > 0)
}
