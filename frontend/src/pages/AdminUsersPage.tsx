import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { toast } from 'sonner'
import { ArrowLeft, FolderKanban, Keyboard, Moon, Sun, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogAction,
  AlertDialogCancel,
} from '@/components/ui/alert-dialog'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore } from '@/lib/store'
import { useAdminUsers } from '@/hooks/useAdminUsers'
import { useAdminProjects } from '@/hooks/useAdminProjects'
import { useCreateAdminUser } from '@/hooks/useCreateAdminUser'
import { useDeleteAdminUser } from '@/hooks/useDeleteAdminUser'
import { useGuardedLogout } from '@/hooks/useGuardedLogout'
import { ASSIGNABLE_ROLES, ROLE_LABELS } from '@/features/projects/constants'
import { ApiError } from '@/lib/api'
import { ShortcutsDialog } from '@/components/ShortcutsDialog'
import { AnimeEffectsToggle } from '@/components/AnimeEffectsToggle'
import { AdminUserProjectsDialog } from '@/features/admin/components/AdminUserProjectsDialog'
import type { AdminUser } from '@/types/auth'
import type { ProjectRole } from '@/types/project'

export function AdminUsersPage() {
  const currentUser = useAuthStore((s) => s.user)
  const isAdmin = !!currentUser?.is_admin

  // A bare `<Navigate>` alone redirected silently — indistinguishable from a broken link or
  // a route typo for a legitimately-authenticated non-admin user who bookmarked this page
  // (2026-08-22 UX audit follow-up). Named via a toast rather than a rendered page state
  // since the redirect itself already happens on the same render.
  useEffect(() => {
    if (!isAdmin) toast.error("You don't have access to this page")
  }, [isAdmin])

  if (!currentUser?.is_admin) {
    return <Navigate to="/workspace" replace />
  }

  return <AdminUsersContent currentUserId={currentUser.id} />
}

function AdminUsersContent({ currentUserId }: { currentUserId: string }) {
  const { data: users = [], isLoading } = useAdminUsers()
  const { data: projects = [] } = useAdminProjects()
  const createUser = useCreateAdminUser()
  const deleteUser = useDeleteAdminUser()

  const [filterQuery, setFilterQuery] = useState('')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [passwordConfirmation, setPasswordConfirmation] = useState('')
  const [isAdmin, setIsAdmin] = useState(false)
  const [assignProjectId, setAssignProjectId] = useState('')
  const [assignRole, setAssignRole] = useState<ProjectRole>('backend')
  const [createErrors, setCreateErrors] = useState<Record<string, string[]>>({})
  const [createSuccess, setCreateSuccess] = useState(false)

  const [deleteTarget, setDeleteTarget] = useState<AdminUser | null>(null)
  const [projectsTarget, setProjectsTarget] = useState<AdminUser | null>(null)

  const theme = useUIStore((s) => s.theme)
  const toggleTheme = useUIStore((s) => s.toggleTheme)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const { logout, isPending: isLoggingOut, dialog: logoutDialog } = useGuardedLogout()

  const filteredUsers = users.filter((u) => {
    const q = filterQuery.trim().toLowerCase()
    if (!q) return true
    return u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)
  })

  function handleCreate(e: FormEvent) {
    e.preventDefault()
    setCreateErrors({})
    setCreateSuccess(false)
    createUser.mutate(
      {
        name,
        email,
        password,
        password_confirmation: passwordConfirmation,
        is_admin: isAdmin,
        ...(assignProjectId ? { project_id: assignProjectId, role: assignRole } : {}),
      },
      {
        onSuccess: () => {
          setName('')
          setEmail('')
          setPassword('')
          setPasswordConfirmation('')
          setIsAdmin(false)
          setAssignProjectId('')
          setAssignRole('backend')
          setCreateSuccess(true)
        },
        onError: (err) => {
          if (err instanceof ApiError && err.status === 422) {
            setCreateErrors(err.payload.errors ?? {})
          }
        },
      },
    )
  }

  function handleDeleteConfirm() {
    if (!deleteTarget) return
    deleteUser.mutate(deleteTarget.id, {
      onSettled: () => setDeleteTarget(null),
    })
  }

  const ownedProjects = deleteTarget?.projects.filter((p) => p.role === 'owner') ?? []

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
        <span className="text-xs font-medium">Admin — Users</span>
        <Link
          to="/admin/projects"
          className="text-xs text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1"
        >
          <FolderKanban size={11} />
          Projects
        </Link>
        <div className="flex-1" />
        <Button variant="ghost" size="sm"
          className="h-6 w-6 p-0 flex items-center justify-center text-muted-foreground hover:text-foreground"
          onClick={toggleTheme}
          aria-label="Toggle theme">
          {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
        </Button>
        <AnimeEffectsToggle />
        <Button variant="ghost" size="sm"
          className="h-6 w-6 p-0 flex items-center justify-center text-muted-foreground hover:text-foreground"
          onClick={() => setShortcutsOpen(true)}
          aria-label="Keyboard shortcuts"
          title="Keyboard shortcuts (?)">
          <Keyboard size={14} />
        </Button>
        <Button variant="ghost" size="sm"
          className="h-6 px-2 text-xs text-muted-foreground hover:text-foreground"
          onClick={() => logout()} disabled={isLoggingOut} aria-label="Log out">
          {isLoggingOut ? 'Logging out…' : 'Log out'}
        </Button>
      </div>
      <ShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
      {logoutDialog}

      <div className="max-w-4xl mx-auto py-8 px-4 flex flex-col gap-5">
        {/* Create user form */}
        <section className="rounded-lg border border-border bg-muted/10 p-4">
          <h2 className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground mb-3">
            Create User
          </h2>
          <form onSubmit={handleCreate} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="new_name" className="text-xs text-muted-foreground">Name</Label>
                <Input
                  id="new_name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="h-8 text-xs"
                  disabled={createUser.isPending}
                />
                {createErrors.name && (
                  <p className="text-xs text-destructive">{createErrors.name[0]}</p>
                )}
              </div>
              <div className="space-y-1">
                <Label htmlFor="new_email" className="text-xs text-muted-foreground">Email</Label>
                <Input
                  id="new_email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="h-8 text-xs"
                  disabled={createUser.isPending}
                />
                {createErrors.email && (
                  <p className="text-xs text-destructive">{createErrors.email[0]}</p>
                )}
              </div>
              <div className="space-y-1">
                <Label htmlFor="new_password" className="text-xs text-muted-foreground">Password</Label>
                <Input
                  id="new_password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="h-8 text-xs"
                  disabled={createUser.isPending}
                />
                {createErrors.password && (
                  <p className="text-xs text-destructive">{createErrors.password[0]}</p>
                )}
              </div>
              <div className="space-y-1">
                <Label htmlFor="new_password_confirmation" className="text-xs text-muted-foreground">
                  Confirm Password
                </Label>
                <Input
                  id="new_password_confirmation"
                  type="password"
                  value={passwordConfirmation}
                  onChange={(e) => setPasswordConfirmation(e.target.value)}
                  className="h-8 text-xs"
                  disabled={createUser.isPending}
                />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                id="is_admin"
                checked={isAdmin}
                onCheckedChange={(v) => setIsAdmin(v)}
                disabled={createUser.isPending}
              />
              <Label htmlFor="is_admin" className="text-xs text-muted-foreground cursor-pointer">
                Grant admin privileges
              </Label>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="assign_project" className="text-xs text-muted-foreground">
                  Assign to project (optional)
                </Label>
                <Select
                  value={assignProjectId || undefined}
                  onValueChange={(v) => setAssignProjectId(v ?? '')}
                  disabled={createUser.isPending}
                >
                  <SelectTrigger id="assign_project" className="h-8 text-xs">
                    <SelectValue placeholder="No project" />
                  </SelectTrigger>
                  <SelectContent>
                    {projects.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="assign_role" className="text-xs text-muted-foreground">
                  Role
                </Label>
                <Select
                  value={assignRole}
                  onValueChange={(v) => setAssignRole((v as ProjectRole) ?? 'backend')}
                  disabled={createUser.isPending || !assignProjectId}
                >
                  <SelectTrigger id="assign_role" className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ASSIGNABLE_ROLES.map((role) => (
                      <SelectItem key={role} value={role}>
                        {ROLE_LABELS[role]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {createErrors.role && (
                  <p className="text-xs text-destructive">{createErrors.role[0]}</p>
                )}
              </div>
            </div>
            {createSuccess && (
              <p className="text-xs text-green-700 dark:text-green-400">User created successfully.</p>
            )}
            {createUser.isError &&
              !(createUser.error instanceof ApiError && createUser.error.status === 422) && (
                <p className="text-xs text-destructive">
                  {createUser.error instanceof ApiError
                    ? createUser.error.payload.message
                    : 'Failed to create user.'}
                </p>
              )}
            <Button type="submit" size="sm" className="h-7 px-3 text-xs" disabled={createUser.isPending}>
              {createUser.isPending ? 'Creating…' : 'Create User'}
            </Button>
          </form>
        </section>

        {/* Users table */}
        <section className="rounded-lg border border-border bg-muted/10 overflow-hidden">
          <div className="px-4 py-3 border-b border-border flex items-center justify-between gap-3">
            <h2 className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
              Users
            </h2>
            <Input
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              placeholder="Filter by name or email…"
              aria-label="Filter users"
              className="h-7 w-56 text-xs"
            />
          </div>
          {isLoading ? (
            <div className="px-4 py-6 text-xs text-muted-foreground">Loading…</div>
          ) : filteredUsers.length === 0 ? (
            <div className="px-4 py-6 text-xs text-muted-foreground">No users found.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-border bg-muted/20">
                    <th className="text-left px-4 py-2 font-medium text-muted-foreground">Name</th>
                    <th className="text-left px-4 py-2 font-medium text-muted-foreground">Email</th>
                    <th className="text-left px-4 py-2 font-medium text-muted-foreground">Admin</th>
                    <th className="text-left px-4 py-2 font-medium text-muted-foreground">Projects</th>
                    <th className="text-left px-4 py-2 font-medium text-muted-foreground">Created</th>
                    <th className="w-8" />
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.map((u) => (
                    <tr key={u.id} className="border-b border-border/50 last:border-b-0 hover:bg-muted/10">
                      <td className="px-4 py-2 font-medium">{u.name}</td>
                      <td className="px-4 py-2 font-mono text-muted-foreground break-all">{u.email}</td>
                      <td className="px-4 py-2">
                        {u.is_admin && (
                          <span className="text-[10px] font-mono text-yellow-700 dark:text-yellow-400 border border-yellow-400/30 rounded px-1">
                            admin
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2 text-muted-foreground">
                        {(u.projects ?? []).length === 0 ? (
                          <span className="text-muted-foreground">No projects</span>
                        ) : (
                          <button
                            className="text-blue-700 dark:text-blue-400 hover:underline"
                            onClick={() => setProjectsTarget(u)}
                            aria-label={`View projects for ${u.name}`}
                          >
                            {u.projects.length} project{u.projects.length === 1 ? '' : 's'}
                          </button>
                        )}
                      </td>
                      <td className="px-4 py-2 text-muted-foreground">
                        {new Date(u.created_at).toLocaleDateString()}
                      </td>
                      <td className="px-2 py-2">
                        {u.id !== currentUserId && (
                          <button
                            className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-red-700 dark:hover:text-red-400 rounded-sm transition-colors"
                            onClick={() => setDeleteTarget(u)}
                            aria-label={`Delete ${u.name}`}
                          >
                            <Trash2 size={11} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Delete confirmation */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => { if (!open) setDeleteTarget(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete user</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete <strong>{deleteTarget?.name}</strong>? This action
              cannot be undone.
              {/* The user's `owner` membership is the project's `created_by` row, which
                  cascade-deletes the whole project (`projects.created_by` FK,
                  `cascadeOnDelete`) — the plain "cannot be undone" wording didn't say
                  deleting a user can also silently destroy every project they created, not
                  just their account (2026-09-16 friction audit; owner role is immutable
                  per-project, so this list is exact, not a heuristic —
                  `ProjectMemberService::validateBeforeUpdate`/`delete` both reject changing
                  or removing it). */}
              {ownedProjects.length > 0 && (
                <span className="block mt-2 text-destructive">
                  This will also permanently delete {ownedProjects.length} project
                  {ownedProjects.length === 1 ? '' : 's'} {deleteTarget?.name} owns:{' '}
                  {ownedProjects.map((p) => p.name).join(', ')}.
                </span>
              )}
              {/* Not just projects: `scenario_suites.created_by` and `scenario_runs.created_by`
                  also cascade, so Workflows they created and runs they triggered go with the
                  account even in projects they don't own. Always true, so always shown —
                  counting them would need new API data for a warning that reads the same. */}
              <span className="block mt-2">
                Any Workflows {deleteTarget?.name} created and Workflow runs they triggered, in any
                project, are deleted too. Request history they sent is kept
                {/* History hangs off endpoints, so it goes with an owned project's cascade. */}
                {ownedProjects.length > 0 && ', except in the projects above'}.
              </span>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setDeleteTarget(null)}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive hover:bg-destructive/80 text-destructive-foreground"
              onClick={handleDeleteConfirm}
            >
              {deleteUser.isPending ? 'Deleting…' : 'Delete'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AdminUserProjectsDialog
        userName={projectsTarget?.name ?? ''}
        projects={projectsTarget?.projects ?? []}
        open={projectsTarget !== null}
        onOpenChange={(open) => { if (!open) setProjectsTarget(null) }}
      />
    </div>
  )
}
