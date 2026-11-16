import type { ReactNode } from 'react'
import { Lock } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

interface NotSavedHintProps {
  /** Referenced by the controls it describes (`aria-describedby`), so a screen reader reads it too. */
  id: string
  className?: string
  /** Which edits apply to Send only, after the "Not saved: managed by sync." lead. */
  children: ReactNode
}

/** A lock for the Run view controls of a source-managed endpoint that stay editable for Send but
 *  whose values Save never writes: its method, path and query keys (ADR 038 §2, F24-RUN). The full
 *  sentence is the lock's tooltip and, hidden, the description the controls point at. */
export function NotSavedHint({ id, className, children }: NotSavedHintProps) {
  const sentence = (
    <>
      <span className="font-medium">Not saved: managed by sync.</span> {children}
    </>
  )

  return (
    <span className={cn('inline-flex shrink-0 items-center', className)}>
      <Tooltip>
        <TooltipTrigger
          className="h-6 w-6 flex items-center justify-center rounded-md border-0 bg-transparent p-0 text-muted-foreground hover:text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label="Not saved: managed by sync"
          aria-describedby={id}
        >
          <Lock size={12} aria-hidden="true" />
        </TooltipTrigger>
        <TooltipContent side="bottom" align="start" className="max-w-sm leading-relaxed">
          {sentence}
        </TooltipContent>
      </Tooltip>
      {/* The tooltip popup isn't linked to its trigger for assistive tech; this copy is. */}
      <span id={id} className="sr-only">{sentence}</span>
    </span>
  )
}
