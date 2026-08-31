/**
 * The Duelist hex-grid texture (ADR-023 §3.5), extended into major dark-mode panel
 * backgrounds per §4 — "full atmosphere carry-over." Dark-mode only; renders nothing in
 * Wanderer (light). Opacity is a single CSS-variable dial (`--atmosphere-texture-opacity`,
 * `index.css`) per the ADR's own implementation caution, so it can be turned down without a
 * re-implementation if it reads as noise against dense data. Render inside a `relative`
 * (ideally `isolate`) container as the first child — it's absolutely positioned with a
 * negative z-index so it paints behind normal in-flow content in that container.
 */
export function AmbientTexture() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 -z-10 hidden opacity-[var(--atmosphere-texture-opacity)] dark:block [background-image:repeating-linear-gradient(60deg,rgba(99,230,255,.5)_0_1px,transparent_1px_46px),repeating-linear-gradient(-60deg,rgba(99,230,255,.5)_0_1px,transparent_1px_46px),repeating-linear-gradient(0deg,rgba(99,230,255,.35)_0_1px,transparent_1px_46px)]"
    />
  )
}
