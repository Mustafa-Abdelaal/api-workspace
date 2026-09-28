import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/utils'
import type { ExtractionPathSuggestions } from '@/hooks/useExtractionPathSuggestions'

const SOURCE_LABELS: Record<NonNullable<ExtractionPathSuggestions['source']>, string> = {
  response: 'From last response',
  resource: 'From linked resource',
}

interface JsonPathInputProps {
  value: string
  onChange: (value: string) => void
  suggestions: ExtractionPathSuggestions
  placeholder?: string
  className?: string
  'aria-label'?: string
}

/**
 * Free-text JSON path field with a pick-list of known paths — opens on focus, narrows
 * as you type, and replaces the whole value on pick (a path is a single token, unlike
 * `VariableInput`'s `{{var}}` insertion at the caret).
 */
export function JsonPathInput({
  value,
  onChange,
  suggestions,
  placeholder,
  className,
  'aria-label': ariaLabel,
}: JsonPathInputProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const listboxId = useId()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [rawHighlightedIndex, setHighlightedIndex] = useState(0)
  const [rect, setRect] = useState<DOMRect | null>(null)

  const needle = query.trim().toLowerCase()
  const filtered = needle
    ? suggestions.items.filter((s) => s.path.toLowerCase().includes(needle))
    : suggestions.items
  // Suggestions can shrink while the list is open (nested resources still loading) —
  // keep the highlight, and `aria-activedescendant`, on an option that exists.
  const highlightedIndex = Math.min(rawHighlightedIndex, Math.max(filtered.length - 1, 0))
  const showList = open && rect !== null && suggestions.source !== null && filtered.length > 0

  function openList(nextQuery: string) {
    setQuery(nextQuery)
    setHighlightedIndex(0)
    setOpen(true)
    if (inputRef.current) setRect(inputRef.current.getBoundingClientRect())
  }

  function pick(path: string) {
    onChange(path)
    setOpen(false)
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!showList) {
      if (e.key === 'ArrowDown' && suggestions.items.length > 0) {
        e.preventDefault()
        openList('')
      }
      return
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setHighlightedIndex((i) => Math.min(i + 1, filtered.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setHighlightedIndex((i) => Math.max(i - 1, 0))
    } else if (e.key === 'Enter' && filtered[highlightedIndex]) {
      e.preventDefault()
      pick(filtered[highlightedIndex].path)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      setOpen(false)
    }
  }

  const optionId = (index: number) => `${listboxId}-option-${index}`

  // Keep the keyboard-highlighted option visible in the scrollable list.
  useEffect(() => {
    if (!showList) return
    document.getElementById(optionId(highlightedIndex))?.scrollIntoView?.({ block: 'nearest' })
  })

  const list =
    showList && suggestions.source
      ? createPortal(
          <div
            id={listboxId}
            role="listbox"
            aria-label="JSON path suggestions"
            style={{
              position: 'fixed',
              left: rect.left,
              top: rect.bottom + 2,
              width: Math.max(rect.width, 260),
            }}
            className="z-50 bg-popover border border-border rounded-md shadow-lg py-1 max-h-60 overflow-y-auto"
            onPointerDown={(e) => e.preventDefault()}
          >
            <div className="px-2 pt-1 pb-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground select-none">
              {SOURCE_LABELS[suggestions.source]}
            </div>
            {filtered.map((item, index) => {
              const isHighlighted = index === highlightedIndex
              return (
                <div
                  key={item.path}
                  id={optionId(index)}
                  role="option"
                  aria-selected={isHighlighted}
                  className={cn(
                    'flex items-baseline gap-2 px-3 py-1 cursor-pointer text-xs select-none',
                    isHighlighted ? 'bg-accent text-accent-foreground' : 'hover:bg-muted/50',
                  )}
                  onPointerDown={(e) => {
                    e.preventDefault()
                    pick(item.path)
                  }}
                  onPointerEnter={() => setHighlightedIndex(index)}
                >
                  <span className="font-mono shrink-0">{item.path}</span>
                  <span className="text-muted-foreground truncate text-[10px]">{item.hint}</span>
                </div>
              )
            })}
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
        placeholder={placeholder}
        aria-label={ariaLabel}
        aria-autocomplete="list"
        aria-expanded={showList}
        aria-controls={showList ? listboxId : undefined}
        aria-activedescendant={showList ? optionId(highlightedIndex) : undefined}
        spellCheck={false}
        className={className}
        onChange={(e) => {
          onChange(e.target.value)
          openList(e.target.value)
        }}
        onFocus={() => openList('')}
        onClick={() => {
          if (!open) openList('')
        }}
        onKeyDown={handleKeyDown}
        // Picking an option never blurs (its pointerdown is preventDefault'd), so a real
        // blur means focus moved on — don't leave the list floating over it.
        onBlur={() => setOpen(false)}
      />
      {list}
    </>
  )
}
