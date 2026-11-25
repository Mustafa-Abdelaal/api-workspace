import { useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { ArrowLeft, BadgeCheck, Keyboard, Moon, Sun, Users as UsersIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore } from '@/lib/store'
import { useAdminProjects } from '@/hooks/useAdminProjects'
import { useSetAdminProjectVerified } from '@/hooks/useSetAdminProjectVerified'
import { useGuardedLogout } from '@/hooks/useGuardedLogout'
import { ShortcutsDialog } from '@/components/ShortcutsDialog'
import { AnimeEffectsToggle } from '@/components/AnimeEffectsToggle'
import { AdminProjectMembersDialog } from '@/features/admin/components/AdminProjectMembersDialog'
import { cn } from '@/lib/utils'

export function AdminProjectsPage() {
  const currentUser = useAuthStore((s) => s.user)

  if (!currentUser?.is_admin) {
    return <Navigate to="/workspace" replace />
  }

  return <AdminProjectsContent />
}

function AdminProjectsContent() {
  const { data: projects = [], isLoading } = useAdminProjects()
  const setVerified = useSetAdminProjectVerified()

  const [filterQuery, setFilterQuery] = useState('')
  const [membersProjectId, setMembersProjectId] = useState<string | null>(null)
  const [membersProjectName, setMembersProjectName] = useState('')

  const theme = useUIStore((s) => s.theme)
  const toggleTheme = useUIStore((s) => s.toggleTheme)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const { logout, isPending: isLoggingOut, dialog: logoutDialog } = useGuardedLogout()

  const filteredProjects = projects.filter((p) => {
    const q = filterQuery.trim().toLowerCase()
    if (!q) return true
    return (
      p.name.toLowerCase().includes(q) ||
      p.created_by?.name.toLowerCase().includes(q) ||
      p.created_by?.email.toLowerCase().includes(q)
    )
  })

  function openMembers(id: string, name: string) {
    setMembersProjectId(id)
    setMembersProjectName(name)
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
        <span className="text-xs font-medium">Admin — Projects</span>
        <Link
          to="/admin/users"
          className="text-xs text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1"
        >
          <UsersIcon size={11} />
          Users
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

      <div className="max-w-5xl mx-auto py-8 px-4 flex flex-col gap-5">
        <section className="rounded-lg border border-border bg-muted/10 overflow-hidden">
          <div className="px-4 py-3 border-b border-border flex items-center justify-between gap-3">
            <h2 className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
              Projects
            </h2>
            <Input
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              placeholder="Filter by project or creator…"
              aria-label="Filter projects"
              className="h-7 w-64 text-xs"
            />
          </div>
          {isLoading ? (
            <div className="px-4 py-6 text-xs text-muted-foreground">Loading…</div>
          ) : filteredProjects.length === 0 ? (
            <div className="px-4 py-6 text-xs text-muted-foreground">No projects found.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-border bg-muted/20">
                    <th className="text-left px-4 py-2 font-medium text-muted-foreground">Name</th>
                    <th className="text-left px-4 py-2 font-medium text-muted-foreground">Creator</th>
                    <th className="text-right px-3 py-2 font-medium text-muted-foreground">Endpoints</th>
                    <th className="text-right px-3 py-2 font-medium text-muted-foreground">Folders</th>
                    <th className="text-right px-3 py-2 font-medium text-muted-foreground">DTOs</th>
                    <th className="text-right px-3 py-2 font-medium text-muted-foreground">Envs</th>
                    <th className="text-right px-3 py-2 font-medium text-muted-foreground">Members</th>
                    <th className="text-left px-4 py-2 font-medium text-muted-foreground">Created</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredProjects.map((p) => (
                    <tr key={p.id} className="border-b border-border/50 last:border-b-0 hover:bg-muted/10">
                      <td className="px-4 py-2 font-medium">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate" title={p.name}>{p.name}</span>
                          <button
                            className={cn(
                              'shrink-0 inline-flex items-center justify-center h-5 w-5 rounded-full border cursor-pointer transition-colors',
                              p.is_verified
                                ? 'border-blue-400/40 text-blue-700 dark:text-blue-400 bg-blue-500/10 hover:bg-blue-500/20'
                                : 'border-border text-muted-foreground hover:text-foreground hover:bg-muted/30',
                            )}
                            onClick={() =>
                              setVerified.mutate({ projectId: p.id, isVerified: !p.is_verified })
                            }
                            disabled={setVerified.isPending}
                            aria-pressed={p.is_verified}
                            aria-label={p.is_verified ? `Remove verified from ${p.name}` : `Mark ${p.name} verified`}
                            title={
                              p.is_verified
                                ? 'Verified — this is the canonical project. Click to remove.'
                                : 'Not verified. Click to mark as the canonical project.'
                            }
                          >
                            <BadgeCheck size={12} />
                          </button>
                        </div>
                      </td>
                      <td className="px-4 py-2 text-muted-foreground">
                        {p.created_by ? (
                          <span title={p.created_by.email}>{p.created_by.name}</span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-3 py-2 text-right text-muted-foreground">{p.endpoint_count}</td>
                      <td className="px-3 py-2 text-right text-muted-foreground">{p.folder_count}</td>
                      <td className="px-3 py-2 text-right text-muted-foreground">{p.dto_count}</td>
                      <td className="px-3 py-2 text-right text-muted-foreground">{p.environment_count}</td>
                      <td className="px-3 py-2 text-right">
                        <button
                          className="text-blue-700 dark:text-blue-400 hover:underline"
                          onClick={() => openMembers(p.id, p.name)}
                          aria-label={`View members of ${p.name}`}
                        >
                          {p.member_count}
                        </button>
                      </td>
                      <td className="px-4 py-2 text-muted-foreground">
                        {new Date(p.created_at).toLocaleDateString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <AdminProjectMembersDialog
        projectId={membersProjectId}
        projectName={membersProjectName}
        open={membersProjectId !== null}
        onOpenChange={(open) => { if (!open) setMembersProjectId(null) }}
      />
    </div>
  )
}
