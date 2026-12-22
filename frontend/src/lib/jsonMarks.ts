import { createContext } from 'react'

export interface JsonMarks {
  /** What differs at a row's own JSON path (`data.items[0].id`), or `null`. */
  at: (path: string) => string | null
  /** How many differences sit below a row, for a folded row to say so. */
  inside: (path: string) => number
}

/** Marks the rows of a `JsonTreeNode` tree. */
export const JsonMarksContext = createContext<JsonMarks | null>(null)

/** The look of a marked row or block: an edge and a tint, always beside text naming the difference. */
export const MARKED_CLASS = 'border-l-2 border-amber-600 bg-amber-500/10 dark:border-amber-400'

/** The text naming the difference, shown in the row so it needs no hover. Not part of a copied selection. */
export const MARK_NOTE_CLASS = 'min-w-0 break-words select-none font-sans text-[10px] leading-[19px] text-amber-800 dark:text-amber-300'
