import { useEffect, useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'
import { CopyValueButton } from '@/components/CopyValueButton'
import { UseAsVariableButton } from '@/components/response/UseAsVariableButton'

// Static lookup keeps Tailwind's class scanner happy — inline styles are forbidden.
const DEPTH_CLASSES = ['pl-0', 'pl-4', 'pl-8', 'pl-12', 'pl-16', 'pl-20', 'pl-24', 'pl-28'] as const

function depthClass(depth: number): string {
  return DEPTH_CLASSES[Math.min(depth, DEPTH_CLASSES.length - 1)] ?? 'pl-28'
}

interface JsonTreeNodeProps {
  value: unknown
  keyName?: string
  depth?: number
  /** Bumped by the parent's "Expand all" / "Collapse all" control. Every node reacts, regardless of its own local state. */
  expandToken?: number
  /** The expanded state to force when `expandToken` changes. */
  expandTarget?: boolean
  /** This node's JSON path from the response root (e.g. `data.items[0].id`), built from real array
   * indices — independent of `keyName`, which uses a synthetic `item-N` label for display. Empty at
   * the root, where there is nothing meaningful to copy a path to. */
  path?: string
  /** Owning project/environment, forwarded to each leaf's "Use as variable" action. `null`/`undefined`
   * disables the corresponding scope option (e.g. a scratchpad tab with no project). */
  projectId?: string | null
  environmentId?: string | null
}

/** Last path segment, stripped of any trailing array index — `data.items[0].id` → `id`,
 * `tags[0]` → `tags`. Used to pre-fill the "Use as variable" key field. */
function suggestedVariableKey(path: string): string {
  const lastSegment = path.split('.').pop() ?? path
  return lastSegment.replace(/\[\d+\]$/, '') || 'value'
}

function LeafValue({ value }: { value: unknown }) {
  if (value === null) {
    return <span className="text-muted-foreground font-mono text-xs">null</span>
  }
  if (typeof value === 'string') {
    return <span className="text-green-700 dark:text-green-400 font-mono text-xs">&quot;{value}&quot;</span>
  }
  if (typeof value === 'number') {
    return <span className="text-blue-700 dark:text-blue-400 font-mono text-xs">{value}</span>
  }
  if (typeof value === 'boolean') {
    return <span className="text-yellow-700 dark:text-yellow-400 font-mono text-xs">{value ? 'true' : 'false'}</span>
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

export function JsonTreeNode({
  value,
  keyName,
  depth = 0,
  expandToken,
  expandTarget,
  path = '',
  projectId,
  environmentId,
}: JsonTreeNodeProps) {
  // Nodes created while an expand-all/collapse-all is already active (e.g. newly mounted
  // descendants of a node that just expanded) start at that target instead of the depth default.
  const [expanded, setExpanded] = useState(() => (expandToken !== undefined ? !!expandTarget : depth < 2))

  // Reacts only when expandToken itself changes (an Expand/Collapse-all click) on an
  // already-mounted node — freshly mounted nodes pick up the target via the initializer above,
  // so this never stomps a manual per-node toggle the user made after the last click.
  useEffect(() => {
    if (expandToken !== undefined) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- driven by an explicit user click (token bump), not a render-triggered cascade
      setExpanded(!!expandTarget)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- expandTarget is only meaningful alongside a new expandToken
  }, [expandToken])

  if (value === null || typeof value !== 'object') {
    return (
      <div className={cn('group flex items-baseline gap-1', depthClass(depth))}>
        {keyName !== undefined && (
          <span className="text-foreground font-mono text-xs shrink-0">{keyName}:</span>
        )}
        <LeafValue value={value} />
        {path && (
          <>
            <CopyValueButton value={value === null ? 'null' : String(value)} label="value" className="w-4 h-4" />
            <CopyValueButton value={path} label="JSON path" className="w-4 h-4" />
            <UseAsVariableButton
              value={value === null ? 'null' : String(value)}
              suggestedKey={suggestedVariableKey(path)}
              projectId={projectId}
              environmentId={environmentId}
              className="w-4 h-4"
            />
          </>
        )}
      </div>
    )
  }

  const entries = Array.isArray(value)
    ? (value as unknown[]).map((v, i) => ({ displayKey: `item-${i}`, path: `${path}[${i}]`, value: v }))
    : Object.entries(value as Record<string, unknown>).map(([k, v]) => ({
        displayKey: k,
        path: path ? `${path}.${k}` : k,
        value: v,
      }))

  return (
    <div className={depthClass(depth)}>
      <div className="group flex items-center gap-1">
        <button
          onClick={() => setExpanded((e) => !e)}
          aria-label={expanded ? 'Collapse' : 'Expand'}
          className={cn(
            'text-muted-foreground w-6 h-6 flex items-center justify-center shrink-0 hover:text-foreground transition-colors',
          )}
        >
          {expanded ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
        </button>
        {keyName !== undefined && (
          <span className="text-foreground font-mono text-xs">{keyName}:</span>
        )}
        {!expanded && <CollapsedSummary value={value as Record<string, unknown> | unknown[]} />}
        {path && <CopyValueButton value={path} label="JSON path" className="w-4 h-4" />}
      </div>

      {expanded && (
        <div>
          {entries.map((entry) => (
            <JsonTreeNode
              key={entry.displayKey}
              value={entry.value}
              keyName={entry.displayKey}
              depth={depth + 1}
              expandToken={expandToken}
              expandTarget={expandTarget}
              path={entry.path}
              projectId={projectId}
              environmentId={environmentId}
            />
          ))}
        </div>
      )}
    </div>
  )
}