import { useId, useState } from 'react'
import { AlertTriangle, Check, Copy } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { copyToClipboard } from '@/lib/clipboard'
import type { ImportChangeGroup, ImportPlanChange, ImportPlanFolder } from '@/lib/importPostman'

const GROUPS: Array<{ group: ImportChangeGroup; label: string }> = [
  { group: 'dropped', label: 'Dropped' },
  { group: 'changed', label: 'Changed' },
  { group: 'caveat', label: 'Kept with a caveat' },
]

/** Names shown per line before "and N more". */
const COLLAPSED_SUBJECT_COUNT = 5

interface ChangeLine {
  what: string
  subjects: string[]
}

interface ChangeGroup {
  group: ImportChangeGroup
  label: string
  lines: ChangeLine[]
}

/** `Admin / Login` — a request or folder's name behind its parent folder's, when it has one. */
function qualifiedSubject(change: ImportPlanChange, folders: Map<string, ImportPlanFolder>): string {
  const folder = change.folderId === null ? undefined : folders.get(change.folderId)
  // A folder's own change carries its own id: name its parent instead.
  const parent = change.endpointId === null ? (folder?.parentId ? folders.get(folder.parentId) : undefined) : folder
  return parent ? `${parent.name} / ${change.subject}` : change.subject
}

/** The changes grouped Dropped · Changed · Kept with a caveat, then by what happens, in plan order.
 *  Each request or folder is listed once per line; same-named ones get their folder's name. */
function groupImportChanges(changes: ImportPlanChange[], folderList: ImportPlanFolder[]): ChangeGroup[] {
  const folders = new Map(folderList.map((f) => [f._id, f]))
  return GROUPS.flatMap(({ group, label }) => {
    const byWhat = new Map<string, Map<string, ImportPlanChange>>()
    for (const change of changes) {
      if (change.group !== group) continue
      const entries = byWhat.get(change.what) ?? new Map<string, ImportPlanChange>()
      entries.set(JSON.stringify([change.endpointId, change.folderId, change.subject]), change)
      byWhat.set(change.what, entries)
    }
    const lines = [...byWhat].map(([what, entries]) => {
      const list = [...entries.values()]
      const clashes = (subject: string) => list.filter((c) => c.subject === subject).length > 1
      return { what, subjects: list.map((c) => (clashes(c.subject) ? qualifiedSubject(c, folders) : c.subject)) }
    })
    return lines.length > 0 ? [{ group, label, lines }] : []
  })
}

/** The report as plain text, for "Copy list". */
function formatImportChanges(heading: string, groups: ChangeGroup[]): string {
  const sections = groups.map(({ label, lines }) =>
    [label, ...lines.map((line) => `- ${line.what}\n  ${line.subjects.join(', ')}`)].join('\n'))
  return [heading, ...sections].join('\n\n')
}

interface ImportChangesReportProps {
  /** "What changes" in the preview, "What changed" once imported. */
  heading: string
  /** The collection's name, for the copied text. */
  collectionName: string
  changes: ImportPlanChange[]
  /** The plan's folders, to tell same-named requests apart. */
  folders: ImportPlanFolder[]
}

/** What a Postman import leaves out or imports differently, per request (UX-import-silent-changes). */
export function ImportChangesReport({ heading, collectionName, changes, folders }: ImportChangesReportProps) {
  const headingId = useId()
  const [copied, setCopied] = useState(false)
  const groups = groupImportChanges(changes, folders)
  if (groups.length === 0) return null

  async function handleCopy(anchor: Element) {
    if (!(await copyToClipboard(formatImportChanges(collectionName === '' ? heading : `${heading} — ${collectionName}`, groups), anchor))) return
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <section aria-labelledby={headingId} className="rounded-md border border-border bg-muted/20 p-3 flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <h3 id={headingId} className="flex items-center gap-1.5 text-[10px] uppercase tracking-wide text-muted-foreground">
          <AlertTriangle size={12} className="shrink-0 text-amber-700 dark:text-amber-400" aria-hidden="true" />
          {heading}
        </h3>
        <Button type="button" variant="ghost" size="sm" className="h-6 gap-1 px-2 text-xs" onClick={(e) => void handleCopy(e.currentTarget)}>
          {copied ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
          {copied ? 'Copied' : 'Copy list'}
        </Button>
      </div>
      {groups.map(({ group, label, lines }) => (
        <div key={group} className="flex flex-col gap-1">
          <p className="text-xs font-medium text-foreground">{label}</p>
          <ul aria-label={label} className="flex flex-col gap-1.5">
            {lines.map((line) => <ChangeLineItem key={line.what} line={line} />)}
          </ul>
        </div>
      ))}
    </section>
  )
}

function ChangeLineItem({ line }: { line: ChangeLine }) {
  const [expanded, setExpanded] = useState(false)
  const collapsible = line.subjects.length > COLLAPSED_SUBJECT_COUNT
  const shown = collapsible && !expanded ? line.subjects.slice(0, COLLAPSED_SUBJECT_COUNT) : line.subjects
  return (
    <li className="flex flex-col text-xs leading-snug">
      <span className="text-foreground">{line.what}</span>
      <span className="text-muted-foreground">
        {shown.join(', ')}
        {collapsible && (
          <>
            {' '}
            <Button
              type="button"
              variant="link"
              size="sm"
              className="h-auto p-0 text-xs"
              aria-expanded={expanded}
              onClick={() => setExpanded((v) => !v)}
            >
              {expanded ? 'Show fewer' : `and ${line.subjects.length - COLLAPSED_SUBJECT_COUNT} more`}
            </Button>
          </>
        )}
      </span>
    </li>
  )
}
