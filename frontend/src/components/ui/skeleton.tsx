import { cn } from '@/lib/utils'

interface SkeletonProps {
  className?: string
}

export function Skeleton({ className }: SkeletonProps) {
  return (
    <div
      className={cn('animate-pulse rounded-sm bg-muted', className)}
      role="status"
      aria-label="Loading"
    />
  )
}
