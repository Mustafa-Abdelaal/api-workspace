import { joinEnvironmentNames } from '@/lib/sourcePresence'
import { fieldNoteLabels, type AlsoOnGroup, type FieldEnvironmentNote } from '@/lib/sourceFieldDiff'

/** A field's differences across Source Sync environments (ADR 031 §7): "on: development",
 *  "not on: production", "production: string". */
export function FieldEnvironmentNoteChips({ note }: { note: FieldEnvironmentNote }) {
  return (
    <span className="flex flex-wrap items-center gap-1 min-w-0">
      {fieldNoteLabels(note).map((label) => (
        <span
          key={label}
          className="h-4 px-1 inline-flex items-center rounded-sm border border-yellow-700/40 text-[10px] font-medium text-yellow-700 dark:border-yellow-400/40 dark:text-yellow-400 whitespace-nowrap"
        >
          {label}
        </span>
      ))}
    </span>
  )
}

/** Fields another environment's contract has that the table doesn't, because a different environment
 *  pushed last: "Also on development: `wallet` (string)". */
export function AlsoOnEnvironments({ groups }: { groups: AlsoOnGroup[] }) {
  if (groups.length === 0) return null

  return (
    <ul className="flex flex-col gap-0.5 px-2 pt-1" aria-label="Fields on other environments">
      {groups.map((group) => (
        <li key={group.envs.map((e) => e.id).join(',')} className="text-[11px] text-muted-foreground">
          <span className="font-medium text-yellow-700 dark:text-yellow-400">
            Also on {joinEnvironmentNames(group.envs)}:
          </span>{' '}
          {group.fields.map((field, i) => (
            <span key={field.name}>
              {i > 0 && ', '}
              <span className="font-mono text-foreground/80">{field.name}</span> ({field.type})
            </span>
          ))}
        </li>
      ))}
    </ul>
  )
}
