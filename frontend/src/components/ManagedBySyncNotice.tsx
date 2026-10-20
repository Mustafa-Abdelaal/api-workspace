import type { ReactNode } from 'react'
import { Lock } from 'lucide-react'

interface ManagedBySyncNoticeProps {
  id?: string
  /** What is read-only and why, after the "From OpenAPI, managed by sync." lead. */
  children: ReactNode
}

/** Caption for the read-only source layer of a source-managed row (ADR 038 §2): says why its
 *  controls are locked instead of silently omitting them, like `RestrictedAccessNotice`. */
export function ManagedBySyncNotice({ id, children }: ManagedBySyncNoticeProps) {
  return (
    <div
      id={id}
      className="flex items-start gap-2 px-3 py-2 rounded border border-border/60 bg-muted/20 text-[11px] text-muted-foreground leading-relaxed"
    >
      <Lock size={12} className="shrink-0 mt-0.5 text-muted-foreground" aria-hidden="true" />
      <p>
        <span className="font-medium text-foreground">From OpenAPI, managed by sync.</span> {children}
      </p>
    </div>
  )
}
