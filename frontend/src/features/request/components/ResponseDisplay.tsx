import { cn } from '@/lib/utils'
import { useUIStore } from '@/lib/store'

interface ResponseDisplayProps {
  tabId: string
}

function statusColorClass(status: number): string {
  if (status === 0) return 'text-muted-foreground'
  if (status < 300) return 'text-green-400'
  if (status < 400) return 'text-blue-400'
  if (status < 500) return 'text-yellow-400'
  return 'text-red-400'
}

export function ResponseDisplay({ tabId }: ResponseDisplayProps) {
  const result = useUIStore((s) => s.responseResults[tabId] ?? null)

  if (!result) {
    return (
      <div className="flex items-center justify-center py-8 text-xs text-muted-foreground">
        Send a request to see the response.
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-2 p-2">
      {/* Status line */}
      <div className="flex items-center gap-3 text-xs">
        <span
          className={cn('font-mono font-medium', statusColorClass(result.status))}
          aria-label="Response status"
        >
          {result.status === 0 ? 'Error' : result.status} {result.statusText}
        </span>
        <span className="text-muted-foreground font-mono" aria-label="Response time">
          {result.durationMs} ms
        </span>
      </div>

      {/* Body */}
      <pre className="font-mono text-xs text-foreground bg-muted/30 rounded p-2 overflow-auto max-h-72 whitespace-pre-wrap break-all">
        {result.body || '(empty response)'}
      </pre>
    </div>
  )
}
