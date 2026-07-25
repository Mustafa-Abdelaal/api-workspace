import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuthStore } from '@/lib/authStore'
import { useChangePassword } from '@/hooks/useChangePassword'
import { ApiError } from '@/lib/api'

export function ActivatePasswordPage() {
  const user = useAuthStore((s) => s.user)
  const setUser = useAuthStore((s) => s.setUser)
  const navigate = useNavigate()
  const changePassword = useChangePassword()

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [errors, setErrors] = useState<Record<string, string[]>>({})

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setErrors({})
    changePassword.mutate(
      { current_password: currentPassword, password: newPassword, password_confirmation: confirmPassword },
      {
        onSuccess: () => {
          if (user) setUser({ ...user, must_change_password: false })
          navigate('/workspace')
        },
        onError: (err) => {
          if (err instanceof ApiError && err.status === 422) {
            setErrors(err.payload.errors ?? {})
          }
        },
      },
    )
  }

  return (
    <div className="min-h-screen bg-background text-foreground flex items-center justify-center px-4">
      <div className="w-full max-w-sm rounded-lg border border-border bg-muted/10 p-6">
        <h1 className="text-sm font-semibold mb-1">Set your password</h1>
        <p className="text-xs text-muted-foreground mb-4">
          You're signing in with a temporary password. Re-enter it below to confirm, then choose a new one — you
          won't be able to use the rest of the app until you do.
        </p>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="current_password" className="text-xs text-muted-foreground">
              Confirm Temporary Password
            </Label>
            <Input
              id="current_password"
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="h-8 text-xs"
              disabled={changePassword.isPending}
              autoFocus
            />
            {errors.current_password && (
              <p className="text-xs text-destructive">{errors.current_password[0]}</p>
            )}
          </div>
          <div className="space-y-1">
            <Label htmlFor="new_password" className="text-xs text-muted-foreground">
              New Password
            </Label>
            <Input
              id="new_password"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="h-8 text-xs"
              disabled={changePassword.isPending}
            />
            {errors.password && <p className="text-xs text-destructive">{errors.password[0]}</p>}
          </div>
          <div className="space-y-1">
            <Label htmlFor="confirm_password" className="text-xs text-muted-foreground">
              Confirm Password
            </Label>
            <Input
              id="confirm_password"
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="h-8 text-xs"
              disabled={changePassword.isPending}
            />
            {errors.password_confirmation && (
              <p className="text-xs text-destructive">{errors.password_confirmation[0]}</p>
            )}
          </div>
          {changePassword.isError &&
            !(changePassword.error instanceof ApiError && changePassword.error.status === 422) && (
              <p className="text-xs text-destructive">
                {changePassword.error instanceof ApiError
                  ? changePassword.error.payload.message
                  : 'Failed to set password.'}
              </p>
            )}
          <Button type="submit" size="sm" className="h-7 px-3 text-xs w-full" disabled={changePassword.isPending}>
            {changePassword.isPending ? 'Saving…' : 'Set password'}
          </Button>
        </form>
      </div>
    </div>
  )
}
