import { BadgeCheck } from 'lucide-react'
import { cn } from '@/lib/utils'

interface VerifiedBadgeProps {
  className?: string
  size?: number
  title?: string
}

export function VerifiedBadge({ className, size = 12, title = 'Verified project' }: VerifiedBadgeProps) {
  return (
    <span className="inline-flex shrink-0" title={title}>
      <BadgeCheck size={size} className={cn('text-blue-700 dark:text-blue-400', className)} aria-hidden />
      <span className="sr-only">{title}</span>
    </span>
  )
}
