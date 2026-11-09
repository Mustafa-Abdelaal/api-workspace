import { changeLineKey, changeLineText, type RequestChangeLine } from '@/lib/requestChanges'

/** Presentational list of the change lines a History "Load into Run" produced. No store,
 *  no state — U4 reuses it for the Undo-per-line variant. `label` is the list's accessible name. */
export function RequestChangeList({ lines, label = 'What changed' }: { lines: RequestChangeLine[]; label?: string }) {
  return (
    <ul aria-label={label} className="list-disc list-inside text-xs text-muted-foreground sm:text-sm">
      {lines.map((line) => (
        <li key={changeLineKey(line)}>{changeLineText(line)}</li>
      ))}
    </ul>
  )
}
