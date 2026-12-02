import { cn } from '@/lib/utils'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { ResponseTimings } from '@/types/execution'

interface ResponseTimeBadgeProps {
  durationMs: number
  timings?: ResponseTimings
  className?: string
}

/** The response time; with a breakdown on hand it opens a small table of where the time went. */
export function ResponseTimeBadge({ durationMs, timings, className }: ResponseTimeBadgeProps) {
  if (!timings) {
    return (
      <span className={cn('font-mono', className)} aria-label="Response time">
        {durationMs} ms
      </span>
    )
  }

  const rows: { label: string; ms: number; hint?: string }[] = [
    ...(timings.redirects && timings.redirects > 0
      ? [{ label: 'Redirects', ms: timings.redirects, hint: 'Earlier hops, before the final request' }]
      : []),
    { label: 'DNS', ms: timings.dns, hint: timings.direct ? undefined : 'Looked up by the Postboy server, which sends the request for you' },
    { label: 'Connect', ms: timings.connect },
    ...(timings.tls === null ? [] : [{ label: 'TLS', ms: timings.tls }]),
    { label: 'Wait', ms: timings.wait },
    { label: 'Download', ms: timings.download },
    ...(timings.other
      ? [{ label: 'Other', ms: timings.other, hint: 'Time the browser spent outside these steps, such as the CORS preflight' }]
      : []),
  ]

  return (
    <Popover>
      <PopoverTrigger
        className={cn('font-mono rounded-sm underline decoration-dotted underline-offset-2 cursor-pointer', className)}
        aria-label={`Response time ${durationMs} ms`}
        title="Time breakdown"
      >
        {durationMs} ms
      </PopoverTrigger>
      <PopoverContent className="w-44 p-2" align="start">
        <dl className="flex flex-col gap-1 text-xs font-mono">
          {rows.map((row) => (
            <div key={row.label} className="flex items-center justify-between gap-3" title={row.hint}>
              <dt className="text-muted-foreground">
                {row.label}
                {row.hint && <span className="sr-only">. {row.hint}</span>}
              </dt>
              <dd className="text-foreground">{row.ms} ms</dd>
            </div>
          ))}
        </dl>
      </PopoverContent>
    </Popover>
  )
}
