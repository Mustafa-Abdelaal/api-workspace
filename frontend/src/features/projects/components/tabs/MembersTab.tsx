import { useState } from 'react'
import { Trash2, UserPlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { useProjectMembers } from '@/features/projects/queries/useProjectMembers'
import { useAddProjectMember, useUpdateProjectMemberRole, useRemoveProjectMember } from '@/features/projects/queries/useProjectMemberMutations'
import { searchUsers } from '@/features/projects/api'
import type { Project, ProjectMember, ProjectRole } from '@/types/project'

const ROLE_LABELS: Record<ProjectRole, string> = {
  owner: 'Owner',
  backend: 'Backend',
  frontend: 'Frontend',
  qa: 'QA',
}

const ROLE_COLORS: Record<ProjectRole, string> = {
  owner: 'text-yellow-500 dark:text-yellow-400',
  backend: 'text-blue-500 dark:text-blue-400',
  frontend: 'text-purple-500 dark:text-purple-400',
  qa: 'text-green-500 dark:text-green-400',
}

const ASSIGNABLE_ROLES: ProjectRole[] = ['backend', 'frontend', 'qa']

interface MemberRowProps {
  member: ProjectMember
  projectId: string
  isOwner: boolean
  canEdit: boolean
}

function MemberRow({ member, projectId, isOwner, canEdit }: MemberRowProps) {
  const [removingId, setRemovingId] = useState<string | null>(null)
  const updateRole = useUpdateProjectMemberRole(projectId)
  const removeMember = useRemoveProjectMember(projectId)

  const initial = member.user.name.charAt(0).toUpperCase()

  return (
    <>
      <div className="flex items-center gap-3 py-2">
        <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-medium bg-muted ${ROLE_COLORS[member.role]}`}>
          {initial}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-medium truncate">{member.user.name}</p>
          <p className="text-[11px] text-muted-foreground truncate">{member.user.email}</p>
        </div>
        {canEdit && !isOwner ? (
          <Select
            value={member.role}
            onValueChange={(v) => updateRole.mutate({ memberId: member.id, payload: { role: v ?? member.role } })}
            disabled={updateRole.isPending}
          >
            <SelectTrigger className="h-7 w-28 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ASSIGNABLE_ROLES.map((r) => (
                <SelectItem key={r} value={r} className="text-xs">{ROLE_LABELS[r]}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <span className={`text-xs font-medium ${ROLE_COLORS[member.role]}`}>{ROLE_LABELS[member.role]}</span>
        )}
        {canEdit && !isOwner && (
          <button
            className="text-muted-foreground hover:text-destructive p-0.5 rounded-sm"
            onClick={() => setRemovingId(member.id)}
            aria-label={`Remove ${member.user.name}`}
          >
            <Trash2 size={12} />
          </button>
        )}
      </div>
      <AlertDialog open={removingId === member.id} onOpenChange={(o) => !o && setRemovingId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-sm">Remove member?</AlertDialogTitle>
            <AlertDialogDescription className="text-xs">
              Remove {member.user.name} from this project? They will lose access immediately.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-8 text-xs">Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="h-8 text-xs bg-destructive text-destructive-foreground"
              onClick={() => removeMember.mutate(member.id, { onSettled: () => setRemovingId(null) })}
            >
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

interface InviteRowProps {
  projectId: string
  existingMemberIds: string[]
}

function InviteRow({ projectId, existingMemberIds }: InviteRowProps) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<{ id: string; name: string; email: string }[]>([])
  const [selectedUser, setSelectedUser] = useState<{ id: string; name: string; email: string } | null>(null)
  const [role, setRole] = useState<ProjectRole>('backend')
  const [searchTimeout, setSearchTimeout] = useState<ReturnType<typeof setTimeout> | null>(null)

  const addMember = useAddProjectMember(projectId)

  function handleQueryChange(value: string) {
    setQuery(value)
    setSelectedUser(null)
    if (searchTimeout) clearTimeout(searchTimeout)
    if (value.length < 2) { setResults([]); return }
    const t = setTimeout(async () => {
      try {
        const users = await searchUsers(value)
        setResults(users.filter((u) => !existingMemberIds.includes(u.id)))
      } catch {
        setResults([])
      }
    }, 300)
    setSearchTimeout(t)
  }

  function handleAdd() {
    if (!selectedUser) return
    addMember.mutate(
      { user_id: selectedUser.id, role },
      {
        onSuccess: () => {
          setQuery('')
          setSelectedUser(null)
          setResults([])
        },
      },
    )
  }

  return (
    <div className="flex flex-col gap-2 pt-3 border-t border-border mt-2">
      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Invite member</p>
      <div className="flex gap-2 items-start">
        <div className="flex-1 relative">
          <Input
            className="h-8 text-xs"
            placeholder="Search by name or email…"
            value={selectedUser ? `${selectedUser.name} — ${selectedUser.email}` : query}
            onChange={(e) => handleQueryChange(e.target.value)}
            onFocus={() => undefined}
            disabled={addMember.isPending}
          />
          {results.length > 0 && !selectedUser && (
            <div className="absolute top-full left-0 right-0 z-50 mt-1 bg-popover border border-border rounded-md shadow-md overflow-hidden">
              {results.map((u) => (
                <button
                  key={u.id}
                  className="w-full text-left px-3 py-2 text-xs hover:bg-accent flex flex-col"
                  onClick={() => { setSelectedUser(u); setResults([]) }}
                >
                  <span className="font-medium">{u.name}</span>
                  <span className="text-muted-foreground">{u.email}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <Select value={role} onValueChange={(v) => setRole(v as ProjectRole)} disabled={addMember.isPending}>
          <SelectTrigger className="h-8 w-28 text-xs shrink-0">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {ASSIGNABLE_ROLES.map((r) => (
              <SelectItem key={r} value={r} className="text-xs">{ROLE_LABELS[r]}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          size="sm"
          className="h-8 px-3 text-xs shrink-0"
          onClick={handleAdd}
          disabled={!selectedUser || addMember.isPending}
        >
          <UserPlus size={12} className="mr-1" />
          Add
        </Button>
      </div>
    </div>
  )
}

interface MembersTabProps {
  project: Project
}

export function MembersTab({ project }: MembersTabProps) {
  const isOwner = project.my_role === 'owner'
  const { data: members, isLoading } = useProjectMembers(project.id)

  if (isLoading) {
    return (
      <div className="flex flex-col gap-2">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    )
  }

  const ownerMember = members?.find((m) => m.role === 'owner')
  const otherMembers = members?.filter((m) => m.role !== 'owner') ?? []

  return (
    <div className="flex flex-col">
      <p className="text-[10px] uppercase tracking-wide text-muted-foreground pb-2">
        Roles apply to this project only. Site-wide access is managed separately.
      </p>
      <div className="divide-y divide-border">
        {ownerMember && (
          <MemberRow
            key={ownerMember.id}
            member={ownerMember}
            projectId={project.id}
            isOwner
            canEdit={isOwner}
          />
        )}
        {otherMembers.map((m) => (
          <MemberRow key={m.id} member={m} projectId={project.id} isOwner={false} canEdit={isOwner} />
        ))}
      </div>
      {isOwner && (
        <InviteRow projectId={project.id} existingMemberIds={(members ?? []).map((m) => m.user_id)} />
      )}
    </div>
  )
}
