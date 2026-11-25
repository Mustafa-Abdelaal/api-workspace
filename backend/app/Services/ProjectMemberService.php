<?php

namespace App\Services;

use App\DataTransferObjects\ProjectMemberDTO;
use App\Enums\ProjectRole;
use App\Mail\MemberInvitationMail;
use App\Models\Project;
use App\Models\ProjectMember;
use App\Models\Resource;
use App\Models\User;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Throwable;

use function Illuminate\Support\defer;

class ProjectMemberService extends BaseService
{
    public function __construct(
        private readonly ProjectMember $projectMember,
        private readonly UserService $userService,
        private readonly SyncDeletionService $syncDeletionService,
        private readonly OfficialProjectService $officialProjectService,
    ) {}

    public function getModel(): Model
    {
        return $this->projectMember;
    }

    /** Every member of the project. In the official project, which every account joins, a viewer who
     *  can't edit sees only themselves and the editors, so no account can read every other account's
     *  name and email. `$viewer` null (the admin view) lists everyone. */
    public function list(Project $project, ?User $viewer = null): Collection
    {
        $members = $project->members()->with(['user', 'project'])->get();

        if ($viewer === null || $this->officialProjectService->officialProject()?->id !== $project->id) {
            return $members;
        }

        $mine = $members->firstWhere('user_id', $viewer->id);

        if ($mine?->canEdit()) {
            return $members;
        }

        return $members->filter(fn (ProjectMember $m): bool => $m->user_id === $viewer->id || $m->canEdit())->values();
    }

    public function createOwner(Project $project, User $user): ProjectMember
    {
        /** @var ProjectMember $member */
        $member = $project->members()->create([
            'user_id' => $user->id,
            'role' => ProjectRole::Owner,
        ]);

        return $member;
    }

    public function create(Project $project, User $actor, ProjectMemberDTO $dto): ProjectMember
    {
        $this->enforceOwner($project, $actor);

        $provisioned = false;

        $member = DB::transaction(function () use ($project, $dto, &$provisioned): ProjectMember {
            $userId = $dto->userId;

            if ($userId === null && $dto->email !== null) {
                $userId = $this->userService->createPending($dto->name, $dto->email)->id;
                $provisioned = true;
            }

            $this->validateBeforeCreate($project, $userId);

            $role = ProjectRole::from((string) $dto->role);

            /** @var ProjectMember $member */
            $member = $project->members()->create([
                'user_id' => $userId,
                'role' => $role,
                'edit_override' => $this->normalizeEditOverride($role, $dto->canEdit),
            ]);

            $member->load('user');

            // A freshly invited account joins the official Postboy API project too, view-only.
            if ($provisioned) {
                $this->officialProjectService->addAccount($member->user);
            }

            return $member;
        });

        if ($provisioned) {
            $this->sendInvitation($member, $project, $actor);
        }

        return $member;
    }

    /**
     * Emails a newly provisioned member their temporary password once the response
     * has been sent. A failed send is only logged: the owner can still reveal and
     * copy the password from the Members tab.
     */
    private function sendInvitation(ProjectMember $member, Project $project, User $actor): void
    {
        $user = $member->user;
        $mail = new MemberInvitationMail(
            $user->name,
            $project->name,
            $actor->name,
            Crypt::decryptString((string) $user->temp_password_encrypted),
        );

        defer(function () use ($user, $mail): void {
            try {
                Mail::to($user)->send($mail);
            } catch (Throwable $e) {
                Log::warning('Member invitation email failed', ['user_id' => $user->id, 'error' => $e->getMessage()]);
            }
        });
    }

    public function assignUser(Project $project, User $user, string $role): ProjectMember
    {
        $this->validateBeforeCreate($project, $user->id);

        /** @var ProjectMember $member */
        $member = $project->members()->create([
            'user_id' => $user->id,
            'role' => $role,
        ]);

        return $member;
    }

    public function findWithOwnerCheck(User $actor, string $id): ProjectMember
    {
        /** @var ProjectMember $member */
        $member = $this->getQuery()->with(['user', 'project'])->findOrFail($id);

        if ($member->project->created_by !== $actor->id) {
            throw new ModelNotFoundException;
        }

        return $member;
    }

    public function update(ProjectMember $member, User $actor, ProjectMemberDTO $dto): ProjectMember
    {
        $this->enforceOwner($member->project, $actor);
        $this->validateBeforeUpdate($member, $dto);

        $role = array_key_exists('role', $dto->toArray()) ? ProjectRole::from((string) $dto->role) : $member->role;
        $canEdit = array_key_exists('can_edit', $dto->toArray()) ? $dto->canEdit : $member->edit_override;

        $member->update([
            'role' => $role,
            'edit_override' => $this->normalizeEditOverride($role, $canEdit),
        ]);

        return $member;
    }

    public function delete(ProjectMember $member, User $actor): void
    {
        $this->enforceOwner($member->project, $actor);

        if ($member->role === ProjectRole::Owner) {
            throw ValidationException::withMessages([
                'member' => ['The project owner cannot be removed from the project.'],
            ]);
        }

        $pendingUser = $member->user->must_change_password ? $member->user : null;

        DB::transaction(function () use ($member, $pendingUser): void {
            // A removed member's personal sync code stops working with their membership (ADR 037 §2).
            $member->user->integrationUserTokens()
                ->whereHas('integration', fn ($q) => $q->where('project_id', $member->project_id))
                ->delete();
            $this->deleteLocalWork($member->user, $member->project_id);

            $member->delete();

            if ($pendingUser) {
                $this->deleteIfOrphaned($pendingUser);
            }
        });
    }

    /** Deletes a pending (never signed-in) account left with no membership but the official project's,
     *  which every account gets, so cancelling an invite leaves no account behind. */
    private function deleteIfOrphaned(User $pendingUser): void
    {
        $official = $this->officialProjectService->officialProject();
        $others = $pendingUser->projectMemberships()
            ->when($official !== null, fn ($q) => $q->where('project_id', '!=', $official?->id));

        if ($others->exists()) {
            return;
        }

        $pendingUser->projectMemberships()->delete();
        $pendingUser->delete();
    }

    /** A removed member's (or deleted account's) environment selection and active logins (ADR 039 §3), private local
     *  environment (with its variables and contract, through their FKs) and local-only endpoints and Resources in the project go with
     *  their membership (ADR 037 §2–§3). Endpoints first, through the sync delete path (ADR 037 §5),
     *  so Workflow steps bound to them are detached and their fields go too: an endpoint's Resource
     *  can't be deleted while an endpoint still points at it. A local-only Resource a shared row
     *  still references (a person linked it by hand) is made shared instead.
     *  Public for `AdminUserService::delete`, which runs it for every project of a deleted account. */
    public function deleteLocalWork(User $user, string $projectId): void
    {
        $user->environmentSelections()->where('project_id', $projectId)->delete();
        $user->authLoginSelections()->whereHas('authArea', fn ($q) => $q->where('project_id', $projectId))->delete();
        $user->localEnvironments()->where('project_id', $projectId)->delete();
        $this->deleteLocalRows($user, $projectId);
    }

    /** `$user`'s local-only endpoints and Resources in the project, as `deleteLocalWork` describes.
     *  Public for `EnvironmentService::pruneExpiredLocal`, which runs it when their local environment
     *  expires (ADR 037 §4). */
    public function deleteLocalRows(User $user, string $projectId): void
    {
        $this->syncDeletionService->deleteEndpoints(
            $projectId,
            $user->localEndpoints()->where('project_id', $projectId)->pluck('id')->all(),
            [],
            $user->id,
        );
        // Anything the delete path skipped (it touches only rows with a source key) still goes.
        foreach ($user->localEndpoints()->where('project_id', $projectId)->get() as $endpoint) {
            $endpoint->delete();
        }
        /** @var \App\Models\Resource $resource */
        // Children before parents, so a parent sees only the children that stay.
        foreach ($user->localResources()->where('project_id', $projectId)->orderByRaw('parent_id is null')->get() as $resource) {
            if ($resource->endpoints()->exists() || $resource->children()->exists()) {
                $resource->update(['local_owner_id' => null]);
            } else {
                $resource->delete();
            }
        }
    }

    protected function validateBeforeCreate(Project $project, ?string $userId): void
    {
        Validator::validate(['user_id' => $userId], [
            'user_id' => [
                Rule::unique('project_members')->where('project_id', $project->id),
            ],
        ], [
            'user_id.unique' => 'This user is already a member of the project.',
        ]);
    }

    protected function validateBeforeUpdate(ProjectMember $member, ProjectMemberDTO $dto): void
    {
        if ($member->role !== ProjectRole::Owner) {
            return;
        }

        if (array_key_exists('role', $dto->toArray())) {
            throw ValidationException::withMessages([
                'role' => ['The owner role cannot be changed.'],
            ]);
        }

        throw ValidationException::withMessages([
            'can_edit' => ['The project owner can always edit.'],
        ]);
    }

    /** Stores an override only while it differs from the role's default, so a member
     *  whose right matches their role carries no override (ADR 025). */
    private function normalizeEditOverride(ProjectRole $role, ?bool $canEdit): ?bool
    {
        if ($role === ProjectRole::Owner || $canEdit === null || $canEdit === $role->editsByDefault()) {
            return null;
        }

        return $canEdit;
    }

    private function enforceOwner(Project $project, User $actor): void
    {
        if ($project->created_by !== $actor->id) {
            throw new ModelNotFoundException;
        }
    }

    /** The one backend definition of "may edit this project's content" (ADR 025):
     *  a non-member, or a member without the edit right, gets a 404 (hide-existence). */
    public function assertCanEdit(Project $project, User $user): void
    {
        $members = $project->relationLoaded('members') ? $project->members : $project->members()->get();
        /** @var ProjectMember|null $member */
        $member = $members->where('user_id', $user->id)->first();

        if (! $member || ! $member->canEdit()) {
            throw new ModelNotFoundException;
        }
    }
}
