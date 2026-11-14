import { progressAnnouncement } from '@/lib/progressAnnouncement'

/** Visually hidden status the screen reader announces while a step log runs.
 * Pure function of its props: no state, no effects. The summary behind it is
 * `progressAnnouncement` from `@/lib/progressAnnouncement`, so other step logs
 * can reuse it without importing a component. This file exports one component
 * only, which React fast refresh requires (eslint `react-refresh/only-export-components`).
 */
export function ProgressAnnouncement({ lines }: { lines: string[] }) {
  return <div role="status" className="sr-only">{progressAnnouncement(lines)}</div>
}
