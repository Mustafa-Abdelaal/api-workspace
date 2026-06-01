import { type FormEvent, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { AuthLayout } from '@/components/auth/AuthLayout'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ApiError } from '@/lib/api'
import { useAuthStore, selectIsAuthenticated } from '@/lib/authStore'
import { SANCTUM_DEVICE_NAME } from '@/lib/constants'
import { useLogin } from '@/features/auth/queries/useAuthMutations'

export function LoginPage() {
  const isAuthenticated = useAuthStore(selectIsAuthenticated)
  const login = useLogin()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({})

  // Already authenticated — redirect away immediately
  if (isAuthenticated) {
    return <Navigate to="/workspace" replace />
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setFieldErrors({})

    login.mutate(
      { email, password, device_name: SANCTUM_DEVICE_NAME },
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
    login.isError && !(login.error instanceof ApiError && login.error.status === 422)
      ? (login.error instanceof ApiError ? login.error.payload.message : 'An unexpected error occurred.')
      : null

  return (
    <AuthLayout>
      <div className="rounded-lg border border-border bg-muted/10 p-6">
        {/* Header */}
        <div className="mb-5">
          <h1 className="text-sm font-semibold text-foreground">Sign in</h1>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Enter your credentials to access your workspace.
          </p>
        </div>

        {/* Global error (non-validation) */}
        {globalError && (
          <div className="mb-4 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {globalError}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {/* Email */}
          <div className="space-y-1.5">
            <Label htmlFor="email" className="text-xs font-medium text-muted-foreground">
              Email
            </Label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              autoFocus
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-invalid={!!fieldErrors.email}
              disabled={login.isPending}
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
              autoComplete="current-password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={!!fieldErrors.password}
              disabled={login.isPending}
            />
            {fieldErrors.password && (
              <p className="text-xs text-destructive">{fieldErrors.password[0]}</p>
            )}
          </div>

          {/* Submit */}
          <Button
            type="submit"
            size="sm"
            className="w-full bg-blue-600 hover:bg-blue-500 text-white dark:bg-blue-600 dark:hover:bg-blue-500"
            disabled={login.isPending}
          >
            {login.isPending ? 'Signing in…' : 'Sign in'}
          </Button>
        </form>

        {/* Footer link */}
        <p className="mt-4 text-center text-xs text-muted-foreground">
          Don&apos;t have an account?{' '}
          <Link to="/register" className="text-foreground underline-offset-2 hover:underline">
            Register
          </Link>
        </p>
      </div>
    </AuthLayout>
  )
}
