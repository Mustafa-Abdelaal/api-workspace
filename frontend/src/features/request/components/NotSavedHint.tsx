import type { ReactNode } from 'react'
import { Lock } from 'lucide-react'
import { cn } from '@/lib/utils'

interface NotSavedHintProps {
  /** Referenced by the controls it describes (`aria-describedby`), so a screen reader reads it too. */
  id: string
  className?: string
  /** Which edits apply to Send only, after the "Not saved: managed by sync." lead. */
  children: ReactNode
}

/** Visible caption for the Run view controls of a source-managed endpoint that stay editable for
 *  Send but whose values Save never writes: its method, path and query keys (ADR 038 §2, F24-RUN). */
export function NotSavedHint({ id, className, children }: NotSavedHintProps) {
  return (
    <p id={id} className={cn('flex items-start gap-1.5 text-[11px] leading-snug text-muted-foreground', className)}>
      <Lock size={11} className="shrink-0 mt-0.5" aria-hidden="true" />
      <span>
        <span className="font-medium text-foreground">Not saved: managed by sync.</span> {children}
      </span>
    </p>
  )
}
