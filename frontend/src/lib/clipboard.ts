import { toast } from 'sonner'

export const COPY_FAILED_MESSAGE = "Couldn't copy — the browser blocked clipboard access."

/** Writes `text` to the clipboard and resolves `true` only once the browser accepted it, so a
 * caller shows its "Copied" state on success alone. A refused write (permission denied, an
 * unfocused document, no Clipboard API outside a secure context) toasts the failure here and
 * resolves `false` (2026-10-11 UX audit UX-copy-feedback-ignores-denial). */
export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    toast.error(COPY_FAILED_MESSAGE)
    return false
  }
}
