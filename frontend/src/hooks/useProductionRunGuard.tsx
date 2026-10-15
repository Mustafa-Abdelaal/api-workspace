import { useCallback, useState } from 'react'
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
import { useGoverningEnvironment } from '@/hooks/useGoverningEnvironment'
import { isProductionLikeEnvironment } from '@/lib/environmentName'
import { useUIStore } from '@/lib/store'

/** Methods that only read — a Send with one of these never asks, so reads stay one keystroke. */
const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

export type ProductionGuardedAction = { kind: 'send'; method: string } | { kind: 'run' }

interface PendingAction {
  action: ProductionGuardedAction
  environmentName: string
  proceed: () => void
}

/**
 * Asks once per login session before a write Send (any method but GET/HEAD/OPTIONS) or any
 * Workflow Run fires at a production-like environment — the one that governs `projectId`,
 * named by the same rule as the environment picker's PROD tag (UX-env-prod-send-unguarded,
 * decided 2026-10-15). After one confirmation nothing asks again until the user logs out or
 * logs in again (`productionRunConfirmed` in the UI store; in memory only, so a reload asks
 * again — the safe side). Every caller (the Send button,
 * Ctrl/Cmd+Enter, Send from Edit as cURL, the Scratchpad, a Workflow step's Send, Run, re-run
 * failed steps and the Run shortcut) passes its action through `guard`, and renders `dialog`.
 */
export function useProductionRunGuard(projectId: string | null) {
  const { environment } = useGoverningEnvironment(projectId)
  const confirmProductionRun = useUIStore((s) => s.confirmProductionRun)
  const [pending, setPending] = useState<PendingAction | null>(null)
  const productionName = environment && isProductionLikeEnvironment(environment.name) ? environment.name : null

  const guard = useCallback(
    (action: ProductionGuardedAction, proceed: () => void) => {
      const isRead = action.kind === 'send' && READ_METHODS.has(action.method.toUpperCase())
      if (productionName === null || isRead || useUIStore.getState().productionRunConfirmed) {
        proceed()
        return
      }
      setPending({ action, environmentName: productionName, proceed })
    },
    [productionName],
  )

  const isSend = pending?.action.kind === 'send'
  const dialog = (
    <AlertDialog open={pending !== null} onOpenChange={(open) => { if (!open) setPending(null) }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{isSend ? 'Send to a production environment?' : 'Run on a production environment?'}</AlertDialogTitle>
          <AlertDialogDescription>
            {pending && (
              <>
                {`“${pending.environmentName}” looks like production. `}
                {pending.action.kind === 'send'
                  ? `This ${pending.action.method.toUpperCase()} request can change real data there.`
                  : 'This workflow sends every step’s requests there and can change real data.'}
                {' You’re asked once per login: after you confirm, Send and Run go straight through until you log out or reload.'}
              </>
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => setPending(null)}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            onClick={() => {
              if (!pending) return
              confirmProductionRun()
              setPending(null)
              pending.proceed()
            }}
          >
            {isSend ? 'Send to production' : 'Run on production'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )

  return { guard, dialog }
}
