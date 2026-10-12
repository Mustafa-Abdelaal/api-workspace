import type { CSSProperties, KeyboardEvent } from 'react'
import { useUIStore, type FieldColumn, type FieldColumnSide } from '@/lib/store'
import type { Field, FieldType } from '@/types/field'

// ── Field row grid ────────────────────────────────────────────────────────────

/** The one column template every contract field row shares — request table, extra response keys,
 *  the Resource tree and inherited fields — so name, type and presence line up at any nesting depth:
 *  name · type · presence tags · details · row actions.
 *
 *  Below 48rem of table width (the table's own `@container`, not the window) the details cell drops
 *  under its row (`FIELD_DETAILS_CELL`) and the actions cell stays beside the name, so descriptions,
 *  examples and allowed values stay readable instead of collapsing to a sliver.
 *
 *  The Field and Type columns take a user-set width from `--field-name-col` / `--field-type-col`
 *  (`useFieldColumnStyle`, set on the table root) and fall back to the default track. */
export const FIELD_ROW_GRID =
  'grid grid-cols-[var(--field-name-col,minmax(6rem,14rem))_var(--field-type-col,minmax(5rem,10rem))_8.5rem_minmax(0,1fr)_3.5rem] items-center gap-x-2 @max-[48rem]:grid-cols-[minmax(0,1fr)_minmax(4.5rem,7rem)_8.5rem_3.5rem]'

/** Bounds of a user-set column width, in px, plus a cap as a share of the table's own width
 *  (`cqw`) so a width saved in a wide window never squeezes the details column to nothing in a
 *  narrower one. */
export const FIELD_COLUMN_BOUNDS: Record<FieldColumn, { min: number; max: number; maxCqw: number }> = {
  name: { min: 96, max: 640, maxCqw: 40 },
  type: { min: 64, max: 320, maxCqw: 18 },
}

export const FIELD_COLUMN_VARIABLE: Record<FieldColumn, string> = { name: '--field-name-col', type: '--field-type-col' }

/** The grid track for a user-set column width. */
export function fieldColumnTrack(column: FieldColumn, px: number): string {
  return `min(${px}px, ${FIELD_COLUMN_BOUNDS[column].maxCqw}cqw)`
}

/** The CSS variables that size a field table's Field and Type columns on one side. Every table on
 *  that side reads the same widths, so resizing one keeps the others in line. */
export function useFieldColumnStyle(side: FieldColumnSide): CSSProperties {
  const widths = useUIStore((s) => s.fieldColumnWidths[side])
  return {
    ...(widths.name !== undefined && { [FIELD_COLUMN_VARIABLE.name]: fieldColumnTrack('name', widths.name) }),
    ...(widths.type !== undefined && { [FIELD_COLUMN_VARIABLE.type]: fieldColumnTrack('type', widths.type) }),
  } as CSSProperties
}

/** Details cell of a field row: beside the presence tags when there is room, on its own line under
 *  the row when there isn't. Empty details take no line. */
export const FIELD_DETAILS_CELL =
  'min-w-0 @max-[48rem]:col-span-full @max-[48rem]:row-start-2 @max-[48rem]:pb-1 @max-[48rem]:empty:hidden'

const STACKED_INDENT = [
  '@max-[48rem]:pl-0',
  '@max-[48rem]:pl-4',
  '@max-[48rem]:pl-8',
  '@max-[48rem]:pl-12',
  '@max-[48rem]:pl-16',
  '@max-[48rem]:pl-20',
]

/** Left padding that lines a stacked details cell up under its field's name: `steps` is how many
 *  16px steps the name text starts in (nesting depth, plus one for the expand-chevron slot).
 *  Flat tables need none. */
export function stackedDetailsIndent(steps: number): string {
  return STACKED_INDENT[Math.min(steps, STACKED_INDENT.length - 1)]
}

/** Row-actions cell: pinned to the first line when the details cell moves to the second. */
export const FIELD_ACTIONS_CELL = '@max-[48rem]:col-start-4 @max-[48rem]:row-start-1'

/** The header row's Details label has nothing to sit over once details stack under their rows, so it
 *  leaves the grid but stays in the accessibility tree for the cells that still belong to it. */
export const FIELD_DETAILS_HEADER = '@max-[48rem]:sr-only'

/** Mirrors the backend's `FieldDTO::DESCRIPTION_MAX`. */
export const FIELD_DESCRIPTION_MAX = 10000

// ── Local form state (shared by FieldRow and NewFieldRow) ─────────────────────

export interface FieldForm {
  name: string
  type: FieldType
  required: boolean
  nullable: boolean
  default_value: string
  example: string
  description: string
  /** Comma-separated string; split on save when type === 'enum'. */
  enum_values_text: string
}

export function defaultForm(field?: Field): FieldForm {
  return {
    name:             field?.name ?? '',
    type:             field?.type ?? 'string',
    required:         field?.required ?? false,
    nullable:         field?.nullable ?? false,
    default_value:    field?.default_value ?? '',
    example:          field?.example ?? '',
    description:      field?.description ?? '',
    enum_values_text: field?.enum_values?.join(', ') ?? '',
  }
}

// ── Keyboard ──────────────────────────────────────────────────────────────────

/** Key handler for a field editor's text inputs: Enter saves, Escape cancels. A textarea keeps Enter
 *  for newlines (an imported description can span lines), so there it is ⌘/Ctrl+Enter. Escape is
 *  stopped here so an editor inside a dialog cancels the edit, not the whole dialog. */
export function fieldEditorKeys(onSave: () => void, onCancel: () => void) {
  return (event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      onCancel()
      return
    }
    if (event.key !== 'Enter') return
    if (event.currentTarget instanceof HTMLTextAreaElement && !(event.metaKey || event.ctrlKey)) return
    event.preventDefault()
    onSave()
  }
}
