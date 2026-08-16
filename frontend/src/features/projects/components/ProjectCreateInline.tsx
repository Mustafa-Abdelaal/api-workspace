import { useRef, useState, type KeyboardEvent } from 'react'
import { cn } from '@/lib/utils'
import { ApiError } from '@/lib/api'
import { useCreateProject } from '@/features/projects/queries/useProjectMutations'

interface ProjectCreateInlineProps {
  onCreated: (id: string) => void
  onCancel: () => void
}

export function ProjectCreateInline({ onCreated, onCancel }: ProjectCreateInlineProps) {
  const [value, setValue] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const createProject = useCreateProject()

  // Prefer the field-level name error when available; fall back to the top-level message.
  const errorMessage = createProject.isError
    ? createProject.error instanceof ApiError
      ? (createProject.error.payload.errors?.name?.[0] ?? createProject.error.payload.message)
      : 'Failed to create project'
    : null

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') {
      e.preventDefault()
      const trimmed = value.trim()
      if (!trimmed) return
      createProject.mutate(
        { name: trimmed },
        {
          onSuccess: (project) => onCreated(project.id),
          onError: () => inputRef.current?.focus(),
        },
      )
    } else if (e.key === 'Escape') {
      e.preventDefault()
      onCancel()
    }
  }

  return (
    <div className="min-h-7 px-2 py-1 flex flex-col gap-0.5 rounded-sm">
      <input
        ref={inputRef}
        autoFocus
        className={cn(
          'w-full h-5 px-1 text-xs bg-input border border-border rounded-sm',
          'focus:outline-none focus:ring-1 focus:ring-ring',
          'placeholder:text-muted-foreground',
          createProject.isError && 'border-red-500/70',
        )}
        placeholder="Project name…"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={handleKeyDown}
        disabled={createProject.isPending}
        aria-label="New project name"
      />
      {errorMessage && (
        <p className="px-0.5 text-xs text-red-700 dark:text-red-400 leading-tight" role="alert">
          {errorMessage}
        </p>
      )}
    </div>
  )
}
