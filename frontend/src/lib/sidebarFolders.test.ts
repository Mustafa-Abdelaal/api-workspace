import { describe, expect, it } from 'vitest'
import { useSidebarFoldersStore } from './sidebarFolders'

const USER_A = 'user-a'
const USER_B = 'user-b'
const PROJECT_1 = 'proj-1'
const PROJECT_2 = 'proj-2'
const STORAGE = (userId: string) => `postboy:open-folders:${userId}`

function reset() {
  useSidebarFoldersStore.setState({ openByKey: {} })
  localStorage.clear()
}

describe('sidebarFolders store', () => {
  it('saves per user and project', () => {
    reset()
    useSidebarFoldersStore.getState().setOpen(USER_A, PROJECT_1, 'folder-1', true)

    expect(useSidebarFoldersStore.getState().getOpen(USER_A, PROJECT_1)).toContain('folder-1')
    // Another project reads nothing.
    expect(useSidebarFoldersStore.getState().getOpen(USER_A, PROJECT_2)).toEqual([])
    // Another user reads nothing.
    expect(useSidebarFoldersStore.getState().getOpen(USER_B, PROJECT_1)).toEqual([])

    const raw = JSON.parse(localStorage.getItem(STORAGE(USER_A))!)
    expect(raw[PROJECT_1]).toEqual(['folder-1'])
    expect(raw[PROJECT_2]).toBeUndefined()
  })

  it('survives bad storage — invalid JSON reads as nothing open, no throw', () => {
    reset()
    localStorage.setItem(STORAGE(USER_A), '{not json')
    expect(() => useSidebarFoldersStore.getState().getOpen(USER_A, PROJECT_1)).not.toThrow()
    expect(useSidebarFoldersStore.getState().getOpen(USER_A, PROJECT_1)).toEqual([])
  })

  it('keepOnly removes an unknown id from storage and keeps a known one', () => {
    reset()
    useSidebarFoldersStore.getState().setOpen(USER_A, PROJECT_1, 'folder-1', true)
    useSidebarFoldersStore.getState().setOpen(USER_A, PROJECT_1, 'folder-2', true)
    expect(useSidebarFoldersStore.getState().getOpen(USER_A, PROJECT_1)).toEqual(['folder-1', 'folder-2'])

    useSidebarFoldersStore.getState().keepOnly(USER_A, PROJECT_1, ['folder-1', 'folder-9'])
    expect(useSidebarFoldersStore.getState().getOpen(USER_A, PROJECT_1)).toEqual(['folder-1'])

    const raw = JSON.parse(localStorage.getItem(STORAGE(USER_A))!)
    expect(raw[PROJECT_1]).toEqual(['folder-1'])
  })

  it('collapseAll empties the stored list', () => {
    reset()
    useSidebarFoldersStore.getState().setOpen(USER_A, PROJECT_1, 'folder-1', true)
    expect(useSidebarFoldersStore.getState().getOpen(USER_A, PROJECT_1)).toEqual(['folder-1'])

    useSidebarFoldersStore.getState().collapseAll(USER_A, PROJECT_1)
    expect(useSidebarFoldersStore.getState().getOpen(USER_A, PROJECT_1)).toEqual([])

    const raw = JSON.parse(localStorage.getItem(STORAGE(USER_A))!)
    expect(raw[PROJECT_1]).toEqual([])
  })
})
