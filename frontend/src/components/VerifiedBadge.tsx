import { useId } from 'react'
import { cn } from '@/lib/utils'

interface VerifiedBadgeProps {
  className?: string
  size?: number
  title?: string
}

// Two-tone "social verified" treatment of lucide's badge-check silhouette (scalloped
// seal + checkmark) — the outline-only lucide icon reads as a generic status glyph at
// small sizes, so the seal is filled solid with a blue gradient and the checkmark is
// cut in as a white stroke on top, matching the filled-seal convention used by
// Twitter/X, Instagram, and LinkedIn's verification marks. The gradient needs a
// per-instance id (via useId) since multiple badges can render in the same document
// (e.g. several verified projects in the sidebar) and `url(#id)` fill references
// resolve against the whole document, not per-<svg> — a shared literal id would make
// every badge after the first render invisible or wrong in some browsers.
export function VerifiedBadge({ className, size = 14, title = 'Verified project' }: VerifiedBadgeProps) {
  const gradientId = useId()

  return (
    <span className="inline-flex shrink-0" title={title}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        className={cn('shrink-0 drop-shadow-[0_1px_1.5px_rgba(29,78,216,0.45)]', className)}
        aria-hidden
      >
        <defs>
          <linearGradient id={gradientId} x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#60a5fa" />
            <stop offset="100%" stopColor="#1d4ed8" />
          </linearGradient>
        </defs>
        <path
          d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z"
          fill={`url(#${gradientId})`}
        />
        <path
          d="m9 12 2 2 4-4"
          fill="none"
          stroke="white"
          strokeWidth={2.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span className="sr-only">{title}</span>
    </span>
  )
}
