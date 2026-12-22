import { useCallback, useState } from 'react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { useEnvironmentList } from '@/features/variables/queries/useEnvironments'
import { cancelExecution } from '@/hooks/useExecuteRequest'
import { useGoverningEnvironment } from '@/hooks/useGoverningEnvironment'
import type { useProductionRunGuard } from '@/hooks/useProductionRunGuard'
import { isProductionLikeEnvironment } from '@/lib/environmentName'
import { useUIStore } from '@/lib/store'
import { compareExecutionKey, useExecutionStore } from '@/stores/executionStore'

/** Methods that only read: sending one to a second environment asks nothing. */
const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

export interface CompareTarget {
  id: string
  name: string
}

interface UseCompareSendOptions {
  tabId: string
  projectId: string
  /** The tab's own Send, to the selected environment. */
  execute: () => void
  guard: ReturnType<typeof useProductionRunGuard>['guard']
}

/**
 * "Also send to": sends the tab's request to the selected environment and to a second one. A write asks
 * first, naming both; then Production asks as it always does. Cancelling either sends neither. The second
 * Send itself is made by `CompareSender`, once the comparison is in the execution store.
 */
export function useCompareSend({ tabId, projectId, execute, guard }: UseCompareSendOptions) {
  const { data: environments = [] } = useEnvironmentList(projectId)
  const { environment: selected } = useGoverningEnvironment(projectId)
  const remembered = useUIStore((s) => s.compareEnvironments[projectId])
  const [question, setQuestion] = useState<{ method: string; first: string; second: string; proceed: () => void } | null>(null)

  const comparison = useExecutionStore((s) => s.comparisons[tabId])
  const secondStatus = useExecutionStore((s) => s.tabs[compareExecutionKey(tabId)]?.status)
  const secondBusy = !!comparison && (comparison.secondState !== 'done' && secondStatus !== 'success' && secondStatus !== 'error')

  /** Stops the second Send, whether it is queued or on its way. */
  const cancelSecond = useCallback(() => {
    cancelExecution(compareExecutionKey(tabId))
    useExecutionStore.getState().setSecondState(tabId, 'done')
  }, [tabId])

  /** A plain Send is single: the old comparison goes. */
  const dropComparison = useCallback(() => {
    cancelExecution(compareExecutionKey(tabId))
    useExecutionStore.getState().clearComparison(tabId)
  }, [tabId])

  const sendBoth = useCallback(
    (target: CompareTarget) => {
      const method = (useUIStore.getState().requestDrafts[tabId]?.method ?? 'GET').toUpperCase()
      const first = { id: selected?.id ?? null, name: selected?.name ?? 'No environment' }
      const send = () => {
        const production = [first.name, target.name].find(isProductionLikeEnvironment) ?? null
        guard(
          { kind: 'send', method },
          () => {
            useUIStore.getState().setCompareEnvironment(projectId, target.id)
            useExecutionStore.getState().startComparison(tabId, first, { id: target.id, name: target.name })
            execute()
          },
          { environmentName: production },
        )
      }
      if (READ_METHODS.has(method)) send()
      else setQuestion({ method, first: first.name, second: target.name, proceed: send })
    },
    [tabId, projectId, selected, execute, guard],
  )

  // Every environment but the selected one, the one used last first.
  const targets: CompareTarget[] = environments
    .filter((e) => e.id !== selected?.id)
    .sort((a, b) => Number(b.id === remembered) - Number(a.id === remembered))
    .map((e) => ({ id: e.id, name: e.name }))

  const dialog = (
    <AlertDialog open={question !== null} onOpenChange={(open) => { if (!open) setQuestion(null) }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{`Send ${question?.method ?? ''} to both environments?`}</AlertDialogTitle>
          <AlertDialogDescription>
            {question && `This ${question.method} request can change data in “${question.first}” and in “${question.second}”.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => setQuestion(null)}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => {
              setQuestion(null)
              question?.proceed()
            }}
          >
            Send to both
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )

  return { targets, comparison, secondBusy, sendBoth, cancelSecond, dropComparison, dialog }
}
