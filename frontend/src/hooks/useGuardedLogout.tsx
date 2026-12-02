import { useState, type RefObject } from 'react'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogAction,
  AlertDialogCancel,
} from '@/components/ui/alert-dialog'
import { useLogout } from '@/features/auth/queries/useAuthMutations'
import { useUIStore } from '@/lib/store'
import { playEffect } from '@/lib/sakuga'
import { countUnsavedWorkflowTabs } from './useLeavePageGuard'

/**
 * Wraps useLogout() with the same "don't silently discard unsaved endpoint edits"
 * guard the tab-close flow has (2026-08-30 harden pass) — clearSessionOnLogout()
 * clears every open tab regardless of saveStatus, and previously ran unconditionally
 * the moment Log out was clicked, with no warning. Used by every Log out button
 * (TopBar, Profile, Admin Users) so none of them can bypass this.
 * Unsaved endpoint edits are kept for the next sign-in (UX-restore-tabs-after-reload), so only
 * unsaved Workflow tabs, whose edits are still lost, ask first.
 *
 * `anchorRef` is where the sign-out anime effect bursts (the account menu's button); without
 * one it bursts from the middle of the window.
 */
export function useGuardedLogout(anchorRef?: RefObject<Element | null>) {
  const { mutate: logoutMutate, isPending } = useLogout()
  const saveStatus = useUIStore((s) => s.saveStatus)
  const openTabs = useUIStore((s) => s.openTabs)
  const [confirmOpen, setConfirmOpen] = useState(false)

  const unsavedCount = countUnsavedWorkflowTabs(openTabs, saveStatus)

  // The effect is fire and forget: it never waits for the server and never blocks the sign-out, and
  // it keeps playing over the login page the app navigates to.
  function signOut() {
    void playEffect(anchorRef?.current ?? { x: window.innerWidth / 2, y: window.innerHeight / 2 }, 'sign-out')
    logoutMutate()
  }

  function logout() {
    if (unsavedCount > 0) {
      setConfirmOpen(true)
      return
    }
    signOut()
  }

  const dialog = (
    <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Unsaved changes</AlertDialogTitle>
          <AlertDialogDescription>
            {unsavedCount === 1
              ? '1 open Workflow tab has unsaved changes. Workflow edits will be lost.'
              : `${unsavedCount} open Workflow tabs have unsaved changes. Workflow edits will be lost.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => setConfirmOpen(false)}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            onClick={() => { setConfirmOpen(false); signOut() }}
          >
            Discard and log out
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )

  return { logout, isPending, dialog }
}
