import { type FormEvent, useEffect, useRef, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { AuthLayout, type AuthStageHandle } from '@/components/auth/AuthLayout'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import { ApiError } from '@/lib/api'
import { useAuthStore, selectIsAuthenticated } from '@/lib/authStore'
import { getSanctumDeviceName } from '@/lib/constants'
import { useIamLogin, useLogin } from '@/features/auth/queries/useAuthMutations'
import { IamSignIn } from '@/features/auth/components/IamSignIn'
import { signInErrorMessage } from '@/features/auth/signInError'
import { cancelAuthorization } from '@/lib/oauth2Authorize'
import { useAppConfig } from '@/hooks/useAppConfig'
import { playEffect } from '@/lib/sakuga'
import { isFirstSignInOfSession } from '@/lib/sakuga/playChrome'

type LoginTab = 'credentials' | 'token'

const BEARER_TOKEN_PASTED_MESSAGE =
  'That looks like an API bearer token. Paste the access token from Profile → Access Token.'

export function LoginPage() {
  const isAuthenticated = useAuthStore(selectIsAuthenticated)
  const stageRef = useRef<AuthStageHandle>(null)
  // Plays the stage's success light before the session is set and the route changes, then the
  // sign-in anime effect on the card (after the light, not over it); its particles live on the
  // page-wide canvas, so they carry on over the workspace the route changes to.
  async function playSignInSuccess() {
    // Asked once per sign-in so the first of the browser session is told apart from the rest.
    const first = isFirstSignInOfSession()
    await stageRef.current?.enter()
    void playEffect(stageRef.current?.card() ?? null, 'sign-in', { first })
  }
  const login = useLogin({ onBeforeEnter: playSignInSuccess })
  const iamLogin = useIamLogin({ onBeforeEnter: playSignInSuccess })
  // Leaving the page (a password sign-in got there first) ends a waiting iSupply window, so it
  // can't replace the session later.
  useEffect(() => cancelAuthorization, [])
  // Each failed attempt shakes the card and dims the disc (ADR-023 §3.7).
  const [failedAttempts, setFailedAttempts] = useState(0)
  const { data: config, isLoading: configLoading } = useAppConfig()

  const [activeTab, setActiveTab] = useState<LoginTab>('credentials')

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({})

  const [tokenValue, setTokenValue] = useState('')
  const [tokenFieldError, setTokenFieldError] = useState<string | null>(null)

  if (isAuthenticated) {
    return <Navigate to="/workspace" replace />
  }

  function handleCredentialsSubmit(e: FormEvent) {
    e.preventDefault()
    setFieldErrors({})
    login.mutate(
      { email, password, device_name: getSanctumDeviceName() },
      {
        onError: (err) => {
          setFailedAttempts((n) => n + 1)
          if (err instanceof ApiError && err.status === 422) {
            setFieldErrors(err.payload.errors ?? {})
          }
        },
      },
    )
  }

  function handleTokenSubmit(e: FormEvent) {
    e.preventDefault()
    const trimmed = tokenValue.trim()
    if (!trimmed) {
      setTokenFieldError('Token cannot be empty.')
      return
    }
    setTokenFieldError(null)
    login.mutate(
      { token: trimmed, device_name: getSanctumDeviceName() },
      {
        onError: (err) => {
          setFailedAttempts((n) => n + 1)
          if (err instanceof ApiError && err.status === 422) {
            setTokenFieldError(
              // A Sanctum bearer (`id|secret`) is what an API developer reaches for first; the
              // stored access token on Profile is plain hex, so a `|` means the wrong token.
              trimmed.includes('|')
                ? BEARER_TOKEN_PASTED_MESSAGE
                : err.payload.errors?.token?.[0] ?? 'Invalid token. Please check and try again.',
            )
          } else {
            setTokenFieldError(err instanceof ApiError ? signInErrorMessage(err) : 'An unexpected error occurred.')
          }
        },
      },
    )
  }

  const tokenPending = activeTab === 'token' && login.isPending

  const globalError =
    login.isError &&
    activeTab === 'credentials' &&
    !(login.error instanceof ApiError && login.error.status === 422)
      ? (login.error instanceof ApiError ? signInErrorMessage(login.error) : 'An unexpected error occurred.')
      : null

  return (
    <AuthLayout ref={stageRef} signingIn={login.isPending || iamLogin.isPending} failedAttempts={failedAttempts}>
      <>
        {/* Header */}
        <div className="mb-4">
          <h1 className="text-sm font-semibold text-foreground">Sign in</h1>
        </div>

        {/* Tab switcher */}
        <div className="flex items-center gap-0.5 mb-4 border-b border-border" role="tablist" aria-label="Sign-in method">
          <button
            type="button"
            role="tab"
            id="login-tab-credentials"
            aria-selected={activeTab === 'credentials'}
            aria-controls="login-panel-credentials"
            className={cn(
              'px-3 h-7 text-xs font-medium border-b-2 transition-colors',
              activeTab === 'credentials'
                ? 'border-primary text-foreground -mb-px'
                : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
            onClick={() => setActiveTab('credentials')}
          >
            Email / Password
          </button>
          <button
            type="button"
            role="tab"
            id="login-tab-token"
            aria-selected={activeTab === 'token'}
            aria-controls="login-panel-token"
            className={cn(
              'px-3 h-7 text-xs font-medium border-b-2 transition-colors',
              activeTab === 'token'
                ? 'border-primary text-foreground -mb-px'
                : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
            onClick={() => setActiveTab('token')}
          >
            Token
          </button>
        </div>

        {activeTab === 'credentials' && (
          <div role="tabpanel" id="login-panel-credentials" aria-labelledby="login-tab-credentials">
            {globalError && (
              <div className="mb-4 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-red-700 dark:text-destructive">
                {globalError}
              </div>
            )}

            <form onSubmit={handleCredentialsSubmit} noValidate className="space-y-4">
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

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="password" className="text-xs font-medium text-muted-foreground">
                    Password
                  </Label>
                  <span className="text-[11px] text-muted-foreground">
                    Forgot password? Contact your admin.
                  </span>
                </div>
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

              <Button
                type="submit"
                size="sm"
                className="w-full bg-primary text-primary-foreground hover:bg-primary/90"
                disabled={login.isPending}
              >
                {login.isPending ? 'Signing in…' : 'Sign in'}
              </Button>
            </form>
          </div>
        )}

        {activeTab === 'token' && (
          <form role="tabpanel" id="login-panel-token" aria-labelledby="login-tab-token" onSubmit={handleTokenSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="token_value" className="text-xs font-medium text-muted-foreground">
                Access Token
              </Label>
              <Input
                id="token_value"
                placeholder="Paste your access token here…"
                value={tokenValue}
                onChange={(e) => setTokenValue(e.target.value)}
                autoComplete="off"
                spellCheck={false}
                className="font-mono text-xs"
                disabled={tokenPending}
                aria-invalid={!!tokenFieldError}
                aria-describedby={tokenFieldError ? 'token_value_help token_value_error' : 'token_value_help'}
                autoFocus
              />
              <p id="token_value_help" className="text-[11px] text-muted-foreground">
                From Profile → Access Token
              </p>
            </div>
            {tokenFieldError && (
              <div
                id="token_value_error"
                role="alert"
                className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-red-700 dark:text-destructive"
              >
                {tokenFieldError}
              </div>
            )}
            <Button
              type="submit"
              size="sm"
              className="w-full bg-primary text-primary-foreground hover:bg-primary/90"
              disabled={tokenPending}
            >
              {tokenPending ? 'Validating…' : 'Sign in'}
            </Button>
          </form>
        )}

        {config?.iam_sso?.enabled && (
          <IamSignIn
            pending={iamLogin.isPending}
            disabled={login.isPending}
            error={iamLogin.error}
            onSignIn={() => {
              if (config.iam_sso) iamLogin.mutate(config.iam_sso, { onError: () => setFailedAttempts((n) => n + 1) })
            }}
          />
        )}

        <p className="text-xs text-muted-foreground text-center mt-3">
          {configLoading ? (
            // Avoid flashing "Contact your admin" before the config fetch resolves —
            // this line's content depends on it, so show nothing until it settles
            // (2026-08-30 harden pass).
            ' '
          ) : config?.registration_enabled ? (
            <>
              Don't have an account?{' '}
              <Link to="/register" className="text-primary underline-offset-2 hover:underline">
                Create one
              </Link>
            </>
          ) : (
            "Don't have an account? Contact your admin."
          )}
        </p>
      </>
    </AuthLayout>
  )
}
