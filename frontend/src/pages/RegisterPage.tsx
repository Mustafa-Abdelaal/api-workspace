import { type FormEvent, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { AuthLayout } from '@/components/auth/AuthLayout'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ApiError } from '@/lib/api'
import { useAuthStore, selectIsAuthenticated } from '@/lib/authStore'
import { useRegister } from '@/features/auth/queries/useAuthMutations'
import { useAppConfig } from '@/hooks/useAppConfig'

function validateRegisterForm(
  name: string,
  email: string,
  password: string,
  passwordConfirmation: string,
): Record<string, string[]> {
  const errors: Record<string, string[]> = {}

  if (!name.trim()) errors.name = ['The name field is required.']
  if (!email.trim()) errors.email = ['The email field is required.']

  if (!password) {
    errors.password = ['The password field is required.']
  } else if (password.length < 8) {
    errors.password = ['The password field must be at least 8 characters.']
  }

  if (password && password !== passwordConfirmation) {
    errors.password_confirmation = ['The password confirmation does not match.']
  }

  return errors
}

export function RegisterPage() {
  const isAuthenticated = useAuthStore(selectIsAuthenticated)
  const register = useRegister()
  const { data: config, isLoading: configLoading, isError: configError } = useAppConfig()

  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [passwordConfirmation, setPasswordConfirmation] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({})

  // Already authenticated — redirect away immediately
  if (isAuthenticated) {
    return <Navigate to="/workspace" replace />
  }

  // Previously the full functional-looking register form rendered for the duration of
  // this one fetch (the redirect-if-disabled check below is a no-op while `configLoading`
  // is true) — not exploitable since the backend enforces invite-only regardless, but it
  // read as a flash of the wrong page (2026-08-30 harden pass).
  if (configLoading) {
    return (
      <AuthLayout>
        <div className="rounded-lg border border-border bg-muted/10 p-6 h-64 flex items-center justify-center text-xs text-muted-foreground">
          Loading…
        </div>
      </AuthLayout>
    )
  }

  // A failed config fetch previously left `config` as `undefined` forever, which
  // `!config?.registration_enabled` treats identically to "registration is intentionally
  // disabled" — a genuine outage and a deliberate admin setting looked the same.
  if (configError) {
    return (
      <AuthLayout>
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-6 text-xs text-red-700 dark:text-destructive">
          Couldn&rsquo;t load configuration. Try again, or{' '}
          <Link to="/login" className="underline underline-offset-2">sign in</Link> if you already have an account.
        </div>
      </AuthLayout>
    )
  }

  if (!config?.registration_enabled) {
    return <Navigate to="/login" replace />
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault()

    const errors = validateRegisterForm(name, email, password, passwordConfirmation)
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors)
      return
    }

    setFieldErrors({})

    register.mutate(
      { name, email, password, password_confirmation: passwordConfirmation },
      {
        onError: (err) => {
          if (err instanceof ApiError && err.status === 422) {
            setFieldErrors(err.payload.errors ?? {})
          }
        },
      },
    )
  }

  const globalError =
    register.isError && !(register.error instanceof ApiError && register.error.status === 422)
      ? (register.error instanceof ApiError
          ? register.error.payload.message
          : 'An unexpected error occurred.')
      : null

  return (
    <AuthLayout>
      <div className="rounded-lg border border-border bg-muted/10 p-6">
        {/* Header */}
        <div className="mb-5">
          <h1 className="text-sm font-semibold text-foreground">Create account</h1>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Start managing your API contracts.
          </p>
        </div>

        {/* Global error (non-validation) */}
        {globalError && (
          <div className="mb-4 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-red-700 dark:text-destructive">
            {globalError}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {/* Name */}
          <div className="space-y-1.5">
            <Label htmlFor="name" className="text-xs font-medium text-muted-foreground">
              Name
            </Label>
            <Input
              id="name"
              type="text"
              autoComplete="name"
              autoFocus
              placeholder="Your name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-invalid={!!fieldErrors.name}
              disabled={register.isPending}
            />
            {fieldErrors.name && (
              <p className="text-xs text-destructive">{fieldErrors.name[0]}</p>
            )}
          </div>

          {/* Email */}
          <div className="space-y-1.5">
            <Label htmlFor="email" className="text-xs font-medium text-muted-foreground">
              Email
            </Label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-invalid={!!fieldErrors.email}
              disabled={register.isPending}
            />
            {fieldErrors.email && (
              <p className="text-xs text-destructive">{fieldErrors.email[0]}</p>
            )}
          </div>

          {/* Password */}
          <div className="space-y-1.5">
            <Label htmlFor="password" className="text-xs font-medium text-muted-foreground">
              Password
            </Label>
            <Input
              id="password"
              type="password"
              autoComplete="new-password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={!!fieldErrors.password}
              disabled={register.isPending}
            />
            <p className="text-[11px] text-muted-foreground">Must be at least 8 characters.</p>
            {fieldErrors.password && (
              <p className="text-xs text-destructive">{fieldErrors.password[0]}</p>
            )}
          </div>

          {/* Confirm password */}
          <div className="space-y-1.5">
            <Label
              htmlFor="password_confirmation"
              className="text-xs font-medium text-muted-foreground"
            >
              Confirm password
            </Label>
            <Input
              id="password_confirmation"
              type="password"
              autoComplete="new-password"
              placeholder="••••••••"
              value={passwordConfirmation}
              onChange={(e) => setPasswordConfirmation(e.target.value)}
              aria-invalid={!!fieldErrors.password_confirmation}
              disabled={register.isPending}
            />
            {fieldErrors.password_confirmation && (
              <p className="text-xs text-destructive">{fieldErrors.password_confirmation[0]}</p>
            )}
          </div>

          {/* Submit */}
          <Button
            type="submit"
            size="sm"
            className="w-full bg-blue-600 hover:bg-blue-500 text-white dark:bg-blue-600 dark:hover:bg-blue-500"
            disabled={register.isPending}
          >
            {register.isPending ? 'Creating account…' : 'Create account'}
          </Button>
        </form>

        {/* Trust signal */}
        <p className="mt-3 text-center text-[11px] text-muted-foreground">
          By creating an account, you agree to our{' '}
          <a
            href="#"
            onClick={(e) => e.preventDefault()}
            className="underline-offset-2 hover:underline"
          >
            Terms of Service
          </a>{' '}
          and{' '}
          <a
            href="#"
            onClick={(e) => e.preventDefault()}
            className="underline-offset-2 hover:underline"
          >
            Privacy Policy
          </a>
          .
        </p>

        {/* Footer link */}
        <p className="mt-4 text-center text-xs text-muted-foreground">
          Already have an account?{' '}
          <Link to="/login" className="text-foreground underline-offset-2 hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </AuthLayout>
  )
}
