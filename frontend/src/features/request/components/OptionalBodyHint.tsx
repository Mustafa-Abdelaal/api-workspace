import { Info } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

/** An info icon next to the body switch of a GET or DELETE request: the tooltip says some servers
 *  ignore that body. An icon, not a sentence, so it adds no text to read on every such request. */
export function OptionalBodyHint({ method }: { method: string }) {
  const text = `Some servers ignore a ${method} body`
  return (
    <Tooltip>
      <TooltipTrigger
        className="ml-1 h-6 w-6 flex shrink-0 items-center justify-center rounded-md border-0 bg-transparent p-0 text-muted-foreground hover:text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={text}
      >
        <Info size={12} aria-hidden="true" />
      </TooltipTrigger>
      <TooltipContent side="bottom" align="start">
        {text}
      </TooltipContent>
    </Tooltip>
  )
}
