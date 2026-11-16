import { useBaselineName } from '@/components/journal/HistoryChangesContext'
import { diffText } from '@/lib/textDiff'

/** Read-only inline diff of a raw body against the recording: old text struck
 *  through, added text highlighted. Replaces the editor while the Changes
 *  switch is on; never prints a hidden value (caller guards that). */
export function RawBodyDiff({ before, after }: { before: string; after: string }) {
  const baseline = useBaselineName()
  const segments = diffText(before, after)
  return (
    <pre
      className="font-mono text-xs whitespace-pre-wrap break-words max-h-72 overflow-auto rounded border border-border p-2"
      aria-label={`Changes from ${baseline}`}
    >
      {segments.map((segment, index) => {
        switch (segment.kind) {
          case 'same':
            return <span key={index}>{segment.text}</span>
          case 'removed':
            return (
              <del key={index} className="line-through decoration-destructive/70 bg-destructive/10">
                {segment.text}
              </del>
            )
          case 'added':
            return (
              <ins key={index} className="bg-green-500/10 text-green-800 dark:text-green-400">
                {segment.text}
              </ins>
            )
        }
      })}
    </pre>
  )
}
