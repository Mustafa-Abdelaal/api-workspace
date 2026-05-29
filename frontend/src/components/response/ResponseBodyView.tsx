import { cn } from '@/lib/utils'
import { JsonTreeNode } from '@/features/request/components/JsonTreeNode'
import { DriftReport } from './DriftReport'
import type { DriftViolation } from '@/types/drift'

export type BodyMode = 'raw' | 'pretty'

interface ResponseBodyViewProps {
  body: string
  bodyMode: BodyMode
  setBodyMode: (m: BodyMode) => void
  violations?: DriftViolation[]
}

function parseJSON(body: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(body) }
  } catch {
    return { ok: false }
  }
}

export function ResponseBodyView({ body, bodyMode, setBodyMode, violations = [] }: ResponseBodyViewProps) {
  const parsed = bodyMode === 'pretty' ? parseJSON(body) : null

  return (
    <>
      <div className="flex items-stretch h-7 gap-0" role="tablist" aria-label="Body view mode">
        {(['raw', 'pretty'] as BodyMode[]).map((m) => (
          <button
            key={m}
            role="tab"
            aria-selected={bodyMode === m}
            onClick={() => setBodyMode(m)}
            className={cn(
              'px-3 text-xs font-medium border-b-2 capitalize transition-colors',
              bodyMode === m
                ? 'border-foreground text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            {m}
          </button>
        ))}
      </div>

      <DriftReport violations={violations} />

      {bodyMode === 'raw' || !body ? (
        <pre className="font-mono text-xs text-foreground bg-muted/30 rounded p-2 overflow-auto max-h-72 whitespace-pre-wrap break-all">
          {body || '(empty response)'}
        </pre>
      ) : parsed && parsed.ok ? (
        <div className="bg-muted/30 rounded p-2 overflow-auto max-h-72" aria-label="Response tree">
          <JsonTreeNode value={parsed.value} />
        </div>
      ) : (
        <div className="flex flex-col gap-1">
          <span className="text-xs text-yellow-400">Could not parse response as JSON</span>
          <pre className="font-mono text-xs text-foreground bg-muted/30 rounded p-2 overflow-auto max-h-72 whitespace-pre-wrap break-all">
            {body}
          </pre>
        </div>
      )}
    </>
  )
}
