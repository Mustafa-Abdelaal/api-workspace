// Sketch of the pure functions a Postboy run view would need for U4 (plain JS so it runs with `node --test`,
// no packages). Not Postboy code; names and shapes are a proposal.
//
// A thread's send timing, all on ONE clock per step (client clock for a direct send read from Resource
// Timing; server clock when the relay reports it):
//   { threadIndex, sentAt, firstByteAt, status, body }    (sentAt / firstByteAt may be null = unknown)

/** Largest number of requests that were at the target at the same instant (sent, no answer yet).
 *  For intervals on a line the largest set that all overlap equals the most open at one point,
 *  so a sweep is exact. Returns null when any thread's timing is unknown: never guess. */
export function peakInFlight(threads) {
  if (threads.length === 0 || threads.some((t) => t.sentAt == null || t.firstByteAt == null)) return null
  const events = []
  for (const t of threads) { events.push([t.sentAt, 1]); events.push([t.firstByteAt, -1]) }
  events.sort((a, b) => a[0] - b[0] || a[1] - b[1]) // an answer at the same instant as a send closes first
  let open = 0, best = 0
  for (const [, delta] of events) { open += delta; best = Math.max(best, open) }
  return best
}

/** First-to-last send, in ms; null when unknown. */
export function sendSpreadMs(threads) {
  if (threads.length < 2 || threads.some((t) => t.sentAt == null)) return null
  const xs = threads.map((t) => t.sentAt)
  return Math.max(...xs) - Math.min(...xs)
}

/** How far to trust "the threads raced": 'raced' when every thread was in flight together,
 *  'partial' when only some were, 'serial' when at most one was, 'unknown' when timing is hidden. */
export function raceTrust(threads) {
  const peak = peakInFlight(threads)
  if (peak === null) return { level: 'unknown', peak: null, of: threads.length }
  if (peak >= threads.length) return { level: 'raced', peak, of: threads.length }
  if (peak <= 1) return { level: 'serial', peak, of: threads.length }
  return { level: 'partial', peak, of: threads.length }
}

/** Groups identical outcomes (status + body with volatile fields removed), smallest group first, so the
 *  odd response out is the first row. `volatile` lists top-level JSON keys to ignore (ids, timestamps). */
export function outcomeGroups(threads, volatile = []) {
  const key = (t) => {
    let body = t.body ?? ''
    try {
      const parsed = JSON.parse(body)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        for (const k of volatile) delete parsed[k]
        body = JSON.stringify(parsed, Object.keys(parsed).sort())
      }
    } catch { /* not JSON: compare as text */ }
    return `${t.status}\u0000${body}`
  }
  const groups = new Map()
  for (const t of threads) {
    const k = key(t)
    if (!groups.has(k)) groups.set(k, { status: t.status, threads: [] })
    groups.get(k).threads.push(t.threadIndex)
  }
  return [...groups.values()].sort((a, b) => a.threads.length - b.threads.length || a.status - b.status)
}
