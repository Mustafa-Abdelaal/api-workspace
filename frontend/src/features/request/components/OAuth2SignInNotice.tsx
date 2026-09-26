import { Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { canCancelAuthorization, cancelAuthorization } from '@/lib/oauth2Authorize'
import { useOAuth2SignInStore } from '@/stores/oauth2SignInStore'

/**
 * Shown while an OAuth2 Authorization Code sign-in waits on the user (ADR 026 §5). The
 * browser can't tell when the popup was closed, so it offers **Cancel**; on desktop,
 * closing the sign-in window cancels.
 */
export function OAuth2SignInNotice({ className }: { className?: string }) {
  const awaiting = useOAuth2SignInStore((s) => s.activeSignIn !== null)
  if (!awaiting) return null

  const cancellable = canCancelAuthorization()
  return (
    <div role="status" className={cn('flex items-center gap-2 text-[11px] text-muted-foreground', className)}>
      <Loader2 size={12} className="animate-spin shrink-0" aria-hidden="true" />
      <span className="flex-1 min-w-0">
        {cancellable
          ? 'Waiting for you to sign in — finish in the popup window…'
          : 'Waiting for you to sign in — close the sign-in window to cancel…'}
      </span>
      {cancellable && (
        <Button variant="ghost" size="sm" className="h-6 px-2 text-[11px]" onClick={cancelAuthorization}>
          Cancel sign-in
        </Button>
      )}
    </div>
  )
}
