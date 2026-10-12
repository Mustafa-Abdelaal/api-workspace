import { Fragment, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { cn } from '@/lib/utils'
import { useUIStore, type FieldColumn, type FieldColumnSide } from '@/lib/store'
import {
  FIELD_COLUMN_BOUNDS,
  FIELD_COLUMN_VARIABLE,
  FIELD_DETAILS_HEADER,
  FIELD_ROW_GRID,
  fieldColumnTrack,
} from './fieldFormUtils'

const KEY_STEP = 16

function tableRoots(side: FieldColumnSide): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>(`[data-field-columns="${side}"]`))
}

function clampWidth(column: FieldColumn, px: number): number {
  const { min, max } = FIELD_COLUMN_BOUNDS[column]
  return Math.round(Math.min(max, Math.max(min, px)))
}

/** The width that shows every cell of `column` on one line, across every table on `side`: each row
 *  is its own grid, so setting the track to `max-content` makes each cell report its own content
 *  width for one synchronous layout, then the track goes back to what it was. */
function fitWidth(side: FieldColumnSide, column: FieldColumn): number | null {
  const roots = tableRoots(side)
  const variable = FIELD_COLUMN_VARIABLE[column]
  const previous = roots.map((root) => root.style.getPropertyValue(variable))
  roots.forEach((root) => root.style.setProperty(variable, 'max-content'))
  let widest = 0
  roots.forEach((root) => {
    root.querySelectorAll<HTMLElement>(`[data-field-col="${column}"]`).forEach((cell) => {
      widest = Math.max(widest, cell.getBoundingClientRect().width)
    })
  })
  roots.forEach((root, i) => {
    if (previous[i]) root.style.setProperty(variable, previous[i])
    else root.style.removeProperty(variable)
  })
  return widest > 0 ? clampWidth(column, Math.ceil(widest) + 2) : null
}

interface ColumnResizerProps {
  side: FieldColumnSide
  column: FieldColumn
  label: string
}

/** A window-splitter on a column's right edge: drag, arrow keys (Shift for bigger steps), double-click
 *  or Enter to fit the longest value, Home to go back to the default width. */
function ColumnResizer({ side, column, label }: ColumnResizerProps) {
  const width = useUIStore((s) => s.fieldColumnWidths[side][column])
  const setWidth = useUIStore((s) => s.setFieldColumnWidth)
  const handleRef = useRef<HTMLDivElement>(null)
  const drag = useRef<{ startX: number; startWidth: number; width: number } | null>(null)
  // The default track's rendered width, read when the handle is focused or hovered, so the
  // separator always has a value to announce.
  const [measured, setMeasured] = useState<number | undefined>(undefined)
  const { min, max } = FIELD_COLUMN_BOUNDS[column]

  /** The column's rendered width — the header cell this handle sits in spans exactly one track. */
  function renderedWidth(): number {
    return Math.round(handleRef.current?.parentElement?.getBoundingClientRect().width ?? min)
  }

  /** Where a drag or key step starts: what is on screen, which is less than the saved width when the
   *  table's width cap is holding the column back. */
  function currentWidth(): number {
    const rendered = renderedWidth()
    if (width === undefined) return rendered
    return rendered > 0 ? Math.min(width, rendered) : width
  }

  function measureDefault() {
    if (width === undefined) setMeasured(renderedWidth())
  }

  function fit() {
    const fitted = fitWidth(side, column)
    if (fitted !== null) setWidth(side, column, fitted)
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    const startWidth = currentWidth()
    drag.current = { startX: event.clientX, startWidth, width: startWidth }
  }

  // While dragging, the track is set straight on each table root — re-rendering every row of a large
  // tree on each pointer move stutters — and the width is committed to the store on release.
  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!drag.current) return
    const next = clampWidth(column, drag.current.startWidth + event.clientX - drag.current.startX)
    drag.current.width = next
    tableRoots(side).forEach((root) => root.style.setProperty(FIELD_COLUMN_VARIABLE[column], fieldColumnTrack(column, next)))
  }

  function handlePointerUp(event: PointerEvent<HTMLDivElement>) {
    if (!drag.current) return
    const { width: next, startWidth } = drag.current
    drag.current = null
    event.currentTarget.releasePointerCapture(event.pointerId)
    if (next !== startWidth) {
      setWidth(side, column, next)
      return
    }
    // No net change: React won't re-render, so take back what the moves wrote on the roots.
    tableRoots(side).forEach((root) => {
      if (width === undefined) root.style.removeProperty(FIELD_COLUMN_VARIABLE[column])
      else root.style.setProperty(FIELD_COLUMN_VARIABLE[column], fieldColumnTrack(column, width))
    })
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.shiftKey ? KEY_STEP * 4 : KEY_STEP
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault()
      setWidth(side, column, clampWidth(column, currentWidth() + (event.key === 'ArrowRight' ? step : -step)))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      fit()
    } else if (event.key === 'Home') {
      event.preventDefault()
      setWidth(side, column, null)
      // Re-read the default track once it has laid out, so the separator keeps a value.
      requestAnimationFrame(() => setMeasured(renderedWidth()))
    }
  }

  return (
    <div
      ref={handleRef}
      role="separator"
      aria-orientation="vertical"
      aria-label={`Resize ${label} column`}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={width ?? measured}
      aria-valuetext={width === undefined ? 'Default width' : `${width} pixels`}
      tabIndex={0}
      onFocus={measureDefault}
      onPointerEnter={measureDefault}
      title="Drag to resize · Double-click to fit the longest value"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onDoubleClick={fit}
      onKeyDown={handleKeyDown}
      // Centred in the 8px column gap; the visible hairline is the ::before.
      className={cn(
        'absolute inset-y-0 -right-[9px] z-10 w-2.5 cursor-col-resize touch-none select-none outline-none @max-[48rem]:hidden',
        'before:absolute before:inset-y-1 before:left-1/2 before:w-px before:-translate-x-1/2 before:rounded-full before:bg-border before:transition-[width,background-color]',
        'hover:before:w-0.5 hover:before:bg-primary focus-visible:before:inset-y-0 focus-visible:before:w-0.5 focus-visible:before:bg-primary active:before:w-0.5 active:before:bg-primary',
      )}
    />
  )
}

interface FieldColumnHeadersProps {
  side: FieldColumnSide
  /** Label over the details column — "Details" in field tables, "Default" in the inherited list. */
  detailsLabel?: string
}

/** The header row every contract field table shares, with resizable Field and Type columns. It sticks
 *  to the top of the scroll area so a long Resource keeps its column labels and handles in reach; its
 *  fill is the page background unless the host surface sets `--field-header-bg` (a dialog's popover). */
export function FieldColumnHeaders({ side, detailsLabel = 'Details' }: FieldColumnHeadersProps) {
  return (
    <div
      role="row"
      className={cn(
        FIELD_ROW_GRID,
        'sticky top-0 z-20 h-6 px-2 bg-(--field-header-bg,var(--background)) text-[11px] font-medium text-muted-foreground border-b border-border/50 mb-0.5',
      )}
    >
      {/* Named explicitly: the resize handle inside would otherwise join the header's name. */}
      <span role="columnheader" aria-label="Field" className="relative flex items-center self-stretch">
        Field
        <ColumnResizer side={side} column="name" label="Field" />
      </span>
      <span role="columnheader" aria-label="Type" className="relative flex items-center self-stretch">
        Type
        <ColumnResizer side={side} column="type" label="Type" />
      </span>
      <span role="columnheader"><span className="sr-only">Presence</span></span>
      <span role="columnheader" className={FIELD_DETAILS_HEADER}>{detailsLabel}</span>
      <span role="columnheader"><span className="sr-only">Actions</span></span>
    </div>
  )
}

/** A field name that wraps at its own word boundaries (`_`, `.`, `-`, camelCase humps) when its column
 *  is too narrow, instead of being cut off behind an ellipsis that needs a hover to read. */
export function FieldName({ name, className }: { name: string; className?: string }) {
  const parts = name.split(/(?<=[_.-])|(?<=[a-z0-9])(?=[A-Z])/)
  return (
    <span className={cn('min-w-0 py-1 wrap-break-word', className)}>
      {parts.map((part, i) => (
        <Fragment key={i}>
          {i > 0 && <wbr />}
          {part}
        </Fragment>
      ))}
    </span>
  )
}
