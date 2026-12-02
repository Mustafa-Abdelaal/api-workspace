import { toast } from 'sonner'
import { playEffect } from '@/lib/sakuga'

export const COPY_FAILED_MESSAGE = "Couldn't copy — the browser blocked clipboard access."

/** Writes `text` to the clipboard and resolves `true` only once the browser accepted it, so a
 * caller shows its "Copied" state on success alone. A refused write (permission denied, an
 * unfocused document, no Clipboard API outside a secure context) toasts the failure here and
 * resolves `false` (2026-10-11 UX audit UX-copy-feedback-ignores-denial). `anchor` is the button the
 * copy came from: given, a successful copy plays the anime `copy-pop` effect on it (a refused one never does). */
export async function copyToClipboard(text: string, anchor?: Element | null): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    if (anchor) void playEffect(anchor, 'copy-pop')
    return true
  } catch {
    toast.error(COPY_FAILED_MESSAGE)
    return false
  }
}
