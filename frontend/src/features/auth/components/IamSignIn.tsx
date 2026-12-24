import { Building2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ApiError } from '@/lib/api'
import { signInErrorMessage } from '@/features/auth/signInError'
import { canCancelAuthorization, cancelAuthorization } from '@/lib/oauth2Authorize'

interface IamSignInProps {
  pending: boolean
  /** Another sign-in is in flight. */
  disabled: boolean
  error: Error | null
  onSignIn: () => void
}

function describe(error: Error): string {
  if (error instanceof ApiError) return error.payload.errors?.iam?.[0] ?? signInErrorMessage(error)
  return error.message
}

/** The **Login with iSupply** button under the login forms (ADR 040). */
export function IamSignIn({ pending, disabled, error, onSignIn }: IamSignInProps) {
  return (
    <div className="mt-3 space-y-2 border-t border-border pt-3">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="w-full"
        disabled={pending || disabled}
        onClick={onSignIn}
      >
        <Building2 aria-hidden="true" />
        {pending ? 'Waiting for iSupply…' : 'Login with iSupply'}
      </Button>
      {pending && canCancelAuthorization() && (
        <Button type="button" variant="ghost" size="sm" className="w-full" onClick={cancelAuthorization}>
          Cancel iSupply sign-in
        </Button>
      )}
      {error && !pending && (
        <div
          role="alert"
          className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-red-700 dark:text-destructive"
        >
          {describe(error)}
        </div>
      )}
    </div>
  )
}
