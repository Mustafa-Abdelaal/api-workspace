import { AlertTriangle } from 'lucide-react'
import { useUIStore } from '@/lib/store'
import { useAllVariableSuggestions } from '@/hooks/useAllVariableSuggestions'
import { useGoverningEnvironment } from '@/hooks/useGoverningEnvironment'
import { emptyValueWhere } from './emptyVariableSource'

interface EmptyVariablesNoteProps {
  /** The defined-but-empty variables the last dispatched Send used and that are still empty. */
  keys: string[]
  projectId: string
}

/**
 * The Run view's warning after a Send that used empty variables (UX-variable-empty-resolves-green):
 * names each one and where it has no value, like the chip's popover, and opens the Variables
 * panel on a click. Never blocks: the request already went out.
 */
export function EmptyVariablesNote({ keys, projectId }: EmptyVariablesNoteProps) {
  const focusVariablesPanelOnKey = useUIStore((s) => s.focusVariablesPanelOnKey)
  const suggestions = useAllVariableSuggestions(projectId)
  const { environment } = useGoverningEnvironment(projectId)

  // Grouped by where the blank value comes from, in first-seen order.
  const groups = new Map<string | null, string[]>()
  for (const key of keys) {
    const where = emptyValueWhere(suggestions.find((s) => s.key === key)?.scope, environment?.name)
    groups.set(where, [...(groups.get(where) ?? []), key])
  }

  return (
    <div role="status" className="flex items-start gap-2 rounded-sm border border-amber-600/40 bg-amber-600/10 px-3 py-2 mx-3 mb-2 dark:border-amber-400/40 dark:bg-amber-400/10">
      <AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-800 dark:text-amber-400" />
      <p className="text-xs text-amber-800 dark:text-amber-400">
        {[...groups].map(([where, groupKeys]) => (
          <span key={where ?? 'session'}>
            {groupKeys.map((key, i) => (
              <span key={key}>
                {i > 0 && ', '}
                <button
                  type="button"
                  className="font-mono underline decoration-dotted underline-offset-2 hover:decoration-solid"
                  onClick={() => focusVariablesPanelOnKey(key, projectId)}
                  title={`Open the Variables panel to give ${key} a value`}
                >
                  {key}
                </button>
              </span>
            ))}
            {where === null
              ? ` ${groupKeys.length === 1 ? 'has an empty session value' : 'have empty session values'}. `
              : ` ${groupKeys.length === 1 ? 'has' : 'have'} no value in ${where}. `}
          </span>
        ))}
        Send used {keys.length === 1 ? 'an empty value' : 'empty values'}.
      </p>
    </div>
  )
}
