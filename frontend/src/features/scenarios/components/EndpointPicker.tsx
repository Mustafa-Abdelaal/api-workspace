import { useId, useRef, useState } from 'react'
import { useEndpointList } from '@/features/endpoints/queries/useEndpointList'
import { useFolderList } from '@/features/folders/queries/useFolderList'
import type { Endpoint } from '@/types/endpoint'
import { endpointQueryScore } from '@/lib/endpointSearch'
import { folderPathLabel } from '@/lib/folderTree'
import { Lock, Folder } from 'lucide-react'
import { MethodBadge } from '@/components/MethodBadge'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

interface EndpointPickerProps {
  projectId: string
  value: string | null
  onSelect: (endpoint: Endpoint) => void
  disabled?: boolean
  /** Stable per-instance identifier (e.g. a Scenario Suite step's `key`) — applied as a
   * `data-testid` suffix on the input and its suggestion listbox so automated interaction
   * across multiple simultaneously-rendered pickers (one per step) can target a specific
   * instance instead of relying on the identical `aria-label`/`placeholder` every instance
   * shares (Phase 6.2 P2-10). */
  stepKey?: string
  /** Accessible name of the combobox — defaults to "Search endpoints". */
  ariaLabel?: string
  /** Wrapper classes — defaults to the Scenario step row's `flex-[2]`. */
  className?: string
  /** Input classes — defaults to the Scenario step row's `h-7`. */
  inputClassName?: string
  /** Shown in place of the endpoint when `value` isn't one the viewer can open, e.g. another
   *  member's local-only endpoint (ADR 037 §6.3), so the picker never looks empty. */
  unavailableLabel?: string
  /** Leaves the viewer's local-only endpoints out of the list, for a picker whose choice is shared
   *  with the whole project (the Login Endpoint, ADR 039). */
  sharedOnly?: boolean
}

export function EndpointPicker({
  projectId,
  value,
  onSelect,
  disabled,
  stepKey,
  ariaLabel = 'Search endpoints',
  className = 'flex-[2]',
  inputClassName = 'h-7',
  unavailableLabel,
  sharedOnly = false,
}: EndpointPickerProps) {
  const { data: endpoints, isLoading } = useEndpointList(projectId)
  const { data: folders } = useFolderList(projectId)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [highlightedIndex, setHighlightedIndex] = useState(0)
  const [flipUp, setFlipUp] = useState(false)
  const wrapperRef = useRef<HTMLDivElement>(null)
  const listboxId = useId()
  const optionId = (index: number) => `${listboxId}-option-${index}`

  const selected = (endpoints ?? []).find((e) => e.id === value) ?? null
  const q = query.trim()
  const filtered = (endpoints ?? [])
    .filter((endpoint) => !(sharedOnly && endpoint.is_local))
    .map((endpoint) => ({
      endpoint,
      score: endpointQueryScore(endpoint, query),
    }))
    .filter((result): result is { endpoint: Endpoint; score: number } => result.score !== null)
    .sort((a, b) => (q ? b.score - a.score : 0))
    .map((result) => result.endpoint)

  // The list is `max-h-64` (256px) plus its margin: open it upward when the space below the
  // field is shorter than that and the space above is larger (a step near the window's bottom).
  function updateFlip() {
    const rect = wrapperRef.current?.getBoundingClientRect()
    if (!rect) return
    const below = window.innerHeight - rect.bottom
    setFlipUp(below < 264 && rect.top > below)
  }

  function selectEndpoint(endpoint: Endpoint) {
    onSelect(endpoint)
    setOpen(false)
    setQuery('')
  }

  // Keeps the keyboard-highlighted option visible — the listbox only shows ~6 rows,
  // and the Login Endpoint picker lists every endpoint in 100–200-endpoint projects.
  function highlight(index: number) {
    setHighlightedIndex(index)
    document.getElementById(optionId(index))?.scrollIntoView?.({ block: 'nearest' })
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!open || filtered.length === 0) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      highlight(Math.min(highlightedIndex + 1, filtered.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      highlight(Math.max(highlightedIndex - 1, 0))
    } else if (e.key === 'Enter' && filtered[highlightedIndex]) {
      e.preventDefault()
      selectEndpoint(filtered[highlightedIndex])
    } else if (e.key === 'Escape') {
      e.preventDefault()
      setOpen(false)
    }
  }

  return (
    <div ref={wrapperRef} className={cn('relative', className)}>
      <Input
        className={cn('text-xs font-mono', inputClassName)}
        placeholder={isLoading ? 'Loading endpoints…' : 'Search endpoints…'}
        data-testid={stepKey ? `endpoint-picker-input-${stepKey}` : undefined}
        value={open ? query : selected ? `${selected.method} ${selected.path}` : value ? (unavailableLabel ?? '') : ''}
        onChange={(e) => {
          setQuery(e.target.value)
          setOpen(true)
          updateFlip()
          setHighlightedIndex(0)
        }}
        onFocus={() => {
          setOpen(true)
          updateFlip()
          setQuery('')
          setHighlightedIndex(0)
        }}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={handleKeyDown}
        disabled={disabled || isLoading}
        aria-label={ariaLabel}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-activedescendant={open && filtered.length > 0 ? optionId(highlightedIndex) : undefined}
      />
      {open && filtered.length > 0 && (
        <div
          id={listboxId}
          role="listbox"
          aria-label="Endpoint suggestions"
          data-testid={stepKey ? `endpoint-picker-listbox-${stepKey}` : undefined}
          className={cn(
            'absolute left-0 right-0 z-50 max-h-64 overflow-y-auto bg-popover border border-border rounded-md shadow-md',
            flipUp ? 'bottom-full mb-1' : 'top-full mt-1',
          )}
        >
          {filtered.map((endpoint, index) => {
            const folderLabel = folderPathLabel(endpoint.folder_id, folders ?? [])
            return (
              <button
                key={endpoint.id}
                id={optionId(index)}
                type="button"
                role="option"
                // Options are reached via aria-activedescendant, not Tab — a tabbable option
                // takes focus on Tab and is then unmounted by the input's blur timer.
                tabIndex={-1}
                aria-selected={index === highlightedIndex}
                className={`w-full text-left px-2 py-1.5 text-xs flex flex-col ${
                  index === highlightedIndex ? 'bg-accent' : 'hover:bg-accent'
                }`}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setHighlightedIndex(index)}
                onClick={() => selectEndpoint(endpoint)}
              >
                <span className="flex items-center gap-1">
                  <MethodBadge method={endpoint.method} />{' '}
                  <span className="font-mono">{endpoint.path}</span>
                </span>
                {endpoint.name || folderLabel ? (
                  <span className="text-muted-foreground">
                    {endpoint.name}
                    {folderLabel && (
                      <>
                        {endpoint.name && ' '}
                        <Folder size={10} aria-hidden="true" />{' '}
                        {folderLabel}
                      </>
                    )}
                  </span>
                ) : null}
                {endpoint.is_local && (
                  // ADR 037 §6.3: only your own local push has it; a step bound to it is labelled for everyone.
                  <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground">
                    <Lock size={10} aria-hidden="true" />
                    Private to you, removed when your local environment expires
                  </span>
                )}
              </button>
            )
          })}
        </div>
      )}
      {open && !isLoading && filtered.length === 0 && (
        <div className={cn(
            'absolute left-0 right-0 z-50 px-2 py-1.5 text-xs text-muted-foreground bg-popover border border-border rounded-md shadow-md',
            flipUp ? 'bottom-full mb-1' : 'top-full mt-1',
          )}>
          No endpoints found.
        </div>
      )}
    </div>
  )
}
