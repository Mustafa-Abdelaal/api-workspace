/** A throttled screen-reader summary of a step log's progress lines.
 *
 * A line looks like `[3/120] Created endpoint "A"`. With `total` steps,
 * `step = max(1, ceil(total / 10))` and the announced count is
 * `floor(done / step) * step`, so a reader hears about ten updates per import
 * instead of one per created item. Returns `Importing` before the first bucket.
 */
export function progressAnnouncement(lines: string[]): string {
  const last = lines[lines.length - 1]
  if (!last) return 'Importing'
  const match = /^\[(\d+)\/(\d+)\]/.exec(last)
  if (!match) return 'Importing'
  const done = Number(match[1])
  const total = Number(match[2])
  const step = Math.max(1, Math.ceil(total / 10))
  const bucket = Math.floor(done / step) * step
  if (bucket === 0) return 'Importing'
  return `Importing: ${bucket} of ${total}`
}
