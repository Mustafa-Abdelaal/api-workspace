import { useState } from 'react'
import { SendHorizonal } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useExecutionStore } from '@/stores/executionStore'
import { JsonTreeNode } from './JsonTreeNode'
import { ConnectionFailure } from '@/components/response/ConnectionFailure'
import { BROWSER_CONNECT_FAILED_MESSAGE } from '@/lib/requestDispatcher'
import { handleTablistKeyDown } from '@/lib/tablistKeys'

type ViewMode = 'raw' | 'pretty'

interface ResponseDisplayProps {
  tabId: string
}

function statusColorClass(status: number): string {
  if (status === 0) return 'text-muted-foreground'
  if (status < 300) return 'text-green-700 dark:text-green-400'
  if (status < 400) return 'text-blue-700 dark:text-blue-400'
  if (status < 500) return 'text-yellow-700 dark:text-yellow-400'
  return 'text-red-700 dark:text-red-400'
}

function parseJSON(body: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(body) }
  } catch {
    return { ok: false }
  }
}

export function ResponseDisplay({ tabId }: ResponseDisplayProps) {
  const tabExecution = useExecutionStore((s) => s.tabs[tabId] ?? null)
  const result = tabExecution?.response ?? null
  const errorMessage = tabExecution?.status === 'error' ? (tabExecution.error ?? 'Request failed') : null
  const [mode, setMode] = useState<ViewMode>('raw')

  if (errorMessage) {
    const isBrowserConnectFailure = errorMessage === BROWSER_CONNECT_FAILED_MESSAGE
    return (
      <div className="flex flex-col items-center justify-center py-8 gap-2 text-xs">
        {isBrowserConnectFailure ? (
          <ConnectionFailure />
        ) : (
          <>
            <span className="font-mono font-medium text-red-700 dark:text-red-400">Network Error</span>
            <span className="text-muted-foreground text-center max-w-xs px-4">{errorMessage}</span>
          </>
        )}
      </div>
    )
  }

  if (!result) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 py-12 text-muted-foreground">
        <SendHorizonal size={28} strokeWidth={1.5} />
        <span className="text-xs">Send a request to see the response.</span>
      </div>
    )
  }

  const parsed = mode === 'pretty' ? parseJSON(result.body) : null

  return (
    <div className="flex flex-col gap-2 p-2">
      {/* Status line */}
      <div className="flex items-center gap-3 text-xs">
        <span
          className={cn('font-mono font-medium', statusColorClass(result.status))}
          aria-label="Response status code"
        >
          {result.status === 0 ? 'Error' : result.status} {result.statusText}
        </span>
        <span className="text-muted-foreground font-mono" aria-label="Response time">
          {result.durationMs} ms
        </span>
      </div>

      {/* Mode toggle strip */}
      <div
        className="flex items-stretch h-8 border-b border-border gap-0"
        role="tablist" onKeyDown={handleTablistKeyDown}
        aria-label="Response view mode"
      >
        {(['raw', 'pretty'] as ViewMode[]).map((m) => (
          <button
            key={m}
            role="tab"
            aria-selected={mode === m}
            onClick={() => setMode(m)}
            className={cn(
              'px-3 text-xs font-medium border-b-2 capitalize transition-colors',
              mode === m
                ? 'border-foreground text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            {m}
          </button>
        ))}
      </div>

      {/* Body */}
      {mode === 'raw' || !result.body ? (
        <pre className="font-mono text-xs text-foreground bg-muted/30 rounded p-2 overflow-auto max-h-72 whitespace-pre-wrap break-all">
          {result.body || '(empty response)'}
        </pre>
      ) : parsed && parsed.ok ? (
        <div
          className="bg-muted/30 rounded p-2 overflow-auto max-h-72"
          aria-label="Response tree"
        >
          <JsonTreeNode value={parsed.value} />
        </div>
      ) : (
        <div className="flex flex-col gap-1">
          <span className="text-xs text-yellow-700 dark:text-yellow-400">Could not parse response as JSON</span>
          <pre className="font-mono text-xs text-foreground bg-muted/30 rounded p-2 overflow-auto max-h-72 whitespace-pre-wrap break-all">
            {result.body}
          </pre>
        </div>
      )}
    </div>
  )
}
