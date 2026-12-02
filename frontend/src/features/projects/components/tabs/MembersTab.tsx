import { useState } from 'react'
import { toast } from 'sonner'
import { Check, Copy, Eye, EyeOff, Trash2, UserPlus } from 'lucide-react'
import { InfoTip } from '@/components/InfoTip'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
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
import { useAddProjectMember, useUpdateProjectMember, useRemoveProjectMember } from '@/features/projects/queries/useProjectMemberMutations'
import { searchUsers } from '@/features/projects/api'
import { toastApiError, toastSaveError } from '@/lib/toastError'
import { ASSIGNABLE_ROLES, ROLE_AVATAR_COLORS, ROLE_COLORS, ROLE_DESCRIPTIONS, ROLE_LABELS } from '@/features/projects/constants'
import type { Project, ProjectMember, ProjectRole } from '@/types/project'
import { copyToClipboard } from '@/lib/clipboard'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

interface EditRightToggleProps {
  member: ProjectMember
  projectId: string
  /** Only the project owner may change it, and never on their own row (ADR 025). */
  editable: boolean
}

/** The member's effective edit right. Checking it sends the right the owner wants; the server
 * keeps an override only while it differs from the role's default, shown here as "custom". */
function EditRightToggle({ member, projectId, editable }: EditRightToggleProps) {
  const updateMember = useUpdateProjectMember(projectId)
  const isCustom = member.edit_override !== null

  // No wrapping <label>: Base UI would name the checkbox from it (aria-labelledby), and every
  // row's would then read just "Can edit".
  return (
    <div
      className="flex items-center gap-1.5 shrink-0 text-[11px] text-muted-foreground"
      title={member.role === 'owner' ? 'The project owner can always edit.' : undefined}
    >
      <Checkbox
        checked={member.can_edit}
        onCheckedChange={(checked) =>
          updateMember.mutate(
            { memberId: member.id, payload: { can_edit: checked } },
            { onError: (error) => toastApiError(error) },
          )
        }
        disabled={!editable || updateMember.isPending}
        aria-label={`${member.user.name} can edit`}
        className="h-3.5 w-3.5"
      />
      <span aria-hidden="true">Can edit</span>
      {isCustom && (
        <span className="text-[10px] uppercase tracking-wide" title={`Differs from the ${ROLE_LABELS[member.role]} role's default`}>
          custom
        </span>
      )}
    </div>
  )
}

interface MemberRowProps {
  member: ProjectMember
  projectId: string
  isOwner: boolean
  canEdit: boolean
}

function MemberRow({ member, projectId, isOwner, canEdit }: MemberRowProps) {
  const [removingId, setRemovingId] = useState<string | null>(null)
  const updateRole = useUpdateProjectMember(projectId)
  const removeMember = useRemoveProjectMember(projectId)

  const initial = member.user.name.charAt(0).toUpperCase()

  return (
    <>
      <div className="flex items-center gap-3 py-2">
        <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-medium bg-muted ${ROLE_AVATAR_COLORS[member.role]}`}>
          {initial}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-medium truncate">{member.user.name}</p>
          <p className="text-[11px] text-muted-foreground truncate">{member.user.email}</p>
        </div>
        <EditRightToggle member={member} projectId={projectId} editable={canEdit && !isOwner} />
        {canEdit && !isOwner ? (
          <Select
            value={member.role}
            onValueChange={(v) => {
              const nextRole = (v ?? member.role) as ProjectRole
              updateRole.mutate(
                { memberId: member.id, payload: { role: nextRole } },
                {
                  // Saved on pick with no Save button, so confirm it (UX-settings-save-feedback).
                  onSuccess: () => toast.success(`${member.user.name} is now ${ROLE_LABELS[nextRole]}`),
                  onError: (error) => toastApiError(error),
                },
              )
            }}
            disabled={updateRole.isPending}
          >
            <SelectTrigger className="h-7 w-28 text-xs" aria-label={`Role of ${member.user.name}`}>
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
            className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-destructive rounded-sm"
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

function chunkPassword(value: string): string {
  return value.match(/.{1,4}/g)?.join(' ') ?? value
}

interface PendingMemberRowProps {
  member: ProjectMember
  projectId: string
}

function PendingMemberRow({ member, projectId }: PendingMemberRowProps) {
  const [removing, setRemoving] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [copied, setCopied] = useState(false)
  const removeMember = useRemoveProjectMember(projectId)

  return (
    <>
      <div className="flex items-center gap-3 py-2">
        <div className="w-7 h-7 rounded-full flex items-center justify-center bg-muted/40 border border-dashed border-border" />
        <div className="flex-1 min-w-0">
          <p className="text-xs font-medium truncate">
            {member.user.name}{' '}
            <span className="text-[10px] font-normal uppercase tracking-wide text-muted-foreground">Pending</span>
          </p>
          <p className="text-[11px] text-muted-foreground truncate">{member.user.email}</p>
        </div>
        {member.temp_password && (
          <div className="flex items-center gap-1">
            <code className="font-mono text-[11px] tracking-wider whitespace-nowrap bg-muted/30 border border-border/50 rounded px-1.5 h-6 flex items-center">
              {showPassword ? chunkPassword(member.temp_password) : '•'.repeat(10)}
            </code>
            <button
              className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground rounded-sm"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOff size={12} /> : <Eye size={12} />}
            </button>
            <button
              className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground rounded-sm"
              onClick={async (e) => {
                if (!(await copyToClipboard(member.temp_password ?? '', e.currentTarget))) return
                setCopied(true)
                setTimeout(() => setCopied(false), 1500)
              }}
              aria-label="Copy password"
            >
              {copied ? <Check size={12} /> : <Copy size={12} />}
            </button>
          </div>
        )}
        <EditRightToggle member={member} projectId={projectId} editable />
        <span className={`text-xs font-medium ${ROLE_COLORS[member.role]}`}>{ROLE_LABELS[member.role]}</span>
        <button
          className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-destructive rounded-sm"
          onClick={() => setRemoving(true)}
          aria-label={`Cancel invite for ${member.user.name}`}
        >
          <Trash2 size={12} />
        </button>
      </div>
      <AlertDialog open={removing} onOpenChange={setRemoving}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-sm">Cancel invite?</AlertDialogTitle>
            <AlertDialogDescription className="text-xs">
              This deletes the placeholder account for {member.user.email} — they will no longer be able to log in
              with the temporary password.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-8 text-xs">Keep</AlertDialogCancel>
            <AlertDialogAction
              className="h-8 text-xs bg-destructive text-destructive-foreground"
              onClick={() => removeMember.mutate(member.id, { onSettled: () => setRemoving(false) })}
            >
              Cancel invite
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
  // No default role: Backend can edit, so a quick "Add" must not grant edit by accident
  // (UX-member-role-default). The owner picks a role for every add.
  const [role, setRole] = useState<ProjectRole | null>(null)
  const [searchTimeout, setSearchTimeout] = useState<ReturnType<typeof setTimeout> | null>(null)
  const [searched, setSearched] = useState(false)
  const [newUserName, setNewUserName] = useState('')

  const addMember = useAddProjectMember(projectId)

  const looksLikeEmail = EMAIL_PATTERN.test(query.trim())
  const showInviteNew = searched && !selectedUser && results.length === 0 && looksLikeEmail

  function handleQueryChange(value: string) {
    setQuery(value)
    setSelectedUser(null)
    setSearched(false)
    if (searchTimeout) clearTimeout(searchTimeout)
    if (value.length < 2) { setResults([]); return }
    const t = setTimeout(async () => {
      try {
        const users = await searchUsers(value)
        setResults(users.filter((u) => !existingMemberIds.includes(u.id)))
      } catch {
        setResults([])
      } finally {
        setSearched(true)
      }
    }, 300)
    setSearchTimeout(t)
  }

  function resetForm() {
    setQuery('')
    setSelectedUser(null)
    setResults([])
    setSearched(false)
    setNewUserName('')
    setRole(null)
  }

  function handleAdd() {
    if (!selectedUser || !role) return
    addMember.mutate({ user_id: selectedUser.id, role }, { onSuccess: resetForm, onError: (error) => toastSaveError(error, 'Member') })
  }

  function handleInviteNew() {
    if (!newUserName.trim() || !role) return
    addMember.mutate({ name: newUserName.trim(), email: query.trim(), role }, { onSuccess: resetForm, onError: (error) => toastSaveError(error, 'Member') })
  }

  return (
    <div className="flex flex-col gap-2 pt-3 border-t border-border mt-2">
      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Invite member</p>
      <div className="flex gap-2 items-start">
        <div className="flex-1 relative">
          <Input
            className="h-8 text-xs"
            placeholder="Search by name or email…"
            aria-label="Search users to invite"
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
        <Select value={role} onValueChange={(v) => setRole(v as ProjectRole | null)} disabled={addMember.isPending}>
          <SelectTrigger className="h-8 w-28 text-xs shrink-0" aria-label="Role for the new member">
            <SelectValue placeholder="Pick a role" />
          </SelectTrigger>
          <SelectContent>
            {ASSIGNABLE_ROLES.map((r) => (
              <SelectItem key={r} value={r} className="text-xs">{ROLE_LABELS[r]}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        {!showInviteNew && (
          <Button
            size="sm"
            className="h-8 px-3 text-xs shrink-0"
            onClick={handleAdd}
            disabled={!selectedUser || !role || addMember.isPending}
          >
            <UserPlus size={12} className="mr-1" />
            Add
          </Button>
        )}
      </div>
      {/* Add/Invite stay disabled without a role (UX-member-role-default); say why once the rest is filled. */}
      {!role && (selectedUser || (showInviteNew && newUserName.trim())) && (
        <p className="text-[11px] text-muted-foreground">Pick a role to add them.</p>
      )}
      {showInviteNew && (
        <div className="flex flex-col gap-2 rounded-md border border-dashed border-border p-2">
          <p className="text-[11px] text-muted-foreground">
            No existing account for <span className="font-medium text-foreground">{query.trim()}</span> — provision
            one with a generated temporary password.
          </p>
          <div className="flex gap-2 items-end">
            <div className="flex-1 space-y-1">
              <Label htmlFor="new-member-name" className="text-[10px] text-muted-foreground">Name</Label>
              <Input
                id="new-member-name"
                className="h-8 text-xs"
                placeholder="Full name"
                value={newUserName}
                onChange={(e) => setNewUserName(e.target.value)}
                disabled={addMember.isPending}
              />
            </div>
            <Button
              size="sm"
              className="h-8 px-3 text-xs shrink-0"
              onClick={handleInviteNew}
              disabled={!newUserName.trim() || !role || addMember.isPending}
            >
              <UserPlus size={12} className="mr-1" />
              Invite {query.trim()}
            </Button>
          </div>
        </div>
      )}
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
  const activeMembers = otherMembers.filter((m) => !m.user.must_change_password)
  const pendingMembers = otherMembers.filter((m) => m.user.must_change_password)

  return (
    <div className="flex flex-col">
      <div className="flex items-center gap-1.5 pb-2">
        <span className="text-xs font-medium text-muted-foreground">Roles</span>
        <InfoTip label="roles">
          <div className="flex flex-col gap-1">
            <p>
              Roles apply to this project only. The owner can grant or revoke edit for any member with{' '}
              <span className="font-medium text-foreground">Can edit</span>. Site-wide access is managed separately.
            </p>
            <ul className="flex flex-col gap-0.5">
              {(['owner', ...ASSIGNABLE_ROLES] as const).map((role) => (
                <li key={role}>
                  <span className="font-medium text-foreground">{ROLE_LABELS[role]}</span> {ROLE_DESCRIPTIONS[role]}
                </li>
              ))}
            </ul>
          </div>
        </InfoTip>
      </div>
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
        {activeMembers.map((m) => (
          <MemberRow key={m.id} member={m} projectId={project.id} isOwner={false} canEdit={isOwner} />
        ))}
      </div>
      {isOwner && pendingMembers.length > 0 && (
        <div className="flex flex-col mt-2">
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground pb-1 pt-2 border-t border-border">
            Pending — not yet signed in
          </p>
          <div className="divide-y divide-border">
            {pendingMembers.map((m) => (
              <PendingMemberRow key={m.id} member={m} projectId={project.id} />
            ))}
          </div>
        </div>
      )}
      {isOwner && (
        <InviteRow projectId={project.id} existingMemberIds={(members ?? []).map((m) => m.user_id)} />
      )}
    </div>
  )
}
