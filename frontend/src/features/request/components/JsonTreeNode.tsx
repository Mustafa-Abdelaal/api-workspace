import { useState } from 'react'
import { cn } from '@/lib/utils'

// Static lookup keeps Tailwind's class scanner happy — inline styles are forbidden.
const DEPTH_CLASSES = ['pl-0', 'pl-4', 'pl-8', 'pl-12', 'pl-16', 'pl-20', 'pl-24', 'pl-28'] as const

function depthClass(depth: number): string {
  return DEPTH_CLASSES[Math.min(depth, DEPTH_CLASSES.length - 1)] ?? 'pl-28'
}

interface JsonTreeNodeProps {
  value: unknown
  keyName?: string
  depth?: number
}

function LeafValue({ value }: { value: unknown }) {
  if (value === null) {
    return <span className="text-muted-foreground font-mono text-xs">null</span>
  }
  if (typeof value === 'string') {
    return <span className="text-green-400 font-mono text-xs">&quot;{value}&quot;</span>
  }
  if (typeof value === 'number') {
    return <span className="text-blue-400 font-mono text-xs">{value}</span>
  }
  if (typeof value === 'boolean') {
    return <span className="text-yellow-400 font-mono text-xs">{value ? 'true' : 'false'}</span>
  }
  return <span className="text-muted-foreground font-mono text-xs">{String(value)}</span>
}

function CollapsedSummary({ value }: { value: Record<string, unknown> | unknown[] }) {
  if (Array.isArray(value)) {
    return (
      <span className="text-muted-foreground font-mono text-xs">
        [{value.length} {value.length === 1 ? 'item' : 'items'}]
      </span>
    )
  }
  const count = Object.keys(value).length
  return (
    <span className="text-muted-foreground font-mono text-xs">
      {'{'}
      {count} {count === 1 ? 'key' : 'keys'}
      {'}'}
    </span>
  )
}

export function JsonTreeNode({ value, keyName, depth = 0 }: JsonTreeNodeProps) {
  const [expanded, setExpanded] = useState(depth < 2)

  if (value === null || typeof value !== 'object') {
    return (
      <div className={cn('flex items-baseline gap-1', depthClass(depth))}>
        {keyName !== undefined && (
          <span className="text-foreground font-mono text-xs shrink-0">{keyName}:</span>
        )}
        <LeafValue value={value} />
      </div>
    )
  }

  const entries = Array.isArray(value)
    ? (value as unknown[]).map((v, i) => [`item-${i}`, v] as [string, unknown])
    : Object.entries(value as Record<string, unknown>)

  return (
    <div className={depthClass(depth)}>
      <div className="flex items-center gap-1">
        <button
          onClick={() => setExpanded((e) => !e)}
          aria-label={expanded ? 'Collapse' : 'Expand'}
          className={cn(
            'text-muted-foreground font-mono text-xs w-3 shrink-0 hover:text-foreground transition-colors',
          )}
        >
          {expanded ? '▼' : '▶'}
        </button>
        {keyName !== undefined && (
          <span className="text-foreground font-mono text-xs">{keyName}:</span>
        )}
        {!expanded && <CollapsedSummary value={value as Record<string, unknown> | unknown[]} />}
      </div>

      {expanded && (
        <div>
          {entries.map(([k, v]) => (
            <JsonTreeNode key={k} value={v} keyName={k} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  )
}