import { useRef } from 'react'
import { Search, X } from 'lucide-react'

/** The Variables panel's name filter. Esc empties it; on an already empty box it hands the focus
 *  back (blur), so Esc never traps the keyboard. */
export function VariableFilterInput({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const inputRef = useRef<HTMLInputElement>(null)
  return (
    <div className="px-2 py-1 border-b border-border/40 shrink-0">
      <div className="relative flex items-center">
        <Search size={12} aria-hidden="true" className="absolute left-2 text-muted-foreground pointer-events-none" />
        <input
          ref={inputRef}
          className="w-full h-6 text-xs bg-background border border-border rounded-sm pl-6 pr-6 placeholder:text-muted-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring"
          placeholder="Filter variables"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Escape') return
            e.preventDefault()
            if (value) onChange('')
            else e.currentTarget.blur()
          }}
          aria-label="Filter variables"
        />
        {value && (
          <button
            type="button"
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
