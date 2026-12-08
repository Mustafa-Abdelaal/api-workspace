import { useState } from 'react'
import { Check, ChevronRight, CircleDashed, EqualNot, ListChecks, Minus, RotateCw, Square, X, type LucideIcon } from 'lucide-react'
import { MethodBadge } from '@/components/MethodBadge'
import { Button } from '@/components/ui/button'
import { useFolderCheck } from '@/hooks/useFolderCheck'
import type { FolderCheckOutcome, FolderCheckResult } from '@/lib/folderCheck'
import { useUIStore, type WorkspaceTab } from '@/lib/store'
import { cn } from '@/lib/utils'

const OUTCOME_ICONS: Record<FolderCheckOutcome['kind'], { Icon: LucideIcon; label: string; className: string }> = {
  failed: { Icon: X, label: 'Failed', className: 'text-red-700 dark:text-red-400' },
  drift: { Icon: EqualNot, label: "Doesn't match contract", className: 'text-amber-700 dark:text-amber-400' },
  skipped: { Icon: Minus, label: 'Skipped', className: 'text-muted-foreground' },
  passed: { Icon: Check, label: 'Passed', className: 'text-green-700 dark:text-green-400' },
  unchecked: { Icon: CircleDashed, label: 'Not checked', className: 'text-muted-foreground' },
}

/** Problems are listed in this order, above the folded groups. */
const PROBLEM_ORDER = ['failed', 'drift', 'skipped'] as const

function detailOf(outcome: FolderCheckOutcome): string {
  if (outcome.kind === 'failed') return outcome.status === 0 ? 'no response' : String(outcome.status)
  if (outcome.kind === 'drift') return outcome.detail
  if (outcome.kind === 'skipped') return `skipped: ${outcome.reason}`
  return ''
}

function ResultRow({ result, onOpen }: { result: FolderCheckResult; onOpen: (endpointId: string) => void }) {
  const { Icon, label, className } = OUTCOME_ICONS[result.outcome.kind]
  const detail = detailOf(result.outcome)
  return (
    <li>
      <button
        type="button"
        className="flex w-full min-h-7 items-start gap-2 rounded-sm px-2 py-1 text-left text-xs outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring"
        onClick={() => onOpen(result.endpointId)}
      >
        <Icon size={13} className={cn('mt-0.5 shrink-0', className)} role="img" aria-label={label} />
        <MethodBadge method={result.method} className="mt-0.5 w-auto shrink-0" />
        <span className="min-w-0 break-all font-mono">{result.path}</span>
        {detail && <span className={cn('min-w-0 break-words', className)}>{detail}</span>}
      </button>
    </li>
  )
}

function FoldedGroup({ title, results, onOpen }: { title: string; results: FolderCheckResult[]; onOpen: (endpointId: string) => void }) {
  const [open, setOpen] = useState(false)
  if (results.length === 0) return null
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        className="flex h-7 w-full items-center gap-2 rounded-sm px-2 text-xs text-muted-foreground outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring"
        onClick={() => setOpen((v) => !v)}
      >
        <ChevronRight size={13} className={cn('shrink-0 transition-transform', open && 'rotate-90')} />
        {results.length} {title}
      </button>
      {open && (
        <ul className="pl-4">
          {results.map((result) => <ResultRow key={result.endpointId} result={result} onOpen={onOpen} />)}
        </ul>
      )}
    </div>
  )
}

/** The results of **Check folder**: counts, the problems, then what passed and what had no contract. */
export function FolderCheckTab({ tab }: { tab: WorkspaceTab }) {
  const { run, folderName, loadFailed, runAgain, stop } = useFolderCheck(tab.id, tab.projectId, tab.folderId ?? '')
  const openTab = useUIStore((s) => s.openTab)
  const name = folderName ?? tab.label ?? ''

  const results = run?.results ?? []
  const of = (kind: FolderCheckOutcome['kind']) => results.filter((r) => r.outcome.kind === kind)
  const problems = PROBLEM_ORDER.flatMap(of)
  const passed = of('passed')
  const failedCount = of('failed').length
  const driftCount = of('drift').length
  const skippedCount = of('skipped').length
  const isBusy = !loadFailed && (!run || run.status === 'requested' || run.status === 'running')

  const summary = [
    `${passed.length} passed`,
    `${failedCount} failed`,
    `${driftCount} ${driftCount === 1 ? "doesn't" : "don't"} match contract`,
    ...(skippedCount > 0 ? [`${skippedCount} skipped`] : []),
  ].join(' · ')

  function openEndpoint(endpointId: string) {
    openTab({ type: 'endpoint', id: endpointId, endpointId, projectId: tab.projectId })
  }

  return (
    <section aria-label={`Check of ${name}`} className="flex flex-1 flex-col overflow-hidden">
      <header className="flex min-h-9 flex-wrap items-center gap-2 border-b border-border px-3 py-1">
        <ListChecks size={13} className="shrink-0 text-muted-foreground" />
        <h2 className="min-w-0 truncate text-xs font-medium">{name}</h2>
        {run?.environmentName && <span className="truncate text-xs text-muted-foreground">{run.environmentName}</span>}
        <div className="ml-auto flex items-center gap-2">
          {run?.status === 'running' && (
            <span className="text-xs text-muted-foreground tabular-nums">{results.length} / {run.total}</span>
          )}
          {run?.status === 'stopped' && <span className="text-xs text-muted-foreground">Stopped</span>}
          {isBusy ? (
            <Button variant="outline" size="sm" onClick={stop} disabled={run?.status !== 'running'}>
              <Square size={12} />
              Stop
            </Button>
          ) : (
            <Button variant="outline" size="sm" onClick={runAgain}>
              <RotateCw size={12} />
              Run again
            </Button>
          )}
        </div>
      </header>
      <div className="flex-1 overflow-auto p-2">
        {loadFailed ? (
          <p role="alert" className="px-2 text-xs text-red-700 dark:text-red-400">Couldn’t load the project</p>
        ) : run && run.status !== 'requested' && run.total === 0 ? (
          <p className="px-2 text-xs text-muted-foreground">No GET endpoints</p>
        ) : (
          <>
            {/* Empty until the run starts: zeros would read as a result. The live region stays mounted. */}
            <p role="status" className="px-2 pb-2 text-xs font-medium">{run && run.status !== 'requested' && summary}</p>
            {problems.length > 0 && (
              <ul aria-label="Problems">
                {problems.map((result) => <ResultRow key={result.endpointId} result={result} onOpen={openEndpoint} />)}
              </ul>
            )}
            <FoldedGroup title="passed" results={passed} onOpen={openEndpoint} />
            <FoldedGroup title="not checked" results={of('unchecked')} onOpen={openEndpoint} />
          </>
        )}
      </div>
    </section>
  )
}
