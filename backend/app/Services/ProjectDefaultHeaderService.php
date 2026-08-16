<?php

namespace App\Services;

use App\DataTransferObjects\ProjectDefaultHeaderDTO;
use App\Enums\ProjectRole;
use App\Models\Project;
use App\Models\ProjectDefaultHeader;
use App\Models\User;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;

class ProjectDefaultHeaderService extends BaseService
{
    public function __construct(
        private readonly ProjectDefaultHeader $projectDefaultHeader,
        private readonly ProjectMemberService $projectMemberService,
    ) {}

    public function getModel(): Model
    {
        return $this->projectDefaultHeader;
    }

    public function list(Project $project): Collection
    {
        return $project->defaultHeaders()->orderBy('order')->get();
    }

    public function create(Project $project, User $user, ProjectDefaultHeaderDTO $dto): ProjectDefaultHeader
    {
        $this->enforceEditAccess($project, $user);
        $this->validateBeforeCreate($project, $dto);

        /** @var ProjectDefaultHeader */
        return $project->defaultHeaders()->create($dto->toArray());
    }

    public function findForUser(User $user, string $id): ProjectDefaultHeader
    {
        /** @var ProjectDefaultHeader */
        return $this->getQuery()
            ->with(['project.members'])
            ->whereHas('project', fn ($q) => $q->whereHas('members', fn ($q2) => $q2->where('user_id', $user->id)))
            ->findOrFail($id);
    }

    public function update(ProjectDefaultHeader $header, User $user, ProjectDefaultHeaderDTO $dto): ProjectDefaultHeader
    {
        $this->enforceEditAccess($header->project, $user);
        $this->validateBeforeUpdate($header, $dto);
        $header->update($dto->toArray());

        return $header;
    }

    public function delete(ProjectDefaultHeader $header, User $user): void
    {
        $this->enforceEditAccess($header->project, $user);
        $header->delete();
    }

    public function seedDefaults(Project $project): void
    {
        $project->defaultHeaders()->createMany([
            ['key' => 'Content-Type', 'value' => 'application/json', 'order' => 0],
            ['key' => 'Accept', 'value' => 'application/json', 'order' => 1],
        ]);
    }

    private function enforceEditAccess(Project $project, User $user): void
    {
        $this->projectMemberService->assertRole($project, $user, [ProjectRole::Owner, ProjectRole::Backend]);
    }

    /**
     * Table collation is case-insensitive (utf8mb4_unicode_ci), so this also rejects a
     * key that only differs by case from an existing header on the same project (Phase
     * 6.2 P0-2) — mirrors `EnvironmentVariableService::validateBeforeCreate`.
     */
    private function validateBeforeCreate(Project $project, ProjectDefaultHeaderDTO $dto): void
    {
        Validator::validate($dto->toArray(), [
            'key' => [
                'required',
                Rule::unique('project_default_headers', 'key')->where('project_id', $project->id),
            ],
        ]);
    }

    private function validateBeforeUpdate(ProjectDefaultHeader $header, ProjectDefaultHeaderDTO $dto): void
    {
        if (! array_key_exists('key', $dto->toArray())) {
            return;
        }

        Validator::validate($dto->toArray(), [
            'key' => [
                'required',
                Rule::unique('project_default_headers', 'key')
                    ->where('project_id', $header->project_id)
                    ->ignore($header->id),
            ],
        ]);
    }
}
