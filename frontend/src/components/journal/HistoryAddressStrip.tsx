import { AlertTriangle, ArrowRight } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { AddressNote } from '@/lib/historySettings'

/** The address without its query string: a typed API key or token must not be printed here. */
function addressWithoutQuery(address: string): string {
  const cut = address.search(/[?#]/)
  return cut === -1 ? address : address.slice(0, cut)
}

interface HistoryAddressStripProps {
  /** The address the recording went to. */
  recordedAddress: string
  /** The address Send will use, as `buildRequestPreview` resolves it; `null` before the tab has a draft. */
  address: string | null
  production: boolean
  /** With Current environment on: why the recorded address was kept instead of swapped (its host is none of the
   *  project's environments, or the selected environment has no address). Shown as an amber mark. */
  addressKept?: AddressNote | 'login-held' | null
}

const KEPT_TITLE: Record<AddressNote | 'login-held', string> = {
  'login-held': 'Address kept: it is not one of your environments (by scheme, host and port), so your login is not sent to it.',
  'not-an-environment': "Address kept: its host is not one of your environments, so Current environment did not change it and your login is not sent to it.",
  'no-current-address': 'Address kept: the selected environment has no address to swap in.',
}

/** Under a History tab's address bar, only while it matters: the address Send will use differs from the
 *  recording's (the current environment, or a path the user edited), shown as the old one struck through
 *  and the new one; or the address has no host, so Send has nowhere to go. Nothing at all otherwise. */
export function HistoryAddressStrip({ recordedAddress, address, production, addressKept = null }: HistoryAddressStripProps) {
  const hasHost = !!address && /^https?:\/\/[^/\s]/i.test(address)
  if (!hasHost) {
    if (address === null) return null
    return (
      <p
        className="flex items-center gap-1.5 px-3 h-6 border-b border-border/50 shrink-0 text-[11px] text-amber-800 dark:text-amber-400"
        title="This address has no host, so Send has nowhere to go. Select an environment that has an address, or type the full address, starting with https://."
      >
        <AlertTriangle size={11} aria-hidden="true" />
        No host
        <span className="sr-only">: this address has no host, so Send has nowhere to go. Type the full address, starting with https://, or pick the current environment.</span>
      </p>
    )
  }
  const was = addressWithoutQuery(recordedAddress)
  const now = addressWithoutQuery(address)
  if (was === now) {
    if (!addressKept) return null
    return (
      <p className="flex items-center gap-1.5 px-3 h-6 border-b border-border/50 shrink-0 text-[11px] text-amber-800 dark:text-amber-400" title={KEPT_TITLE[addressKept]}>
        <AlertTriangle size={11} aria-hidden="true" />
        Address kept
        <span className="sr-only">: {KEPT_TITLE[addressKept]}</span>
      </p>
    )
  }
  return (
    <p className="flex items-center gap-1.5 px-3 h-6 border-b border-border/50 shrink-0 min-w-0 font-mono text-[11px]" title={addressKept ? KEPT_TITLE[addressKept] : `Recorded: ${was}`}>
      <span aria-hidden="true" className="min-w-0 truncate text-muted-foreground line-through decoration-destructive/70">{was}</span>
      <ArrowRight size={10} aria-hidden="true" className="shrink-0 text-muted-foreground" />
      <span aria-hidden="true" className={cn('min-w-0 truncate', production ? 'text-red-700 dark:text-red-400' : 'text-foreground')}>{now}</span>
      {addressKept && <AlertTriangle size={10} aria-hidden="true" className="shrink-0 text-amber-800 dark:text-amber-400" />}
      <span className="sr-only">Send goes to {now}, not {was} as recorded{addressKept ? `. ${KEPT_TITLE[addressKept]}` : ''}</span>
    </p>
  )
}
