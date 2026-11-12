import { useId, type ReactNode } from 'react'
import { Info } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

interface InfoTipProps {
  /** What the tip is about, e.g. "username": names the trigger for assistive tech ("About username"). */
  label: string
  /** The explanation: shown on hover or focus. */
  children: ReactNode
  className?: string
}

/** A small info icon whose hover/focus tooltip holds the explanation that would otherwise be a
 *  sentence on screen (owner preference 23: icon, one to three words, tooltip). */
export function InfoTip({ label, children, className }: InfoTipProps) {
  const id = useId()
  return (
    <>
      <Tooltip>
        <TooltipTrigger
          type="button"
          aria-label={`About ${label}`}
          aria-describedby={id}
          className={cn(
            'h-6 w-6 shrink-0 inline-flex items-center justify-center rounded-md border-0 bg-transparent p-0 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            className,
          )}
        >
          <Info size={12} aria-hidden="true" />
        </TooltipTrigger>
        <TooltipContent side="bottom" align="start" className="max-w-sm leading-relaxed">
          {children}
        </TooltipContent>
      </Tooltip>
      {/* The tooltip popup isn't linked to its trigger for assistive tech; this copy is. */}
      <div id={id} className="sr-only">{children}</div>
    </>
  )
}
