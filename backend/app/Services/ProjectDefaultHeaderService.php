<?php

namespace App\Services;

use App\DataTransferObjects\ProjectDefaultHeaderDTO;
use App\Enums\ProjectRole;
use App\Models\Project;
use App\Models\ProjectDefaultHeader;
use App\Models\User;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\ModelNotFoundException;

class ProjectDefaultHeaderService extends BaseService
{
    public function __construct(private readonly ProjectDefaultHeader $projectDefaultHeader) {}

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
        $members = $project->relationLoaded('members') ? $project->members : $project->members()->get();
        $member = $members->where('user_id', $user->id)->first();

        if (! $member || ! in_array($member->role, [ProjectRole::Owner, ProjectRole::Backend])) {
            throw new ModelNotFoundException;
        }
    }
}
