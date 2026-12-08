import { useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Check, Copy, Eye, EyeOff, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuthStore } from '@/lib/authStore'
import { useProjectList } from '@/features/projects/queries/useProjectList'
import { useUpdateProfile } from '@/hooks/useUpdateProfile'
import { useChangePassword } from '@/hooks/useChangePassword'
import { useRegenerateToken } from '@/hooks/useRegenerateToken'
import { useGuardedLogout } from '@/hooks/useGuardedLogout'
import { ApiError } from '@/lib/api'
import { ShortcutsDialog } from '@/components/ShortcutsDialog'
import { AnimeEffectsSettings } from '@/components/AnimeEffectsSettings'
import { AccountMenu } from '@/components/AccountMenu'
import { copyToClipboard } from '@/lib/clipboard'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

const DEVICES_HINT = 'Signed in with iSupply: no access token to copy. Signs out every other device.'

export function ProfilePage() {
  const user = useAuthStore((s) => s.user)
  const accessToken = useAuthStore((s) => s.accessToken)
  const isIamSession = useAuthStore((s) => s.isIamSession)
  const { data: projects = [] } = useProjectList()
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const accountTriggerRef = useRef<HTMLButtonElement>(null)
  const { logout, isPending: isLoggingOut, dialog: logoutDialog } = useGuardedLogout(accountTriggerRef)

  const updateProfile = useUpdateProfile()
  const changePassword = useChangePassword()
  const regenerateToken = useRegenerateToken()

  const [name, setName] = useState(user?.name ?? '')
  const [email, setEmail] = useState(user?.email ?? '')
  const [profileErrors, setProfileErrors] = useState<Record<string, string[]>>({})

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordErrors, setPasswordErrors] = useState<Record<string, string[]>>({})
  const [passwordSuccess, setPasswordSuccess] = useState(false)

  const [showToken, setShowToken] = useState(false)
  const [copied, setCopied] = useState(false)
  const maskedToken = accessToken ? `${accessToken.slice(0, 8)}${'•'.repeat(24)}` : '—'

  const regenerateButton = (
    <Button
      variant="outline"
      size="sm"
      className="h-7 px-3 text-xs gap-1.5"
      onClick={() => regenerateToken.mutate()}
      disabled={regenerateToken.isPending}
    >
      <RefreshCw size={12} />
      {isIamSession
        ? regenerateToken.isPending ? 'Signing out…' : 'Sign out other devices'
        : regenerateToken.isPending ? 'Regenerating…' : 'Regenerate Token'}
    </Button>
  )

  function handleProfileSubmit(e: FormEvent) {
    e.preventDefault()
    setProfileErrors({})
    updateProfile.mutate(
      { name, email },
      {
        onError: (err) => {
          if (err instanceof ApiError && err.status === 422) {
            setProfileErrors(err.payload.errors ?? {})
          }
        },
      },
    )
  }

  function handlePasswordSubmit(e: FormEvent) {
    e.preventDefault()
    setPasswordErrors({})
    setPasswordSuccess(false)
    changePassword.mutate(
      { current_password: currentPassword, password: newPassword, password_confirmation: confirmPassword },
      {
        onSuccess: () => {
          setPasswordSuccess(true)
          setCurrentPassword('')
          setNewPassword('')
          setConfirmPassword('')
        },
        onError: (err) => {
          if (err instanceof ApiError && err.status === 422) {
            setPasswordErrors(err.payload.errors ?? {})
          }
        },
      },
    )
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="border-b border-border px-4 h-9 flex items-center gap-3 bg-sidebar">
        <Link
          to="/workspace"
          className="text-muted-foreground hover:text-foreground transition-colors"
          aria-label="Back to workspace"
        >
          <ArrowLeft size={14} />
        </Link>
        <span className="text-xs font-medium">Profile</span>
        <div className="flex-1" />
        <AccountMenu
          triggerRef={accountTriggerRef}
          onOpenShortcuts={() => setShortcutsOpen(true)}
          onLogout={() => logout()}
          isLoggingOut={isLoggingOut}
        />
      </div>
      <ShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
      {logoutDialog}

      <div className="max-w-5xl mx-auto py-8 px-4 grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="flex flex-col gap-5">
          {/* Account */}
          <section className="rounded-lg border border-border bg-muted/10 p-4">
            <h2 className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground mb-3">
              Account
            </h2>
            <form onSubmit={handleProfileSubmit} className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="name" className="text-xs text-muted-foreground">Name</Label>
                <Input
                  id="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="h-8 text-xs"
                  disabled={updateProfile.isPending}
                />
                {profileErrors.name && (
                  <p className="text-xs text-destructive">{profileErrors.name[0]}</p>
                )}
              </div>
              <div className="space-y-1">
                <Label htmlFor="email" className="text-xs text-muted-foreground">Email</Label>
                <Input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="h-8 text-xs"
                  disabled={updateProfile.isPending}
                />
                {profileErrors.email && (
                  <p className="text-xs text-destructive">{profileErrors.email[0]}</p>
                )}
              </div>
              {updateProfile.isSuccess && (
                <p className="text-xs text-green-700 dark:text-green-400">Profile updated.</p>
              )}
              {updateProfile.isError && !(updateProfile.error instanceof ApiError && updateProfile.error.status === 422) && (
                <p className="text-xs text-destructive">
                  {updateProfile.error instanceof ApiError
                    ? updateProfile.error.payload.message
                    : 'Failed to update profile.'}
                </p>
              )}
              <Button type="submit" size="sm" className="h-7 px-3 text-xs" disabled={updateProfile.isPending}>
                {updateProfile.isPending ? 'Saving…' : 'Save'}
              </Button>
            </form>
          </section>

          {/* Change Password — an iSupply-only account has none to change (ADR 040 §9). */}
          <section hidden={user?.has_password === false} className="rounded-lg border border-border bg-muted/10 p-4">
            <h2 className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground mb-3">
              Change Password
            </h2>
            <form onSubmit={handlePasswordSubmit} className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="current_password" className="text-xs text-muted-foreground">
                  Current Password
                </Label>
                <Input
                  id="current_password"
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="h-8 text-xs"
                  disabled={changePassword.isPending}
                />
                {passwordErrors.current_password && (
                  <p className="text-xs text-destructive">{passwordErrors.current_password[0]}</p>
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
                {passwordErrors.password && (
                  <p className="text-xs text-destructive">{passwordErrors.password[0]}</p>
                )}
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
                {passwordErrors.password_confirmation && (
                  <p className="text-xs text-destructive">
                    {passwordErrors.password_confirmation[0]}
                  </p>
                )}
              </div>
              {passwordSuccess && (
                <p className="text-xs text-green-700 dark:text-green-400">Password changed successfully.</p>
              )}
              {changePassword.isError &&
                !(changePassword.error instanceof ApiError && changePassword.error.status === 422) && (
                  <p className="text-xs text-destructive">
                    {changePassword.error instanceof ApiError
                      ? changePassword.error.payload.message
                      : 'Failed to change password.'}
                  </p>
                )}
              <Button
                type="submit"
                size="sm"
                className="h-7 px-3 text-xs"
                disabled={changePassword.isPending}
              >
                {changePassword.isPending ? 'Changing…' : 'Change Password'}
              </Button>
            </form>
          </section>
        </div>

        <div className="flex flex-col gap-5">
          {/* My Projects */}
          <section className="rounded-lg border border-border bg-muted/10 p-4">
            <h2 className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground mb-3">
              My Projects
            </h2>
            {projects.length === 0 ? (
              <p className="text-xs text-muted-foreground">No projects yet.</p>
            ) : (
              <ul className="space-y-1.5">
                {projects.map((p) => (
                  <li key={p.id} className="flex items-center gap-2 text-xs">
                    <span className="font-medium text-foreground">{p.name}</span>
                    {p.my_role && (
                      <span className="text-[10px] font-mono text-muted-foreground border border-border/40 rounded px-1">
                        {p.my_role}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Anime effects */}
          <AnimeEffectsSettings />

          {/* Access Token — an iSupply session never shows it (ADR 040 §9): it is a sign-in credential. */}
          <section className="rounded-lg border border-border bg-muted/10 p-4">
            <h2 className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground mb-3">
              {isIamSession ? 'Devices' : 'Access Token'}
            </h2>
            <div className="space-y-3">
              {!isIamSession && (
              <div className="flex items-center gap-2">
                <code className="flex-1 font-mono text-xs text-muted-foreground bg-muted/30 border border-border/50 rounded px-2 h-8 flex items-center overflow-hidden">
                  {showToken ? accessToken : maskedToken}
                </code>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8 w-8 p-0 shrink-0"
                  onClick={async (e) => {
                    if (accessToken && (await copyToClipboard(accessToken, e.currentTarget))) {
                      setCopied(true)
                      setTimeout(() => setCopied(false), 1500)
                    }
                  }}
                  title="Copy token"
                  aria-label="Copy token"
                >
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8 w-8 p-0 shrink-0"
                  onClick={() => setShowToken((v) => !v)}
                  aria-label={showToken ? 'Hide token' : 'Show token'}
                >
                  {showToken ? <EyeOff size={14} /> : <Eye size={14} />}
                </Button>
              </div>
              )}
              {regenerateToken.isSuccess && (
                <p className="text-xs text-green-700 dark:text-green-400">
                  {isIamSession
                    ? 'Your other devices are signed out.'
                    : 'Token regenerated. Any sessions using the old token are now invalid.'}
                </p>
              )}
              {regenerateToken.isError && (
                <p className="text-xs text-destructive">
                  {regenerateToken.error instanceof ApiError
                    ? regenerateToken.error.payload.message
                    : isIamSession ? 'Failed to sign out the other devices.' : 'Failed to regenerate token.'}
                </p>
              )}
              {isIamSession ? (
                <div>
                  <Tooltip>
                    <TooltipTrigger render={regenerateButton} aria-describedby="devices-hint" />
                    <TooltipContent side="bottom" align="start">{DEVICES_HINT}</TooltipContent>
                  </Tooltip>
                  {/* The tooltip popup isn't linked to its trigger for assistive tech; this copy is. */}
                  <span id="devices-hint" className="sr-only">{DEVICES_HINT}</span>
                </div>
              ) : (
                regenerateButton
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
