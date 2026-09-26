<?php

namespace App\Services;

use App\DataTransferObjects\ProjectMemberDTO;
use App\Enums\ProjectRole;
use App\Models\Project;
use App\Models\ProjectMember;
use App\Models\User;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class ProjectMemberService extends BaseService
{
    public function __construct(
        private readonly ProjectMember $projectMember,
        private readonly UserService $userService,
    ) {}

    public function getModel(): Model
    {
        return $this->projectMember;
    }

    public function list(Project $project): Collection
    {
        return $project->members()->with(['user', 'project'])->get();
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

        return DB::transaction(function () use ($project, $dto): ProjectMember {
            $userId = $dto->userId;

            if ($userId === null && $dto->email !== null) {
                $userId = $this->userService->createPending($dto->name, $dto->email)->id;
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

            return $member;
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

        $member->delete();

        if ($pendingUser && ! $pendingUser->projectMemberships()->exists()) {
            $pendingUser->delete();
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
