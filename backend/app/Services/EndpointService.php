<?php

namespace App\Services;

use App\DataTransferObjects\EndpointDTO;
use App\Models\Endpoint;
use App\Models\Project;
use App\Models\User;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;

class EndpointService extends BaseService
{
    public function __construct(private readonly Endpoint $endpoint) {}

    public function getModel(): Model
    {
        return $this->endpoint;
    }

    public function list(Project $project): Collection
    {
        return $project->endpoints()->latest()->get();
    }

    public function create(Project $project, EndpointDTO $dto): Endpoint
    {
        $this->validateBeforeCreate($project, $dto);

        return $project->endpoints()->create($dto->toArray());
    }

    public function findForUser(User $user, string $id): Endpoint
    {
        /** @var Endpoint */
        return $this->getQuery()
            ->whereHas('project', fn ($q) => $q->whereHas('members', fn ($q2) => $q2->where('user_id', $user->id)))
            ->findOrFail($id);
    }

    public function update(Endpoint $endpoint, EndpointDTO $dto): Endpoint
    {
        $this->validateBeforeUpdate($endpoint, $dto);
        $endpoint->update($dto->toArray());

        return $endpoint;
    }

    public function delete(Endpoint $endpoint): void
    {
        $endpoint->delete();
    }

    protected function validateBeforeCreate(Project $project, EndpointDTO $dto): void
    {
        Validator::validate($dto->toArray(), [
            'resource_id' => ['nullable', Rule::exists('resources', 'id')->where('project_id', $project->id)],
            'folder_id' => ['nullable', Rule::exists('folders', 'id')->where('project_id', $project->id)],
        ]);
    }

    protected function validateBeforeUpdate(Endpoint $endpoint, EndpointDTO $dto): void
    {
        Validator::validate($dto->toArray(), [
            'resource_id' => ['nullable', Rule::exists('resources', 'id')->where('project_id', $endpoint->project_id)],
            'folder_id' => ['nullable', Rule::exists('folders', 'id')->where('project_id', $endpoint->project_id)],
        ]);
    }
}
