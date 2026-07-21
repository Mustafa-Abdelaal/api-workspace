<?php

namespace App\Services;

use App\DataTransferObjects\ProjectVariableDTO;
use App\Enums\ProjectRole;
use App\Models\Project;
use App\Models\ProjectVariable;
use App\Models\User;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;

class ProjectVariableService extends BaseService
{
    public function __construct(
        private readonly ProjectVariable $projectVariable,
        private readonly ProjectMemberService $projectMemberService,
    ) {}

    public function getModel(): Model
    {
        return $this->projectVariable;
    }

    public function list(Project $project): Collection
    {
        return $project->variables()->orderBy('key')->get();
    }

    public function create(Project $project, User $user, ProjectVariableDTO $dto): ProjectVariable
    {
        $this->projectMemberService->assertRole($project, $user, [ProjectRole::Owner, ProjectRole::Backend]);
        $this->validateBeforeCreate($project, $dto);

        return $project->variables()->create($dto->toArray());
    }

    public function findForUser(User $user, string $id): ProjectVariable
    {
        /** @var ProjectVariable */
        return $this->getQuery()
            ->whereHas('project', fn ($q) => $q->whereHas('members', fn ($q2) => $q2->where('user_id', $user->id)))
            ->findOrFail($id);
    }

    public function update(ProjectVariable $projectVariable, User $user, ProjectVariableDTO $dto): ProjectVariable
    {
        $this->projectMemberService->assertRole($projectVariable->project, $user, [ProjectRole::Owner, ProjectRole::Backend]);
        $this->validateBeforeUpdate($projectVariable, $dto);
        $projectVariable->update($dto->toArray());

        return $projectVariable;
    }

    public function delete(ProjectVariable $projectVariable, User $user): void
    {
        $this->projectMemberService->assertRole($projectVariable->project, $user, [ProjectRole::Owner, ProjectRole::Backend]);
        $projectVariable->delete();
    }

    protected function validateBeforeCreate(Project $project, ProjectVariableDTO $dto): void
    {
        Validator::validate($dto->toArray(), [
            'key' => [
                'required',
                Rule::unique('project_variables', 'key')->where('project_id', $project->id),
            ],
        ]);
    }

    protected function validateBeforeUpdate(ProjectVariable $projectVariable, ProjectVariableDTO $dto): void
    {
        if (! array_key_exists('key', $dto->toArray())) {
            return;
        }

        Validator::validate($dto->toArray(), [
            'key' => [
                'required',
                Rule::unique('project_variables', 'key')
                    ->where('project_id', $projectVariable->project_id)
                    ->ignore($projectVariable->id),
            ],
        ]);
    }
}
