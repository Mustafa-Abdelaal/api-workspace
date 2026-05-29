import { Button } from '@/components/ui/button'
import { useAuthStore } from '@/lib/authStore'
import { useLogout } from '@/features/auth/queries/useAuthMutations'
import { useUIStore } from '@/lib/store'

export function TopBar() {
  const user = useAuthStore((s) => s.user)
  const { mutate: logout, isPending } = useLogout()
  const globalVariablesPanelOpen = useUIStore((s) => s.globalVariablesPanelOpen)
  const toggleGlobalVariablesPanel = useUIStore((s) => s.toggleGlobalVariablesPanel)

  return (
    <header className="h-9 shrink-0 border-b border-border bg-background flex items-center px-3 gap-3">
      <span className="font-mono text-xs font-bold tracking-widest text-foreground">
        API WORKSPACE
      </span>
      <div className="flex-1" />
      <Button
        variant="ghost"
        size="sm"
        className="h-6 px-2 text-xs font-mono text-muted-foreground hover:text-foreground"
        onClick={toggleGlobalVariablesPanel}
        aria-label="Toggle global variables panel"
        aria-pressed={globalVariablesPanelOpen}
      >
        {'{…}'}
      </Button>
      {user && (
        <span className="text-xs text-muted-foreground truncate max-w-[180px]">{user.email}</span>
      )}
      <Button
        variant="ghost"
        size="sm"
        className="h-6 px-2 text-xs text-muted-foreground hover:text-foreground"
        onClick={() => logout()}
        disabled={isPending}
        aria-label="Log out"
      >
        {isPending ? 'Logging out…' : 'Log out'}
      </Button>
    </header>
  )
}
