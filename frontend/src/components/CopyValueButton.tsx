import { useEffect, useRef, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { cn } from '@/lib/utils'
import { copyToClipboard } from '@/lib/clipboard'

interface CopyValueButtonProps {
  value: string
  className?: string
  /** What the button copies, used in its accessible name/tooltip — "Copy {label}". Defaults to the original "header value" wording so existing call sites are unaffected. */
  label?: string
  /** Icon size in px — 12 where the button sits beside other 12px row actions. */
  iconSize?: number
}

/** Hover-reveal copy affordance for a truncated value — mirrors the "copy response body" icon pattern. */
export function CopyValueButton({ value, className, label = 'header value', iconSize = 10 }: CopyValueButtonProps) {
  const [copied, setCopied] = useState(false)
  const revertTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  async function handleCopy() {
    if (!(await copyToClipboard(value))) return
    setCopied(true)
    if (revertTimerRef.current) clearTimeout(revertTimerRef.current)
    revertTimerRef.current = setTimeout(() => setCopied(false), 1200)
  }

  // A pending revert must not outlive the button: it would fire into an unmounted tree.
  useEffect(() => () => { if (revertTimerRef.current) clearTimeout(revertTimerRef.current) }, [])

  return (
    <button
      type="button"
      className={cn(
        'shrink-0 w-6 h-6 flex items-center justify-center opacity-0 group-hover:opacity-100 focus-visible:opacity-100 text-muted-foreground hover:text-foreground transition-colors rounded-sm',
        className,
      )}
      onClick={handleCopy}
      aria-label={`Copy ${label}`}
      title={`Copy ${label}`}
    >
      {copied ? <Check size={iconSize} className="text-emerald-500" /> : <Copy size={iconSize} />}
    </button>
  )
}
