import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, Copy } from 'lucide-react'
import { cn } from '@/lib/utils'
import { copyToClipboard } from '@/lib/clipboard'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'

interface CopyValueButtonProps {
  value: string
  className?: string
  /** What the button copies, used in its accessible name/tooltip — "Copy {label}". Defaults to the original "header value" wording so existing call sites are unaffected. */
  label?: string
  /** Icon size in px — 12 where the button sits beside other 12px row actions. */
  iconSize?: number
  /** A second thing to copy, offered in a small menu beside the button ("More copy options") instead of a second copy icon. */
  alsoCopy?: { label: string; value: string }
  /** Told when that menu opens or closes, so a parent that mounts this button only on hover can keep it mounted while the menu is open. */
  onMenuOpenChange?: (open: boolean) => void
}

/** Hover-reveal copy affordance for a truncated value — mirrors the "copy response body" icon pattern. */
export function CopyValueButton({ value, className, label = 'header value', iconSize = 10, alsoCopy, onMenuOpenChange }: CopyValueButtonProps) {
  const [copied, setCopied] = useState(false)
  const revertTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // The anime copy pop lands on the copy button, also for a copy picked from its menu (the item is gone by then).
  const buttonRef = useRef<HTMLButtonElement>(null)

  async function handleCopy(text: string) {
    if (!(await copyToClipboard(text, buttonRef.current))) return
    setCopied(true)
    if (revertTimerRef.current) clearTimeout(revertTimerRef.current)
    revertTimerRef.current = setTimeout(() => setCopied(false), 1200)
  }

  // A pending revert must not outlive the button: it would fire into an unmounted tree.
  useEffect(() => () => { if (revertTimerRef.current) clearTimeout(revertTimerRef.current) }, [])

  const button = (
    <button
      ref={buttonRef}
      type="button"
      className={cn(
        'shrink-0 w-6 h-6 flex items-center justify-center opacity-0 group-hover:opacity-100 focus-visible:opacity-100 text-muted-foreground hover:text-foreground transition-colors rounded-sm',
        className,
      )}
      onClick={() => void handleCopy(value)}
      aria-label={`Copy ${label}`}
      title={`Copy ${label}`}
    >
      {copied ? <Check size={iconSize} className="text-emerald-500" /> : <Copy size={iconSize} />}
    </button>
  )
  if (!alsoCopy) return button

  return (
    <>
      {button}
      <DropdownMenu onOpenChange={onMenuOpenChange}>
        <DropdownMenuTrigger
          className={cn(
            'shrink-0 w-6 h-6 flex items-center justify-center opacity-0 group-hover:opacity-100 focus-visible:opacity-100 data-popup-open:opacity-100 text-muted-foreground hover:text-foreground transition-colors rounded-sm',
            className,
          )}
          aria-label="More copy options"
          title="More copy options"
        >
          <ChevronDown size={iconSize - 3} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuItem onClick={() => void handleCopy(alsoCopy.value)}>
            <Copy size={12} className="shrink-0" />
            Copy {alsoCopy.label}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  )
}
