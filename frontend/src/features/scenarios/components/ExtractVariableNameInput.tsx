import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/utils'
import { isSecretSuggestion } from '@/lib/secretVariables'
import type { VariableExtractionScope } from '@/types/scenario'

/** A variable an extract rule can write to: a name this workflow already extracts, or an
 * existing Environment/Project/Global variable. */
export interface ExtractTarget {
  key: string
  value: string
  scope: VariableExtractionScope
  /** Masked in the pick-list (the Secret switch, else the name guess). */
  secret?: boolean
}

const TARGET_GROUPS: Array<{ scope: ExtractTarget['scope']; label: string }> = [
  { scope: 'workflow', label: 'This workflow' },
  { scope: 'env', label: 'Environment' },
  { scope: 'project', label: 'Project' },
  { scope: 'global', label: 'Global' },
]

interface ExtractVariableNameInputProps {
  value: string
  /** Typing a name — the rule becomes workflow-local (WF-06). */
  onType: (value: string) => void
  /** Picking a listed variable — the rule writes to that variable's own scope. */
  onPick: (target: ExtractTarget) => void
  targets: ExtractTarget[]
  disabled?: boolean
  className?: string
  'aria-label'?: string
}

/**
 * Select-or-type field for a Workflow step's extract variable name (WF-06): opens a pick-list on
 * focus, narrows as you type, and replaces the whole value on pick — the same combobox pattern as
 * `JsonPathInput`, with the list grouped by where each variable lives.
 */
export function ExtractVariableNameInput({
  value,
  onType,
  onPick,
  targets,
  disabled,
  className,
  'aria-label': ariaLabel,
}: ExtractVariableNameInputProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const listboxId = useId()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  // -1 = nothing highlighted: Enter keeps the typed name. Only the arrow keys highlight an
  // option, so a new name that happens to match an existing variable can't be turned into a
  // write to that variable by pressing Enter (WF-06).
  const [rawHighlightedIndex, setHighlightedIndex] = useState(-1)
  const [rect, setRect] = useState<DOMRect | null>(null)

  const needle = query.trim().toLowerCase()
  const groups = TARGET_GROUPS.map((group) => ({
    ...group,
    items: targets.filter((t) => t.scope === group.scope && (!needle || t.key.toLowerCase().includes(needle))),
  })).filter((group) => group.items.length > 0)
  const flat = groups.flatMap((group) => group.items)
  const highlightedIndex = Math.min(rawHighlightedIndex, flat.length - 1)
  const showList = open && rect !== null && flat.length > 0

  function openList(nextQuery: string) {
    setQuery(nextQuery)
    setHighlightedIndex(-1)
    setOpen(true)
    if (inputRef.current) setRect(inputRef.current.getBoundingClientRect())
  }

  function pick(target: ExtractTarget) {
    onPick(target)
    setOpen(false)
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!showList) {
      if (e.key === 'ArrowDown' && targets.length > 0) {
        e.preventDefault()
        openList('')
      }
      return
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setHighlightedIndex((i) => Math.min(i + 1, flat.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setHighlightedIndex((i) => (i <= 0 ? flat.length - 1 : i - 1))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (flat[highlightedIndex]) pick(flat[highlightedIndex])
      else setOpen(false)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      setOpen(false)
    }
  }

  const optionId = (index: number) => `${listboxId}-option-${index}`

  // Keep the keyboard-highlighted option visible in the scrollable list.
  useEffect(() => {
    if (!showList || highlightedIndex < 0) return
    document.getElementById(optionId(highlightedIndex))?.scrollIntoView?.({ block: 'nearest' })
  })

  const list = showList
    ? createPortal(
        <div
          id={listboxId}
          role="listbox"
          aria-label="Variables to extract into"
          style={{
            position: 'fixed',
            left: rect.left,
            top: rect.bottom + 2,
            width: Math.max(rect.width, 220),
          }}
          className="z-50 bg-popover border border-border rounded-md shadow-lg py-1 max-h-60 overflow-y-auto"
          onPointerDown={(e) => e.preventDefault()}
        >
          {groups.map((group) => (
            <div key={group.scope} role="group" aria-labelledby={`${listboxId}-${group.scope}`}>
              <div id={`${listboxId}-${group.scope}`} aria-hidden="true" className="px-2 pt-1 pb-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground select-none">
                {group.label}
              </div>
              {group.items.map((item) => {
                const index = flat.indexOf(item)
                const isHighlighted = index === highlightedIndex
                return (
                  <div
                    key={`${item.scope}:${item.key}`}
                    id={optionId(index)}
                    role="option"
                    aria-selected={isHighlighted}
                    className={cn(
                      'flex items-baseline gap-2 px-3 py-1 cursor-pointer text-xs select-none',
                      isHighlighted ? 'bg-accent text-accent-foreground' : 'hover:bg-muted/50',
                    )}
                    onPointerDown={(e) => {
                      e.preventDefault()
                      pick(item)
                    }}
                    onPointerEnter={() => setHighlightedIndex(index)}
                  >
                    <span className="font-mono shrink-0">{item.key}</span>
                    {item.value && (
                      <span className="text-muted-foreground truncate text-[10px]">
                        {isSecretSuggestion(item) ? '••••••••' : item.value}
                      </span>
                    )}
                  </div>
                )
              })}
            </div>
          ))}
        </div>,
        document.body,
      )
    : null

  return (
    <>
      <input
        ref={inputRef}
        type="text"
        role="combobox"
        value={value}
        placeholder="Variable name"
        aria-label={ariaLabel}
        aria-autocomplete="list"
        aria-expanded={showList}
        aria-controls={showList ? listboxId : undefined}
        aria-activedescendant={showList && highlightedIndex >= 0 ? optionId(highlightedIndex) : undefined}
        spellCheck={false}
        disabled={disabled}
        // The `Input` primitive's own look (it can't take a ref here), so the row reads as one.
        className={cn(
          'flex h-8 w-full min-w-0 rounded-lg border border-input bg-input/30 px-3 py-1 text-sm text-foreground shadow-xs placeholder:text-muted-foreground outline-none transition-[border-color,box-shadow] focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50',
          className,
        )}
        onChange={(e) => {
          onType(e.target.value)
          openList(e.target.value)
        }}
        onFocus={() => openList('')}
        onClick={() => {
          if (!open) openList('')
        }}
        onKeyDown={handleKeyDown}
        // Picking never blurs (its pointerdown is preventDefault'd), so a real blur means focus
        // moved on — don't leave the list floating over it.
        onBlur={() => setOpen(false)}
      />
      {list}
    </>
  )
}
