import { useState } from 'react'
import { cn } from '@/lib/utils'
import { useExecutionStore } from '@/stores/executionStore'
import { useDriftValidation } from '@/hooks/useDriftValidation'
import { ResponseBodyView } from './ResponseBodyView'
import { ResponseHeadersView } from './ResponseHeadersView'
import type { BodyMode } from './ResponseBodyView'

type ViewTab = 'body' | 'headers'

interface ResponseViewerProps {
  tabId: string
  resourceId?: string | null
}

function statusColorClass(status: number): string {
  if (status === 0) return 'text-muted-foreground'
  if (status < 300) return 'text-green-400'
  if (status < 400) return 'text-blue-400'
  if (status < 500) return 'text-yellow-400'
  return 'text-red-400'
}

function latencyColorClass(ms: number): string {
  if (ms < 200) return 'text-green-400'
  if (ms < 800) return 'text-yellow-400'
  return 'text-red-400'
}

export function ResponseViewer({ tabId, resourceId }: ResponseViewerProps) {
  const tabExecution = useExecutionStore((s) => s.tabs[tabId])
  const violations = useDriftValidation(tabId, resourceId)
  const [viewTab, setViewTab] = useState<ViewTab>('body')
  const [bodyMode, setBodyMode] = useState<BodyMode>('raw')

  const response = tabExecution?.response ?? null
  const errorMessage = tabExecution?.status === 'error' ? (tabExecution.error ?? 'Request failed') : null

  if (errorMessage) {
    return (
      <div className="flex flex-col items-center justify-center py-8 gap-2 text-xs">
        <span className="font-mono font-medium text-red-400">Network Error</span>
        <span className="text-muted-foreground text-center max-w-xs px-4">{errorMessage}</span>
      </div>
    )
  }

  if (!response) {
    return (
      <div className="flex items-center justify-center py-8 text-xs text-muted-foreground">
        Send a request to see the response.
      </div>
    )
  }

  const headerCount = Object.keys(response.headers).length

  return (
    <div className="flex flex-col gap-2 p-2">
      <div className="flex items-center gap-3 text-xs">
        <span
          className={cn('font-mono font-medium', statusColorClass(response.status))}
          aria-label="Response status"
        >
          {response.status === 0 ? 'Error' : response.status} {response.statusText}
        </span>
        <span
          className={cn('font-mono', latencyColorClass(response.durationMs))}
          aria-label="Response time"
        >
          {response.durationMs} ms
        </span>
      </div>

      <div
        className="flex items-stretch h-8 border-b border-border gap-0"
        role="tablist"
        aria-label="Response sections"
      >
        {(['body', 'headers'] as ViewTab[]).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={viewTab === t}
            onClick={() => setViewTab(t)}
            className={cn(
              'px-3 text-xs font-medium border-b-2 capitalize transition-colors',
              viewTab === t
                ? 'border-foreground text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            {t === 'headers' ? (
              `Headers (${headerCount})`
            ) : (
              <span className="flex items-center gap-1">
                Body
                {violations.length > 0 && (
                  <span
                    className="px-1 rounded text-[10px] bg-red-500/20 text-red-400"
                    aria-label={`${violations.length} drift violations`}
                  >
                    {violations.length}
                  </span>
                )}
              </span>
            )}
          </button>
        ))}
      </div>

      {viewTab === 'body' && (
        <ResponseBodyView
          body={response.body}
          bodyMode={bodyMode}
          setBodyMode={setBodyMode}
          violations={violations}
        />
      )}
      {viewTab === 'headers' && <ResponseHeadersView headers={response.headers} />}
    </div>
  )
}
