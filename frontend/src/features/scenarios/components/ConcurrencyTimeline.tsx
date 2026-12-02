import { useRef, useState } from 'react'
import type { ScenarioThreadResult } from '@/types/scenario'
import type { ThreadTone } from '@/lib/threadTone'
import { toneClass, unjudgedStatusClass } from '@/lib/threadTone'

interface ConcurrencyTimelineProps {
  threads: ScenarioThreadResult[]
  tones?: Record<number, ThreadTone> | null
  rulesPending?: boolean
}

function statusColorClass(status: number | null): string {
  if (status === null) return 'bg-muted-foreground/40'
  return unjudgedStatusClass(status)
}

/** Renders an absolute epoch ms (already anchored to the run's own `started_at` at
 * capture time, see `ScenarioThreadResult.firedAtEpochMs`) as a wall-clock string —
 * answers "did these two threads genuinely overlap in wall-clock time" by inspection,
 * per P2-12. Must not be combined with `performance.timeOrigin` here: that value is
 * re-evaluated fresh on every page load, so pairing it with a `firedAtMs` frozen from
 * a different (earlier) session silently produces a plausible but wrong time. */
function formatWallClock(epochMs: number): string {
  const d = new Date(epochMs)
  const pad = (n: number, len = 2) => String(n).padStart(len, '0')
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`
}

/** Dense millisecond-accurate timeline: one bar per thread, positioned relative to the earliest `firedAtMs` in the step. */
export function ConcurrencyTimeline({ threads, tones, rulesPending }: ConcurrencyTimelineProps) {
  const fired = threads.filter((t) => t.firedAtMs !== null)
  // One Tab stop for the whole timeline: the arrow keys move between thread bars (roving tabindex),
  // so a 50-thread step isn't 50 Tab presses.
  const groupRef = useRef<HTMLDivElement>(null)
  const [activeThread, setActiveThread] = useState<number | null>(null)
  if (fired.length === 0) return null
  const activeIndex = fired.some((t) => t.threadIndex === activeThread) ? activeThread : fired[0].threadIndex

  function handleKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    const keys = ['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft', 'Home', 'End']
    if (!keys.includes(e.key)) return
    const bars = Array.from(groupRef.current?.querySelectorAll<HTMLElement>('[data-testid^="concurrency-bar-"]') ?? [])
    const current = bars.findIndex((bar) => bar === document.activeElement)
    if (current === -1) return
    e.preventDefault()
    const next =
      e.key === 'Home' ? 0
      : e.key === 'End' ? bars.length - 1
      : e.key === 'ArrowDown' || e.key === 'ArrowRight' ? Math.min(current + 1, bars.length - 1)
      : Math.max(current - 1, 0)
    bars[next]?.focus()
  }

  const originMs = Math.min(...fired.map((t) => t.firedAtMs as number))
  const spanEndsMs = fired.map((t) => (t.firedAtMs as number) - originMs + (t.durationMs ?? 0))
  const totalMs = Math.max(...spanEndsMs, 1)

  return (
    <div
      ref={groupRef}
      role="group"
      aria-label={`Thread timeline, ${fired.length} ${fired.length === 1 ? 'thread' : 'threads'}: arrow keys move between threads`}
      onKeyDown={handleKeyDown}
      className="flex flex-col gap-0.5 rounded-sm border border-border bg-muted/10 p-1.5"
    >
      {threads.map((thread) => {
        const relativeStartMs = thread.firedAtMs !== null ? thread.firedAtMs - originMs : null
        const durationMs = thread.durationMs ?? 0
        const leftPct = relativeStartMs !== null ? (relativeStartMs / totalMs) * 100 : 0
        const widthPct = relativeStartMs !== null ? Math.max((durationMs / totalMs) * 100, 0.75) : 0

        return (
          <div key={thread.threadIndex} className="flex items-center gap-1.5">
            <span className="w-7 shrink-0 text-right text-[10px] font-mono text-muted-foreground">
              T{thread.threadIndex + 1}
            </span>
            <div className="relative h-2.5 flex-1 rounded-sm bg-muted/20">
              {relativeStartMs !== null && (() => {
                // `firedAtEpochMs` is anchored to the run's own `started_at` at capture time —
                // falls back to the legacy (timeOrigin-based) computation only for runs persisted
                // before this field existed, so old history rows degrade rather than break.
                const firedAtWallMs =
                  thread.firedAtEpochMs ?? performance.timeOrigin + (thread.firedAtMs as number)
                const respondedAtWallMs = firedAtWallMs + durationMs
                const toneOutcome =
  tones && tones[thread.threadIndex] !== undefined
    ? tones[thread.threadIndex] === 'ok'
      ? 'rules held'
      : tones[thread.threadIndex] === 'bad'
        ? 'failed a rule'
        : 'batch rule failed'
    : null
const detail = `Thread ${thread.threadIndex + 1}: fired +${relativeStartMs.toFixed(2)}ms, ${durationMs}ms, status ${thread.responseStatus ?? '—'} · fired at ${formatWallClock(firedAtWallMs)}, responded at ${formatWallClock(respondedAtWallMs)}${toneOutcome ? ` · ${toneOutcome}` : ''}`
                return (
                  <div
                    data-testid={`concurrency-bar-${thread.threadIndex}`}
                    role="img"
                    tabIndex={thread.threadIndex === activeIndex ? 0 : -1}
                    onFocus={() => setActiveThread(thread.threadIndex)}
                    className={`absolute top-0 h-full rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring ${rulesPending ? 'bg-muted-foreground' : tones && tones[thread.threadIndex] !== undefined ? toneClass(tones[thread.threadIndex]) : statusColorClass(thread.responseStatus)}`}
                    style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                    title={detail}
                    aria-label={detail}
                  />
                )
              })()}
            </div>
            <span className="w-28 shrink-0 text-right text-[10px] font-mono text-muted-foreground">
              {relativeStartMs !== null ? `+${relativeStartMs.toFixed(1)}ms · ${durationMs}ms` : '—'}
            </span>
          </div>
        )
      })}
      <div className="flex items-center justify-between text-[10px] font-mono text-muted-foreground">
        <span>0ms</span>
        <span>{totalMs.toFixed(1)}ms</span>
      </div>
    </div>
  )
}
