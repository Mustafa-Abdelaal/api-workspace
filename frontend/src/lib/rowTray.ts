/**
 * A sidebar row's hover action tray. It takes no width at rest, so the hidden actions neither
 * squeeze the name nor take clicks (UI-01). On hover or focus it takes its width in one step (the
 * row re-lays out once, not on every frame) and the actions fade and slide in. Each row adds its
 * own `group-hover:w-*` and `group-focus-within:w-*`.
 *
 * On touch screens a tap on the name focuses it between press and release, so the width step is
 * delayed there: without the delay the tray slides under the finger and swallows the tap.
 */
export const ROW_TRAY_CLASS =
  'shrink-0 overflow-hidden items-center gap-0.5 pl-1 w-0 opacity-0 translate-x-2 transition-[translate,opacity] duration-150 group-hover:translate-x-0 group-hover:opacity-100 group-focus-within:translate-x-0 group-focus-within:opacity-100 motion-reduce:translate-x-0 motion-reduce:transition-none [@media(pointer:coarse)]:[transition:width_0s_linear_100ms]!'
