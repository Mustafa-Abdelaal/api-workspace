// Base UI's Select/Checkbox primitives render a hidden native <input> for form
// association, already marked `aria-hidden="true"`/`tabindex="-1"` — but Chromium's
// accessibility engine still exposes it because it remains script-focusable (Base UI
// calls `.focus()` on it programmatically), which is the documented "aria-hidden must
// not be used on focusable content" trap. `inert` removes focusability itself, so the
// engine has nothing left to override the hiding for. Both primitives expose the
// hidden input via their own `inputRef` prop — no DOM traversal needed.
export function suppressHiddenNativeInput(input: HTMLInputElement | null): void {
  if (input) input.inert = true
}
