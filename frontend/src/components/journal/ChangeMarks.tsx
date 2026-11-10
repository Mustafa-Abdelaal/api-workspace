import { useRef } from 'react'
import { Lock, Undo2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useBaselineName } from './HistoryChangesContext'
import type { RequestChangeLine } from '@/lib/requestChanges'

/** Classes for a table row that differs from the recording: a slim amber edge in the margin, which never
 *  moves the row. The row needs `relative` and `group/mark`. */
export const CHANGED_ROW_CLASS =
  'relative before:absolute before:inset-y-0.5 before:-left-1.5 before:w-0.5 before:rounded before:bg-amber-700 dark:before:bg-amber-400'

const SHOWN_VALUE_LENGTH = 40

function shown(value: string | null): string {
  if (value === null || value === '') return '(empty)'
  return value.length > SHOWN_VALUE_LENGTH ? `${value.slice(0, SHOWN_VALUE_LENGTH - 1)}…` : value
}

/**
 * What the row had in the recording, beside what it holds now: the old value struck through. A hidden value
 * is never printed: a lock stands in for it. An added row has no old value and shows nothing here (its
 * edge says it is new). Screen readers hear what changed; sighted users see the strike and the edge.
 */
export function ChangedValue({ line }: { line: RequestChangeLine }) {
  const baseline = useBaselineName()
  if (line.kind === 'added') {
    return <span className="sr-only">Not in {baseline}</span>
  }
  if (line.hidden !== null) {
    return (
      <span className="shrink-0 inline-flex items-center text-muted-foreground" title="Hidden in History">
        <Lock size={11} aria-hidden="true" />
        <span className="sr-only">Changed from {baseline}; the old value is hidden</span>
      </span>
    )
  }
  return (
    <>
      <span
        aria-hidden="true"
        title={line.from ?? ''}
        className="shrink-0 max-w-[40%] truncate font-mono text-xs text-muted-foreground line-through decoration-destructive/70"
      >
        {shown(line.from)}
      </span>
      <span className="sr-only">Changed from {baseline}, was {shown(line.from)}</span>
    </>
  )
}

/** The revert control of one marked row: shown on hover and when the row has focus, always in the tab order. */
export function RevertButton({ label, onClick, always = false }: { label: string; onClick: () => void; always?: boolean }) {
  const baseline = useBaselineName()
  return (
    <button
      type="button"
      onClick={(event) => {
        // The control may go with the change it reverts: focus stays in the row (its own field), not on the page.
        const row = event.currentTarget.closest('.group\\/mark')
        row?.querySelector<HTMLElement>('input:not([type="checkbox"]), [role="combobox"], textarea')?.focus()
        onClick()
      }}
      aria-label={label}
      title={`Back to the value in ${baseline}`}
      className={cn(
        'h-6 w-6 shrink-0 inline-flex items-center justify-center rounded text-muted-foreground transition-opacity hover:bg-muted hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        !always && 'opacity-0 group-hover/mark:opacity-100 group-focus-within/mark:opacity-100',
      )}
    >
      <Undo2 size={12} aria-hidden="true" />
    </button>
  )
}

const FIELD = 'input:not([type="checkbox"]), textarea, [role="combobox"]'

/** The ghost row's restore control goes with the row (its restored copy appears among the real ones), so focus
 *  moves first to a neighbour that stays: the field of the row above, else the editor's button below (Add). */
function focusNeighbour(ghost: Element | null | undefined) {
  if (!ghost) return
  const above = ghost.previousElementSibling?.querySelector<HTMLElement>(FIELD)
  if (above) { above.focus(); return }
  for (let next = ghost.nextElementSibling; next; next = next.nextElementSibling) {
    if (next.tagName === 'BUTTON') { (next as HTMLElement).focus(); return }
  }
}

/** A row the user took out of the request (or turned off) that the recording had: the key and value struck
 *  through and dimmed, with a restore control that is always visible so it is not missed. */
export function GhostRow({ line, onRestore }: { line: RequestChangeLine; onRestore: () => void }) {
  const baseline = useBaselineName()
  const root = useRef<HTMLDivElement>(null)
  return (
    <div ref={root} className={cn('group/mark flex items-center gap-2 min-w-0 opacity-70', CHANGED_ROW_CLASS)}>
      <span className="w-4 shrink-0" />
      <span className="flex-1 min-w-0 truncate font-mono text-xs text-muted-foreground line-through decoration-destructive/70" title={line.key}>{line.key}</span>
      <span className="flex-1 min-w-0 flex items-center gap-1 font-mono text-xs text-muted-foreground">
        {line.hidden !== null ? (
          <span className="inline-flex items-center gap-1" title="Hidden in History"><Lock size={11} aria-hidden="true" />hidden</span>
        ) : (
          <span className="truncate line-through decoration-destructive/70" title={line.from ?? ''}>{shown(line.from)}</span>
        )}
      </span>
      <span className="sr-only">Was in {baseline}, now removed{line.hidden === null ? `: ${shown(line.from)}` : ''}</span>
      <RevertButton label={`Restore ${line.key}`} onClick={() => { focusNeighbour(root.current); onRestore() }} always />
    </div>
  )
}

/** A 6px amber dot after a sub-tab's label: that section differs from the baseline. */
export function ChangedDot({ className }: { className?: string }) {
  const baseline = useBaselineName()
  return (
    <>
      <span aria-hidden="true" className={cn('size-1.5 shrink-0 rounded-full bg-amber-700 dark:bg-amber-400', className)} />
      <span className="sr-only">, changed from {baseline}</span>
    </>
  )
}

/** For a body row whose grid has no room beside the value: a slim line under the row with the revert
 *  control and the old value struck through. Nothing for an added row (its edge says it is new). */
export function ChangedValueLine({ line, label, onRevert }: { line: RequestChangeLine; label: string; onRevert: () => void }) {
  if (line.kind === 'added') return null
  return (
    <div className="flex items-center gap-1 min-w-0 pl-7 pr-2 pb-0.5">
      <RevertButton label={label} onClick={onRevert} always />
      <ChangedValue line={line} />
    </div>
  )
}
