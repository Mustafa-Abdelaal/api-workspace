import type { ReactNode } from 'react'
import { Info } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

interface ContractSectionHeaderProps {
  /** Heading id, for the section's `aria-labelledby`. */
  id: string
  title: string
  /** What the section is for — behind an info button instead of a paragraph that never goes away. */
  info: ReactNode
  /** Inline facts after the title: the linked Resource, field counts. */
  meta?: ReactNode
  /** Section actions, right-aligned. */
  children?: ReactNode
}

/** The one header the Contract view's sections share (2026-10-04 redesign): sentence-case title,
 *  an info tooltip, meta, then actions — replaces five label styles and seven always-on helper lines. */
export function ContractSectionHeader({ id, title, info, meta, children }: ContractSectionHeaderProps) {
  return (
    <div className="flex items-center gap-x-2.5 gap-y-1 flex-wrap min-h-7">
      <h2 id={id} className="text-sm font-semibold text-foreground">
        {title}
      </h2>
      <Tooltip>
        <TooltipTrigger
          className="-ml-1 h-6 w-6 shrink-0 flex items-center justify-center rounded-md border-0 bg-transparent p-0 text-muted-foreground hover:text-foreground"
          aria-label={`About ${title.toLowerCase()}`}
          aria-describedby={`${id}-info`}
        >
          <Info size={13} aria-hidden="true" />
        </TooltipTrigger>
        <TooltipContent side="bottom" align="start" className="max-w-sm leading-relaxed">
          {info}
        </TooltipContent>
      </Tooltip>
      {/* The tooltip popup isn't linked to its trigger for assistive tech; this copy is. */}
      <span id={`${id}-info`} className="sr-only">{info}</span>
      {meta}
      {children && <div className="ml-auto flex items-center gap-1">{children}</div>}
    </div>
  )
}
