import { type FormEvent, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { AuthLayout } from '@/components/auth/AuthLayout'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ApiError } from '@/lib/api'
import { useAuthStore, selectIsAuthenticated } from '@/lib/authStore'
import { useRegister } from '@/features/auth/queries/useAuthMutations'

export function RegisterPage() {
  const isAuthenticated = useAuthStore(selectIsAuthenticated)
  const register = useRegister()

  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [passwordConfirmation, setPasswordConfirmation] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({})

  if (import.meta.env.VITE_REGISTRATION_ENABLED !== 'true') {
    return <Navigate to="/login" replace />
  }

  // Already authenticated — redirect away immediately
  if (isAuthenticated) {
    return <Navigate to="/workspace" replace />
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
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
          <div className="mb-4 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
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
