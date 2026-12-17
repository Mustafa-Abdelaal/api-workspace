// A quality governor in the shape of drei's PerformanceMonitor: it samples frame intervals while an
// effect plays, and after `windows` bad windows in a row it steps the level down one notch.
// It never steps up on its own within a session (no flip-flopping), and it ignores frames while
// the tab is hidden. Returns { level(), log }.
export function createGovernor({ start = 'anime', windowMs = 1000, budgetMs = 20, badShare = 0.25, windows = 2 } = {}) {
  const LEVELS = ['subtle', 'bold', 'crazy', 'anime']
  let level = start, bad = 0, gaps = [], last, windowStart
  const log = []
  ;(function loop(t) {
    if (!document.hidden && last !== undefined) gaps.push(t - last)
    last = document.hidden ? undefined : t
    windowStart ??= t
    if (t - windowStart >= windowMs) {
      const slow = gaps.filter((g) => g > budgetMs).length / Math.max(1, gaps.length)
      bad = slow > badShare ? bad + 1 : 0
      if (bad >= windows && LEVELS.indexOf(level) > 0) { level = LEVELS[LEVELS.indexOf(level) - 1]; log.push({ t: Math.round(t), level, slow: +slow.toFixed(2) }); bad = 0 }
      gaps = []; windowStart = t
    }
    requestAnimationFrame(loop)
  })(performance.now())
  return { level: () => level, log }
}
