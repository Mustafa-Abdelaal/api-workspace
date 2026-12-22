import { useCallback, useId, useMemo, useState, type ReactNode, type UIEvent } from 'react'
import { X } from 'lucide-react'
import { LargeBodyNotice, LARGE_BODY_THRESHOLD_BYTES, OPEN_ALL_LIMIT_BYTES } from '@/components/response/ResponseBodyView'
import { Checkbox } from '@/components/ui/checkbox'
import { compareBodies, markFor, marksInside, type BodySide } from '@/lib/compareResponses'
import { JsonMarksContext, MARK_NOTE_CLASS, MARKED_CLASS, type JsonMarks } from '@/lib/jsonMarks'
import { cn } from '@/lib/utils'
import { compareExecutionKey, useExecutionStore, type TabExecution } from '@/stores/executionStore'
import { useResponseViewState } from '@/stores/responseViewStateStore'
import type { ExecutionResponse } from '@/types/execution'
import { JsonTreeNode, type FoldMemory } from './JsonTreeNode'

type Answer = { response: ExecutionResponse } | { waiting: true } | { problem: string }

function answerOf(execution: TabExecution | undefined, over: boolean, replaced: ExecutionResponse | null): Answer {
  if (execution?.stopped) return { problem: 'Stopped' }
  if (execution?.status === 'error') return { problem: execution.error ?? 'Request failed' }
  if (execution?.status === 'success' && execution.response && execution.response !== replaced) return { response: execution.response }
  return over ? { problem: 'Not sent' } : { waiting: true }
}

function statusClass(status: number): string {
  if (status < 300) return 'text-green-700 dark:text-green-400'
  if (status < 400) return 'text-blue-700 dark:text-blue-400'
  if (status < 500) return 'text-yellow-700 dark:text-yellow-400'
  return 'text-red-700 dark:text-red-400'
}

/** Keeps a box's scroll position for the tab while its response stays the same. `mode` tells the positions apart:
 *  side by side each side scrolls, stacked the two scroll as one. */
function useKeptScroll(viewKey: string, response: ExecutionResponse | null, mode: 'compare' | 'compare-stacked') {
  const restore = useCallback(
    (el: HTMLElement | null) => {
      if (!el || !response) return
      const saved = useResponseViewState.getState().get(viewKey, response)
      if (saved?.scrollMode === mode) el.scrollTop = saved.scrollTop
    },
    [viewKey, response, mode],
  )
  const onScroll = useCallback(
    (e: UIEvent<HTMLElement>) => {
      if (response) useResponseViewState.getState().setScrollTop(viewKey, response, e.currentTarget.scrollTop, mode)
    },
    [viewKey, response, mode],
  )
  return { restore, onScroll }
}

interface BodyProps {
  response: ExecutionResponse
  side: BodySide | null
  values: boolean
  projectId: string
  environmentId: string | null
  /** Where this side's folded and opened rows are remembered. */
  viewKey: string
}

/** A side's body, held back behind the same opt-in as a single response when it is large. */
function AnswerBody(props: BodyProps) {
  const bytes = useMemo(() => new TextEncoder().encode(props.response.body).length, [props.response.body])
  const [askedFor, setAskedFor] = useState<ExecutionResponse | null>(null)
  if (bytes > LARGE_BODY_THRESHOLD_BYTES && askedFor !== props.response) {
    return <LargeBodyNotice bytes={bytes} onShow={() => setAskedFor(props.response)} />
  }
  return <Body {...props} openAll={bytes <= OPEN_ALL_LIMIT_BYTES} />
}

function Body({ response, side, values, projectId, environmentId, viewKey, openAll }: BodyProps & { openAll: boolean }) {
  const parsed = useMemo(() => side ?? compareBodies(response.body, response.body, { values: false, firstName: '', secondName: '' }).first, [side, response.body])
  const marks = useMemo<JsonMarks>(() => {
    const inside = marksInside(parsed, values)
    return { at: (path) => markFor(parsed, path, values), inside: (path) => inside.get(path) ?? 0 }
  }, [parsed, values])
  const foldMemory = useMemo<FoldMemory>(() => ({
    get: (path) => useResponseViewState.getState().get(viewKey, response)?.folds[path],
    set: (path, open) => useResponseViewState.getState().setFold(viewKey, response, path, open),
  }), [viewKey, response])

  return (
    <div className={cn('p-2', parsed.note && MARKED_CLASS)}>
      {parsed.note && <p className={MARK_NOTE_CLASS}>{parsed.note}</p>}
      {parsed.json ? (
        <JsonMarksContext.Provider value={marks}>
          <JsonTreeNode
            value={parsed.json}
            projectId={projectId}
            environmentId={environmentId}
            defaultOpenDepth={openAll ? Infinity : 2}
            foldMemory={foldMemory}
          />
        </JsonMarksContext.Provider>
      ) : (
        <pre className="font-mono text-xs whitespace-pre-wrap break-words">
          {parsed.segments
            ? parsed.segments.map((segment, i) =>
                segment.kind === 'same' ? (
                  <span key={i}>{segment.text}</span>
                ) : (
                  <mark key={i} className="bg-amber-500/20 text-foreground underline decoration-amber-600 dark:decoration-amber-400" title="differs">
                    <span className="sr-only select-none">differs: </span>
                    {segment.text}
                  </mark>
                ),
              )
            : response.body}
        </pre>
      )}
    </div>
  )
}

function Side({ name, viewKey, answer, statusNote, children }: { name: string; viewKey: string; answer: Answer; statusNote: string | null; children?: ReactNode }) {
  const response = 'response' in answer ? answer.response : null
  const { restore, onScroll } = useKeptScroll(viewKey, response, 'compare')
  return (
    <section ref={restore} onScroll={onScroll} aria-label={`Answer from ${name}`} className="min-w-0 border-b border-border/50 @2xl:border-b-0 @2xl:border-r @2xl:last:border-r-0 @2xl:overflow-auto">
      <h3
        className={cn('sticky top-0 z-10 flex items-center gap-1 h-8 px-3 text-xs font-medium bg-background border-b border-border/50', statusNote && 'border-b-2 border-b-amber-600 dark:border-b-amber-400')}
        title={statusNote ?? undefined}
      >
        <span className="truncate" title={name}>{name}</span>
        {response && (
          <>
            <span aria-hidden="true" className="text-muted-foreground">·</span>
            <span className={cn('font-mono', statusClass(response.status))}>{response.status}</span>
            <span className="ml-auto text-[10px] font-normal text-muted-foreground">{response.durationMs} ms</span>
          </>
        )}
        {statusNote && <span className="sr-only">{statusNote}</span>}
      </h3>
      {'waiting' in answer && <p className="p-3 text-xs text-muted-foreground">Sending…</p>}
      {'problem' in answer && <p className="p-3 text-xs text-red-700 dark:text-red-400 break-words">{answer.problem}</p>}
      {children}
    </section>
  )
}

/** The two answers of a comparison side by side (stacked when narrow), with what differs marked. */
export function CompareResponses({ tabId, projectId, actions, onClose }: {
  tabId: string
  projectId: string
  actions?: ReactNode
  onClose: () => void
}) {
  const comparison = useExecutionStore((s) => s.comparisons[tabId])
  const firstExecution = useExecutionStore((s) => s.tabs[tabId])
  const secondExecution = useExecutionStore((s) => s.tabs[compareExecutionKey(tabId)])
  const values = comparison?.values ?? false
  const setValues = (next: boolean) => useExecutionStore.getState().setCompareValues(tabId, next)
  const switchId = useId()

  const first = answerOf(firstExecution, false, comparison?.replaced ?? null)
  const second = answerOf(secondExecution, comparison?.secondState === 'done', null)
  const firstBody = 'response' in first ? first.response.body : null
  const secondBody = 'response' in second ? second.response.body : null
  const firstName = comparison?.first.name ?? ''
  const secondName = comparison?.second.name ?? ''
  const result = useMemo(
    () => (firstBody === null || secondBody === null ? null : compareBodies(firstBody, secondBody, { values, firstName, secondName })),
    [firstBody, secondBody, values, firstName, secondName],
  )
  // Stacked, the two answers scroll as one box; its position is kept against whichever answered.
  const firstResponse = 'response' in first ? first.response : null
  const secondKey = compareExecutionKey(tabId)
  const { restore: restoreStacked, onScroll: onStackedScroll } = useKeptScroll(
    firstResponse ? tabId : secondKey,
    firstResponse ?? ('response' in second ? second.response : null),
    'compare-stacked',
  )
  if (!comparison) return null

  const statusNote = 'response' in first && 'response' in second && first.response.status !== second.response.status
    ? `status ${first.response.status} → ${second.response.status}`
    : null
  // A different status is a difference too: two bodies of one shape with 200 and 500 are not "0".
  const total = result ? result.count + (statusNote ? 1 : 0) : null
  const count = total === null ? null : `${total} ${values ? '' : 'shape '}difference${total === 1 ? '' : 's'}`

  return (
    <div className="@container flex flex-col h-full min-h-0">
      <div className="flex items-center gap-3 h-9 px-3 border-b border-border/50 shrink-0">
        <span role="status" className="text-xs font-medium truncate">{count}</span>
        <div className="flex items-center gap-1.5">
          <Checkbox aria-labelledby={switchId} checked={values} onCheckedChange={(checked) => setValues(checked === true)} />
          <span id={switchId} className="text-xs text-muted-foreground cursor-pointer whitespace-nowrap" onClick={() => setValues(!values)}>
            Also mark values
          </span>
        </div>
        <div className="ml-auto flex items-center gap-1">
          <button
            type="button"
            className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted rounded-sm"
            onClick={onClose}
            aria-label="Close comparison"
            title="Close comparison"
          >
            <X size={13} aria-hidden="true" />
          </button>
          {actions}
        </div>
      </div>
      <div ref={restoreStacked} onScroll={onStackedScroll} data-testid="compare-answers" className="flex-1 min-h-0 overflow-auto grid grid-cols-1 content-start @2xl:grid-cols-2 @2xl:content-stretch @2xl:overflow-hidden @2xl:grid-rows-1">
        <Side name={firstName} viewKey={tabId} answer={first} statusNote={statusNote}>
          {'response' in first && <AnswerBody response={first.response} side={result?.first ?? null} values={values} projectId={projectId} environmentId={comparison.first.id} viewKey={tabId} />}
        </Side>
        <Side name={secondName} viewKey={secondKey} answer={second} statusNote={statusNote}>
          {'response' in second && <AnswerBody response={second.response} side={result?.second ?? null} values={values} projectId={projectId} environmentId={comparison.second.id} viewKey={secondKey} />}
        </Side>
      </div>
    </div>
  )
}
