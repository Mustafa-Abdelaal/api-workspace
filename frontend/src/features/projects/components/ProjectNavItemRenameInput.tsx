import { useState, type KeyboardEvent, type Ref } from 'react'
import { cn } from '@/lib/utils'

interface ProjectNavItemRenameInputProps {
  initialName: string
  isPending: boolean
  /** The text field, for the parent's rename effect once the new name is saved. */
  inputRef?: Ref<HTMLInputElement>
  /** Called with the trimmed new name only when it is non-empty and different from `initialName`. */
  onCommit: (newName: string) => void
  /** Called when the edit should close without writing — Escape, empty value, or unchanged name. */
  onAbort: () => void
}

export function ProjectNavItemRenameInput({
  initialName,
  isPending,
  inputRef,
  onCommit,
  onAbort,
}: ProjectNavItemRenameInputProps) {
  const [value, setValue] = useState(initialName)

  function handleCommit() {
    const trimmed = value.trim()
    if (!trimmed || trimmed === initialName) {
      onAbort()
      return
    }
    onCommit(trimmed)
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') {
      e.preventDefault()
      handleCommit()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      onAbort()
    }
  }

  return (
    <div className="h-7 px-2 flex items-center rounded-sm">
      <input
        ref={inputRef}
        autoFocus
        className={cn(
          'flex-1 min-w-0 h-5 px-1 text-xs bg-input border border-border rounded-sm',
          'focus:outline-none focus:ring-1 focus:ring-ring',
        )}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={handleKeyDown}
        onBlur={handleCommit}
        disabled={isPending}
        aria-label="Project name"
      />
    </div>
  )
}
