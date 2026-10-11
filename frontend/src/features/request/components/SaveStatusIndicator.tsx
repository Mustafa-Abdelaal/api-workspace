import { Check, Loader2 } from 'lucide-react'
import { useUIStore } from '@/lib/store'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import type { DraftFieldChange } from '@/lib/endpointDraftDiff'

interface SaveStatusIndicatorProps {
  tabId: string
  /** "May edit this project" (ADR 025). A member who can't edit is never offered a save that
   * can only 403: the unsaved state reads as view-only instead (UX-readonly-save-offered). */
  canEdit: boolean
}

const EMPTY_DRAFT_CHANGES: DraftFieldChange[] = []

/** One persistent per-tab saved/saving/unsaved signal, replacing the separate
 *  dirty-dot (method/path) and explicit Save button (Auth) that previously
 *  disagreed about whether a tab's work was saved (2026-08-20 UX audit P2-2).
 *  Renders nothing until the first edit reports a status. */
export function SaveStatusIndicator({ tabId, canEdit }: SaveStatusIndicatorProps) {
  const status = useUIStore((s) => s.saveStatus[tabId])
  const changes = useUIStore((s) => s.draftChanges[tabId] ?? EMPTY_DRAFT_CHANGES)

  if (!status) return null

  if (status === 'saving') {
    return (
      <span
        className="flex items-center gap-1 text-[10px] text-muted-foreground shrink-0"
        aria-label="Saving changes"
      >
        <Loader2 size={10} className="animate-spin" />
        Saving…
      </span>
    )
  }

  if (status === 'unsaved' && !canEdit) {
    return (
      <span className="flex items-center gap-1 text-[10px] text-muted-foreground shrink-0">
        View only — changes aren&apos;t saved
      </span>
    )
  }

  if (status === 'unsaved') {
    return (
      <Tooltip>
        <TooltipTrigger
          className="flex items-center gap-1 text-[10px] text-amber-700 dark:text-amber-400 shrink-0 border-0 bg-transparent p-0 cursor-default"
          aria-label="Unsaved changes"
        >
          <span className="w-1.5 h-1.5 rounded-full bg-amber-700 dark:bg-amber-400" />
          Unsaved
        </TooltipTrigger>
        <TooltipContent side="bottom" align="end" className="max-w-sm">
          {changes.length === 0 ? (
            <p>Unsaved changes</p>
          ) : (
            <div className="flex flex-col gap-1">
              <p className="font-medium text-foreground">Changes to save:</p>
              <ul className="flex flex-col gap-0.5">
                {changes.map((c) => (
                  <li key={c.field} className="text-muted-foreground">
                    <span className="text-foreground font-medium">{c.label}:</span>{' '}
                    <span className="line-through opacity-70">{c.before}</span> → {c.after}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </TooltipContent>
      </Tooltip>
    )
  }

  return (
    <span
      className="flex items-center gap-1 text-[10px] text-muted-foreground shrink-0"
      aria-label="All changes saved"
    >
      <Check size={10} />
      Saved
    </span>
  )
}
