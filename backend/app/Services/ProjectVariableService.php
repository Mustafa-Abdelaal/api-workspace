<?php

namespace App\Services;

use App\DataTransferObjects\ProjectVariableDTO;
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
        $this->projectMemberService->assertCanEdit($project, $user);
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
        $this->projectMemberService->assertCanEdit($projectVariable->project, $user);
        $this->validateBeforeUpdate($projectVariable, $dto);
        $projectVariable->update($dto->toArray());

        return $projectVariable;
    }

    public function delete(ProjectVariable $projectVariable, User $user): void
    {
        $this->projectMemberService->assertCanEdit($projectVariable->project, $user);
        $projectVariable->delete();
    }

    /** Import path (ADR 032): whether the project already defines `$key` (case-insensitively, per
     *  the collation), in which case the import adds no environment variable that would shadow it. */
    public function existsForImport(Project $project, string $key): bool
    {
        return $this->getQuery()->where('project_id', $project->id)->where('key', $key)->exists();
    }

    /** Import path (ADR 032): a `{{name}}` becomes a project variable only when the project has no
     *  environment to mirror it into, and only if the project has none with that key yet. */
    public function createIfMissingForImport(Project $project, string $key, ?string $value, bool $isSecret = false): void
    {
        if (! $this->existsForImport($project, $key)) {
            $this->getQuery()->create(['project_id' => $project->id, 'key' => $key, 'value' => $value, 'is_secret' => $isSecret]);
        }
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
