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
import { countUnsavedSecretDraftTabs, useUIStore } from '@/lib/store'
import { playEffect } from '@/lib/sakuga'
import { countUnsavedWorkflowTabs } from './useLeavePageGuard'

/**
 * Wraps useLogout() with the same "don't silently discard unsaved endpoint edits"
 * guard the tab-close flow has (2026-08-30 harden pass) — clearSessionOnLogout()
 * clears every open tab regardless of saveStatus, and previously ran unconditionally
 * the moment Log out was clicked, with no warning. Used by every Log out button
 * (TopBar, Profile, Admin Users) so none of them can bypass this.
 * Unsaved endpoint edits are kept for the next sign-in (UX-restore-tabs-after-reload), so only
 * unsaved Workflow tabs, whose edits are still lost, ask first — and an unsaved endpoint draft
 * holding a secret the person typed, because the kept copy never holds a secret and comes back blank
 * (UX-warn-unsaved-secret-drafts).
 *
 * `anchorRef` is where the sign-out anime effect bursts (the account menu's button); without
 * one it bursts from the middle of the window.
 */
export function useGuardedLogout(anchorRef?: RefObject<Element | null>) {
  const { mutate: logoutMutate, isPending } = useLogout()
  const [confirmOpen, setConfirmOpen] = useState(false)
  // Counted when Log out is clicked, so the dialog keeps the numbers it opened with.
  const [counts, setCounts] = useState({ workflows: 0, secrets: 0 })

  // The effect is fire and forget: it never waits for the server and never blocks the sign-out, and
  // it keeps playing over the login page the app navigates to.
  function signOut() {
    void playEffect(anchorRef?.current ?? { x: window.innerWidth / 2, y: window.innerHeight / 2 }, 'sign-out')
    logoutMutate()
  }

  function logout() {
    const { openTabs, saveStatus } = useUIStore.getState()
    const next = { workflows: countUnsavedWorkflowTabs(openTabs, saveStatus), secrets: countUnsavedSecretDraftTabs() }
    if (next.workflows > 0 || next.secrets > 0) {
      setCounts(next)
      setConfirmOpen(true)
      return
    }
    signOut()
  }

  const workflowText = counts.workflows === 1
    ? '1 open Workflow tab has unsaved changes. Workflow edits will be lost.'
    : `${counts.workflows} open Workflow tabs have unsaved changes. Workflow edits will be lost.`
  const secretText = counts.secrets === 1
    ? '1 endpoint tab has an unsaved secret you typed. It will be blank when you sign in again.'
    : `${counts.secrets} endpoint tabs have unsaved secrets you typed. They will be blank when you sign in again.`

  const dialog = (
    <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Unsaved changes</AlertDialogTitle>
          <AlertDialogDescription>
            {counts.workflows > 0 && <span className="block">{workflowText}</span>}
            {counts.secrets > 0 && <span className="block">{secretText}</span>}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => setConfirmOpen(false)}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            onClick={() => { setConfirmOpen(false); signOut() }}
          >
            {counts.workflows > 0 ? 'Discard and log out' : 'Log out anyway'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )

  return { logout, isPending, dialog }
}
