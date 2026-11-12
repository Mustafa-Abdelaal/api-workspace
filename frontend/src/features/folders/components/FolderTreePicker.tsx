import { useId, useRef, useState } from 'react'
import { ChevronRight, ChevronDown, Check, Folder as FolderIcon, FolderOpen } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover'
import type { Folder } from '@/types/folder'

interface FolderTreePickerProps {
  folders: Folder[]
  value: string | null
  onChange: (folderId: string | null) => void
  disabled?: boolean
  defaultOpen?: boolean
}

// Walks the parent_id chain all the way up, so a deeply-nested selection shows its
// full ancestry (e.g. "Auth / OAuth / Providers / Google"), not just one level.
function getFolderLabel(folderId: string | null, folders: Folder[]): string {
  if (!folderId) return 'None (root)'
  const folder = folders.find((f) => f.id === folderId)
  if (!folder) return 'None (root)'

  const names: string[] = [folder.name]
  let current = folder
  while (current.parent_id) {
    const parent = folders.find((f) => f.id === current.parent_id)
    if (!parent) break
    names.unshift(parent.name)
    current = parent
  }
  return names.join(' / ')
}

interface FlatRow {
  /** `null` is the "None (root)" row, always first. */
  id: string | null
  name: string
  depth: number
  hasChildren: boolean
  expanded: boolean
}

// Flattens the tree into the pre-order-visible rows only (a collapsed folder's
// children are omitted entirely) — this is what makes linear ArrowUp/ArrowDown
// navigation and `aria-activedescendant` possible over a nested structure.
function buildVisibleRows(folders: Folder[], expandedIds: Set<string>): FlatRow[] {
  const rows: FlatRow[] = [{ id: null, name: 'None (root)', depth: 0, hasChildren: false, expanded: false }]
  // Grouped once per call so the walk stays linear — this runs on every render (arrow keys,
  // row hover), not behind a memo.
  const childrenByParent = new Map<string | null, Folder[]>()
  for (const folder of folders) {
    const siblings = childrenByParent.get(folder.parent_id) ?? []
    siblings.push(folder)
    childrenByParent.set(folder.parent_id, siblings)
  }

  function walk(parentId: string | null, depth: number) {
    const children = [...(childrenByParent.get(parentId) ?? [])].sort((a, b) => a.order - b.order)
    for (const folder of children) {
      const hasChildren = childrenByParent.has(folder.id)
      const expanded = hasChildren && expandedIds.has(folder.id)
      rows.push({ id: folder.id, name: folder.name, depth, hasChildren, expanded })
      if (expanded) walk(folder.id, depth + 1)
    }
  }
  walk(null, 0)
  return rows
}

/** Nearest preceding row one level shallower — i.e. `row`'s parent in the flattened list. */
function findParentIndex(rows: FlatRow[], index: number): number | null {
  const depth = rows[index].depth
  for (let i = index - 1; i >= 0; i--) {
    if (rows[i].depth < depth) return i
  }
  return null
}

export function FolderTreePicker({ folders, value, onChange, disabled, defaultOpen }: FolderTreePickerProps) {
  const [open, setOpen] = useState(defaultOpen ?? false)
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set())
  const [highlightedIndex, setHighlightedIndex] = useState(0)
  const listboxRef = useRef<HTMLDivElement>(null)
  const listboxId = useId()
  const optionId = (index: number) => `${listboxId}-option-${index}`

  // Adjusting state on a prop change during render (React's documented alternative to
  // an effect for this exact case: https://react.dev/learn/you-might-not-need-an-effect)
  // — on the render where `open` flips true, auto-expand every ancestor of the current
  // selection and land keyboard highlight on it, computed once for this render rather
  // than one frame behind via an effect. Re-deriving on every `folders`/`value` change
  // while already open would yank focus/highlight out from under active navigation, so
  // this only ever fires on the false->true transition itself.
  const [wasOpen, setWasOpen] = useState(false)
  let expandedIdsForRender = expandedIds
  let highlightedIndexForRender = highlightedIndex
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      expandedIdsForRender = expandedIds
      if (value) {
        const next = new Set(expandedIds)
        let current = folders.find((f) => f.id === value)
        while (current?.parent_id) {
          next.add(current.parent_id)
          current = folders.find((f) => f.id === current!.parent_id)
        }
        expandedIdsForRender = next
        setExpandedIds(next)
      }
      const visibleRows = buildVisibleRows(folders, expandedIdsForRender)
      const index = visibleRows.findIndex((r) => r.id === value)
      highlightedIndexForRender = index >= 0 ? index : 0
      setHighlightedIndex(highlightedIndexForRender)
    }
  }

  const rows = buildVisibleRows(folders, expandedIdsForRender)

  function handleSelect(folderId: string | null) {
    onChange(folderId)
    setOpen(false)
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (rows.length === 0) return
    const row = rows[highlightedIndexForRender]

    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setHighlightedIndex((i) => Math.min(i + 1, rows.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setHighlightedIndex((i) => Math.max(i - 1, 0))
    } else if (e.key === 'ArrowRight') {
      e.preventDefault()
      if (!row.id || !row.hasChildren) return
      if (!row.expanded) {
        setExpandedIds((prev) => new Set(prev).add(row.id!))
      } else {
        setHighlightedIndex((i) => Math.min(i + 1, rows.length - 1))
      }
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      if (row.id && row.expanded) {
        setExpandedIds((prev) => {
          const next = new Set(prev)
          next.delete(row.id!)
          return next
        })
      } else {
        const parentIndex = findParentIndex(rows, highlightedIndexForRender)
        if (parentIndex !== null) setHighlightedIndex(parentIndex)
      }
    } else if (e.key === 'Home') {
      e.preventDefault()
      setHighlightedIndex(0)
    } else if (e.key === 'End') {
      e.preventDefault()
      setHighlightedIndex(rows.length - 1)
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      handleSelect(row.id)
    }
  }

  const label = getFolderLabel(value, folders)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        disabled={disabled}
        className={cn(
          'flex h-8 w-full items-center justify-between gap-2 rounded-lg border border-input bg-transparent px-2.5 py-2 text-xs',
          'whitespace-nowrap transition-colors outline-none select-none',
          'focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring',
          'disabled:cursor-not-allowed disabled:opacity-50',
          'dark:bg-input/30 dark:hover:bg-input/50',
          !value && 'text-muted-foreground',
        )}
        aria-label="Select folder"
      >
        <span className="flex-1 truncate text-left">{label}</span>
        <ChevronDown size={14} className="shrink-0 text-muted-foreground" />
      </PopoverTrigger>

      <PopoverContent
        className="w-(--anchor-width) max-h-60 overflow-y-auto p-1"
        align="start"
        side="bottom"
        sideOffset={4}
        initialFocus={listboxRef}
      >
        <div
          ref={listboxRef}
          role="listbox"
          aria-label="Select folder"
          tabIndex={-1}
          aria-activedescendant={rows.length > 0 ? optionId(highlightedIndexForRender) : undefined}
          onKeyDown={handleKeyDown}
          className="outline-none"
        >
          {rows.map((row, index) => {
            const isSelected = row.id === value
            const isHighlighted = index === highlightedIndexForRender
            return (
              <div
                key={row.id ?? '__root__'}
                id={optionId(index)}
                role="option"
                aria-selected={isSelected}
                className={cn(
                  'flex h-7 cursor-default items-center gap-1.5 rounded-md px-2 text-xs',
                  'hover:bg-accent hover:text-accent-foreground',
                  (isSelected || isHighlighted) && 'bg-accent text-accent-foreground',
                )}
                style={{ paddingLeft: row.depth > 0 ? `${8 + row.depth * 12}px` : undefined }}
                onMouseEnter={() => setHighlightedIndex(index)}
                onClick={() => handleSelect(row.id)}
              >
                {row.hasChildren ? (
                  // Not a real <button>: this option is itself the keyboard-operable control
                  // (ArrowRight/ArrowLeft already expand/collapse the highlighted row — see
                  // handleKeyDown), so a focusable descendant here would be a nested-interactive-
                  // elements violation (WCAG 4.1.2) for a mouse-only convenience with no keyboard
                  // affordance to back it (2026-08-17 audit, "FolderTreePicker's own
                  // nested-interactive-elements case"). aria-hidden since screen reader/keyboard
                  // users never need to reach this directly.
                  <span
                    aria-hidden="true"
                    data-testid="folder-tree-picker-expand-toggle"
                    className="shrink-0 w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={(e) => {
                      e.stopPropagation()
                      setExpandedIds((prev) => {
                        const next = new Set(prev)
                        if (next.has(row.id!)) next.delete(row.id!)
                        else next.add(row.id!)
                        return next
                      })
                    }}
                  >
                    {row.expanded ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                  </span>
                ) : (
                  <span className="w-[11px] shrink-0" />
                )}
                {row.id === null ? null : row.expanded
                  ? <FolderOpen size={12} className="shrink-0 text-muted-foreground" />
                  : <FolderIcon size={12} className="shrink-0 text-muted-foreground" />}
                <span className={cn('flex-1 truncate', row.id === null && 'text-muted-foreground')}>
                  {row.name}
                </span>
                {isSelected && <Check size={11} className="shrink-0 text-muted-foreground" />}
              </div>
            )
          })}
        </div>
      </PopoverContent>
    </Popover>
  )
}
