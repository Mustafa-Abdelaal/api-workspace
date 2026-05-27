import { useAuthStore } from '@/lib/authStore'
import { useLogout } from '@/features/auth/queries/useAuthMutations'

export function TopBar() {
  const user = useAuthStore((s) => s.user)
  const { mutate: logout, isPending } = useLogout()

  return (
    <header className="h-9 shrink-0 border-b border-border bg-background flex items-center px-3 gap-3">
      <span className="font-mono text-xs font-bold tracking-widest text-foreground">
        API WORKSPACE
      </span>
      <div className="flex-1" />
      {user && (
        <span className="text-xs text-muted-foreground truncate max-w-[180px]">{user.email}</span>
      )}
      <button
        className="text-xs text-muted-foreground hover:text-foreground disabled:opacity-50"
        onClick={() => logout()}
        disabled={isPending}
        aria-label="Log out"
      >
        {isPending ? 'Logging out…' : 'Log out'}
      </button>
    </header>
  )
}
