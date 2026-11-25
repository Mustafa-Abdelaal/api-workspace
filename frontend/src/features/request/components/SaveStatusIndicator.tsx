import { useEffect, useId, useRef } from 'react'
import { Check, Lock, Loader2 } from 'lucide-react'
import { useUIStore } from '@/lib/store'
import type { SaveStatus } from '@/lib/store'
import { playEffect } from '@/lib/sakuga'
import { useProjectList } from '@/features/projects/queries/useProjectList'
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
  // A viewer on an endpoint tab keeps local edits (they still send) but can never save
  // them, so nothing about the tab is "unsaved": no dot, no close prompt, no leave
  // warning. Reads the tab's type from the store and its project from the query list,
  // the way TabBar's TabCloseButton does — `!!project` keeps the lock from flashing
  // while the project list loads (`canEditProject(undefined)` is false).
  const tab = useUIStore((s) => s.openTabs.find((t) => t.id === tabId))
  const { data: projects } = useProjectList()
  const project = projects?.find((p) => p.id === tab?.projectId)
  const viewOnly = tab?.type === 'endpoint' && !!project && !canEdit
  // Hooks run unconditionally: `useId()` is called here even though the id is only
  // used by the view-only branch, so the hook order never changes between renders.
  const descId = `${useId()}-desc`
  const savedRef = useRef<HTMLSpanElement>(null)
  // The tab and status seen on the previous render: only a real Save (the one action that sets
  // 'saving') finishing fires, and a tab switch never does.
  const previous = useRef<{ tabId: string; status: SaveStatus | undefined }>({ tabId, status: undefined })

  useEffect(() => {
    const before = previous.current
    previous.current = { tabId, status }
    if (before.tabId !== tabId) return
    if (before.status === 'saving' && status === 'saved') void playEffect(savedRef.current, 'save')
  }, [tabId, status])

  if (viewOnly) {
    return (
      <>
        <Tooltip>
          <TooltipTrigger
            aria-label="View only"
            aria-describedby={descId}
            className="inline-flex self-start items-center gap-1 text-[11px] text-muted-foreground border-0 bg-transparent p-0 cursor-default"
          >
            <Lock size={12} aria-hidden="true" />
            View only
          </TooltipTrigger>
          <TooltipContent side="bottom" align="start" className="max-w-sm">
            <p className="text-xs text-muted-foreground">You can send and edit here, but changes are not saved.</p>
          </TooltipContent>
        </Tooltip>
        {/* The tooltip popup isn't linked to its trigger for assistive tech; this copy is. */}
        <span id={descId} className="sr-only">
          You can send and edit here, but changes are not saved.
        </span>
      </>
    )
  }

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
      ref={savedRef}
      className="flex items-center gap-1 text-[10px] text-muted-foreground shrink-0"
      aria-label="All changes saved"
    >
      <Check size={10} />
      Saved
    </span>
  )
}
