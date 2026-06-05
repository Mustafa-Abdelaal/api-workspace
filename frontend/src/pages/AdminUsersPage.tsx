import { useState, type FormEvent } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { ArrowLeft, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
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
import { useAdminUsers } from '@/hooks/useAdminUsers'
import { useCreateAdminUser } from '@/hooks/useCreateAdminUser'
import { useDeleteAdminUser } from '@/hooks/useDeleteAdminUser'
import { ApiError } from '@/lib/api'
import type { User } from '@/types/auth'

export function AdminUsersPage() {
  const currentUser = useAuthStore((s) => s.user)

  if (!currentUser?.is_admin) {
    return <Navigate to="/workspace" replace />
  }

  return <AdminUsersContent currentUserId={currentUser.id} />
}

function AdminUsersContent({ currentUserId }: { currentUserId: string }) {
  const { data: users = [], isLoading } = useAdminUsers()
  const createUser = useCreateAdminUser()
  const deleteUser = useDeleteAdminUser()

  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [passwordConfirmation, setPasswordConfirmation] = useState('')
  const [isAdmin, setIsAdmin] = useState(false)
  const [createErrors, setCreateErrors] = useState<Record<string, string[]>>({})
  const [createSuccess, setCreateSuccess] = useState(false)

  const [deleteTarget, setDeleteTarget] = useState<User | null>(null)

  function handleCreate(e: FormEvent) {
    e.preventDefault()
    setCreateErrors({})
    setCreateSuccess(false)
    createUser.mutate(
      { name, email, password, password_confirmation: passwordConfirmation, is_admin: isAdmin },
      {
        onSuccess: () => {
          setName('')
          setEmail('')
          setPassword('')
          setPasswordConfirmation('')
          setIsAdmin(false)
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
      </div>

      <div className="max-w-2xl mx-auto py-8 px-4 flex flex-col gap-5">
        {/* Users table */}
        <section className="rounded-lg border border-border bg-muted/10 overflow-hidden">
          <div className="px-4 py-3 border-b border-border">
            <h2 className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/60">
              Users
            </h2>
          </div>
          {isLoading ? (
            <div className="px-4 py-6 text-xs text-muted-foreground">Loading…</div>
          ) : users.length === 0 ? (
            <div className="px-4 py-6 text-xs text-muted-foreground">No users found.</div>
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-border bg-muted/20">
                  <th className="text-left px-4 py-2 font-medium text-muted-foreground">Name</th>
                  <th className="text-left px-4 py-2 font-medium text-muted-foreground">Email</th>
                  <th className="text-left px-4 py-2 font-medium text-muted-foreground">Admin</th>
                  <th className="text-left px-4 py-2 font-medium text-muted-foreground">Created</th>
                  <th className="w-8" />
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id} className="border-b border-border/50 last:border-b-0 hover:bg-muted/10">
                    <td className="px-4 py-2 font-medium">{u.name}</td>
                    <td className="px-4 py-2 font-mono text-muted-foreground">{u.email}</td>
                    <td className="px-4 py-2">
                      {u.is_admin && (
                        <span className="text-[10px] font-mono text-yellow-400 border border-yellow-400/30 rounded px-1">
                          admin
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2 text-muted-foreground">
                      {new Date(u.created_at).toLocaleDateString()}
                    </td>
                    <td className="px-2 py-2">
                      {u.id !== currentUserId && (
                        <button
                          className="text-muted-foreground hover:text-red-400 p-1 rounded-sm transition-colors"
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
          )}
        </section>

        {/* Create user form */}
        <section className="rounded-lg border border-border bg-muted/10 p-4">
          <h2 className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/60 mb-3">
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
            {createSuccess && (
              <p className="text-xs text-green-400">User created successfully.</p>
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
      </div>

      {/* Delete confirmation */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => { if (!open) setDeleteTarget(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete user</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete <strong>{deleteTarget?.name}</strong>? This action
              cannot be undone.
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
    </div>
  )
}
