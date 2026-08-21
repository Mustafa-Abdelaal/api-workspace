import { Check, Loader2 } from 'lucide-react'
import { useUIStore } from '@/lib/store'

interface SaveStatusIndicatorProps {
  tabId: string
}

/** One persistent per-tab saved/saving/unsaved signal, replacing the separate
 *  dirty-dot (method/path) and explicit Save button (Auth) that previously
 *  disagreed about whether a tab's work was saved (2026-08-20 UX audit P2-2).
 *  Renders nothing until the first edit reports a status. */
export function SaveStatusIndicator({ tabId }: SaveStatusIndicatorProps) {
  const status = useUIStore((s) => s.saveStatus[tabId])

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
      <span
        className="flex items-center gap-1 text-[10px] text-amber-700 dark:text-amber-400 shrink-0"
        aria-label="Unsaved changes"
      >
        <span className="w-1.5 h-1.5 rounded-full bg-amber-700 dark:bg-amber-400" />
        Unsaved
      </span>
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
