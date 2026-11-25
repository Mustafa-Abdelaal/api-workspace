<?php

namespace App\Services;

use App\DataTransferObjects\CreateAdminUserDTO;
use App\Models\Project;
use App\Models\User;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class AdminUserService extends BaseService
{
    public function __construct(
        private readonly User $user,
        private readonly Project $project,
        private readonly ProjectMemberService $projectMemberService,
        private readonly OfficialProjectService $officialProjectService,
    ) {}

    public function getModel(): Model
    {
        return $this->user;
    }

    public function list(): Collection
    {
        return $this->getQuery()
            ->with('projectMemberships.project')
            ->orderBy('created_at')
            ->get();
    }

    public function create(CreateAdminUserDTO $dto): User
    {
        $this->validateBeforeCreate($dto);

        /** @var User $user */
        $user = $this->getQuery()->create($dto->toArray());

        if ($dto->projectId !== null) {
            /** @var Project $project */
            $project = $this->project->newQuery()->findOrFail($dto->projectId);
            $this->projectMemberService->assignUser($project, $user, $dto->role);
        }

        $this->officialProjectService->addAccount($user);

        return $user->load('projectMemberships.project');
    }

    protected function validateBeforeCreate(CreateAdminUserDTO $dto): void
    {
        Validator::validate(['email' => $dto->email], [
            'email' => ['required', 'string', 'email', Rule::unique('users', 'email')],
        ]);
    }

    public function delete(User $target, User $actingUser): void
    {
        if ($target->id === $actingUser->id) {
            throw ValidationException::withMessages([
                'user' => ['You cannot delete your own account.'],
            ]);
        }

        DB::transaction(function () use ($target): void {
            // The account's private local work goes explicitly first (ADR 037 §3): the FKs alone would
            // make its local-only Resources shared and leave its endpoints' response fields behind.
            foreach ($target->projectMemberships()->pluck('project_id') as $projectId) {
                $this->projectMemberService->deleteLocalWork($target, $projectId);
            }
            $target->delete();
        });
    }
}
