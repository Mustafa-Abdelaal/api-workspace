import { useState } from 'react'
import { useEndpointList } from '@/features/endpoints/queries/useEndpointList'
import type { Endpoint } from '@/types/endpoint'
import { Input } from '@/components/ui/input'

interface EndpointPickerProps {
  projectId: string
  value: string | null
  onSelect: (endpoint: Endpoint) => void
  disabled?: boolean
}

export function EndpointPicker({ projectId, value, onSelect, disabled }: EndpointPickerProps) {
  const { data: endpoints, isLoading } = useEndpointList(projectId)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [highlightedIndex, setHighlightedIndex] = useState(0)

  const selected = (endpoints ?? []).find((e) => e.id === value) ?? null
  const filtered = (endpoints ?? []).filter((e) => {
    const q = query.trim().toLowerCase()
    if (!q) return true
    return (
      e.path.toLowerCase().includes(q) ||
      e.method.toLowerCase().includes(q) ||
      (e.name ?? '').toLowerCase().includes(q)
    )
  })

  function selectEndpoint(endpoint: Endpoint) {
    onSelect(endpoint)
    setOpen(false)
    setQuery('')
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!open || filtered.length === 0) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setHighlightedIndex((i) => Math.min(i + 1, filtered.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setHighlightedIndex((i) => Math.max(i - 1, 0))
    } else if (e.key === 'Enter' && filtered[highlightedIndex]) {
      e.preventDefault()
      selectEndpoint(filtered[highlightedIndex])
    } else if (e.key === 'Escape') {
      e.preventDefault()
      setOpen(false)
    }
  }

  return (
    <div className="relative flex-[2]">
      <Input
        className="h-7 text-xs font-mono"
        placeholder={isLoading ? 'Loading endpoints…' : 'Search endpoints…'}
        value={open ? query : selected ? `${selected.method} ${selected.path}` : ''}
        onChange={(e) => {
          setQuery(e.target.value)
          setOpen(true)
          setHighlightedIndex(0)
        }}
        onFocus={() => {
          setOpen(true)
          setQuery('')
          setHighlightedIndex(0)
        }}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={handleKeyDown}
        disabled={disabled || isLoading}
        aria-label="Search endpoints"
        aria-autocomplete="list"
        aria-expanded={open}
      />
      {open && filtered.length > 0 && (
        <div
          role="listbox"
          aria-label="Endpoint suggestions"
          className="absolute top-full left-0 right-0 z-50 mt-1 max-h-48 overflow-y-auto bg-popover border border-border rounded-md shadow-md"
        >
          {filtered.map((endpoint, index) => (
            <button
              key={endpoint.id}
              type="button"
              role="option"
              aria-selected={index === highlightedIndex}
              className={`w-full text-left px-2 py-1.5 text-xs flex flex-col ${
                index === highlightedIndex ? 'bg-accent' : 'hover:bg-accent'
              }`}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setHighlightedIndex(index)}
              onClick={() => selectEndpoint(endpoint)}
            >
              <span className="font-mono">
                <span className="text-muted-foreground">{endpoint.method}</span> {endpoint.path}
              </span>
              {endpoint.name && <span className="text-muted-foreground/70">{endpoint.name}</span>}
            </button>
          ))}
        </div>
      )}
      {open && !isLoading && filtered.length === 0 && (
        <div className="absolute top-full left-0 right-0 z-50 mt-1 px-2 py-1.5 text-xs text-muted-foreground bg-popover border border-border rounded-md shadow-md">
          No endpoints found.
        </div>
      )}
    </div>
  )
}
