import { cn } from '@/lib/utils'

interface ProjectNavItemDeleteConfirmProps {
  projectName: string
  isPending: boolean
  onConfirm: () => void
  onCancel: () => void
}

export function ProjectNavItemDeleteConfirm({
  projectName,
  isPending,
  onConfirm,
  onCancel,
}: ProjectNavItemDeleteConfirmProps) {
  return (
    <div
      className={cn(
        'h-7 px-2 flex items-center gap-1.5 rounded-sm text-xs',
        // Light gets the shared destructive tint (error banners, ScenarioSuiteDeleteConfirm); the red-950 tint and
        // red-300 text are dark-only (in Wanderer they measured 1.62:1 on the sidebar).
        'border bg-destructive/10 border-destructive/40 dark:bg-red-950/40 dark:border-red-800/50',
      )}
    >
      <span className="flex-1 truncate text-red-800 dark:text-red-300 font-mono">
        Delete "{projectName}"?
      </span>
      <button
        className="shrink-0 text-red-800 dark:text-red-400 hover:text-red-900 dark:hover:text-red-300 font-medium"
        onClick={onConfirm}
        disabled={isPending}
        aria-label="Confirm delete"
      >
        {isPending ? '…' : 'Yes'}
      </button>
      <button
        className="shrink-0 text-muted-foreground hover:text-foreground"
        onClick={onCancel}
        disabled={isPending}
        aria-label="Cancel delete"
        // This confirmation replaces the row whose Delete button opened it — focus the safe
        // choice so a keyboard user isn't left on <body>.
        autoFocus
      >
        No
      </button>
    </div>
  )
}
