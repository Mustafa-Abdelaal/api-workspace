import type { RefObject } from 'react'
import { Search, X } from 'lucide-react'

interface SidebarFilterInputProps {
  value: string
  onChange: (value: string) => void
  inputRef: RefObject<HTMLInputElement | null>
  onArrowDown: () => void
  onEnter: () => void
}

// The always-visible filter box under the sidebar's "Endpoints" header. Esc empties it; on an
// already empty box it hands the focus back (blur), so Esc never traps the keyboard.
export function SidebarFilterInput({
  value,
  onChange,
  inputRef,
  onArrowDown,
  onEnter,
}: SidebarFilterInputProps) {
  return (
    <div className="px-2 py-1 border-b border-border/40">
      <div className="relative flex items-center">
        <Search
          size={12}
          aria-hidden="true"
          className="absolute left-2 text-muted-foreground pointer-events-none"
        />
        <input
          ref={inputRef}
          className="w-full h-6 text-xs bg-background border border-border rounded-sm pl-6 pr-6 placeholder:text-muted-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring"
          placeholder="Filter endpoints…"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault()
              if (value) onChange('')
              else e.currentTarget.blur()
            }
            if (e.key === 'ArrowDown') { e.preventDefault(); onArrowDown() }
            if (e.key === 'Enter') { e.preventDefault(); onEnter() }
          }}
          aria-label="Filter endpoints"
        />
        {value && (
          <button
            className="absolute right-0 w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground rounded-sm"
            onClick={() => {
              onChange('')
              // The button unmounts with the text; keep the keyboard where the user was.
              inputRef.current?.focus()
            }}
            aria-label="Clear filter"
            title="Clear filter"
          >
            <X size={11} />
          </button>
        )}
      </div>
    </div>
  )
}
