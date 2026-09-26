import { Lock } from 'lucide-react'

interface RestrictedAccessNoticeProps {
  resource: string
}

/** Shared caption for read-only surfaces gated by the viewer's edit right (`my_can_edit`) — explains the restriction instead of silently omitting controls. */
export function RestrictedAccessNotice({ resource }: RestrictedAccessNoticeProps) {
  return (
    <div className="flex items-start gap-2 px-3 py-2 rounded border border-border/60 bg-muted/20 text-[11px] text-muted-foreground leading-relaxed">
      <Lock size={12} className="shrink-0 mt-0.5 text-muted-foreground" />
      <p>
        You have view-only access to this project&apos;s {resource}. Ask the project owner for edit access.
      </p>
    </div>
  )
}
