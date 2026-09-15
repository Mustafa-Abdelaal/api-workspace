<?php

namespace App\Services;

use App\DataTransferObjects\EndpointDTO;
use App\Enums\ProjectRole;
use App\Models\Endpoint;
use App\Models\Project;
use App\Models\User;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;

class EndpointService extends BaseService
{
    public function __construct(
        private readonly Endpoint $endpoint,
        private readonly ProjectMemberService $projectMemberService,
    ) {}

    public function getModel(): Model
    {
        return $this->endpoint;
    }

    public function list(Project $project): Collection
    {
        return $project->endpoints()->orderBy('order')->orderBy('created_at')->get();
    }

    public function create(Project $project, User $user, EndpointDTO $dto): Endpoint
    {
        $this->projectMemberService->assertRole($project, $user, [ProjectRole::Owner, ProjectRole::Backend]);
        $this->validateBeforeCreate($project, $dto);

        $data = $dto->toArray();
        if (! array_key_exists('order', $data)) {
            $folderId = $data['folder_id'] ?? null;
            $maxOrder = $project->endpoints()->where('folder_id', $folderId)->max('order') ?? -1;
            $data['order'] = $maxOrder + 1;
        }

        return $project->endpoints()->create($data);
    }

    public function findForUser(User $user, string $id): Endpoint
    {
        /** @var Endpoint */
        return $this->getQuery()
            ->whereHas('project', fn ($q) => $q->whereHas('members', fn ($q2) => $q2->where('user_id', $user->id)))
            ->findOrFail($id);
    }

    public function update(Endpoint $endpoint, User $user, EndpointDTO $dto): Endpoint
    {
        $this->projectMemberService->assertRole($endpoint->project, $user, [ProjectRole::Owner, ProjectRole::Backend]);
        $this->validateBeforeUpdate($endpoint, $dto);
        $endpoint->update($dto->toArray());

        return $endpoint;
    }

    /**
     * Reassigns auth_type/auth_config on every given endpoint, scoped strictly to
     * $project — an id for another project is silently dropped rather than 404ing
     * the whole batch, matching the picker's own selection being built only from
     * that project's own endpoint tree. Used by the "bulk reassign endpoint auth"
     * tool in Project Settings' Auth tab, whose primary use case is selecting most/
     * all of a project's endpoints and switching them to 'inherit'.
     */
    public function bulkUpdateAuth(Project $project, User $user, array $endpointIds, string $authType, ?array $authConfig): Collection
    {
        $this->projectMemberService->assertRole($project, $user, [ProjectRole::Owner, ProjectRole::Backend]);

        return DB::transaction(function () use ($project, $endpointIds, $authType, $authConfig) {
            $endpoints = $project->endpoints()->whereIn('id', $endpointIds)->get();
            foreach ($endpoints as $endpoint) {
                $endpoint->update(['auth_type' => $authType, 'auth_config' => $authConfig]);
            }

            return $endpoints;
        });
    }

    public function delete(Endpoint $endpoint, User $user): void
    {
        $this->projectMemberService->assertRole($endpoint->project, $user, [ProjectRole::Owner, ProjectRole::Backend]);
        $endpoint->delete();
    }

    public function duplicate(Endpoint $source, User $user): Endpoint
    {
        $this->projectMemberService->assertRole($source->project, $user, [ProjectRole::Owner, ProjectRole::Backend]);

        $maxOrder = $source->project->endpoints()
            ->where('folder_id', $source->folder_id)
            ->max('order') ?? -1;

        return $source->project->endpoints()->create([
            'folder_id' => $source->folder_id,
            'resource_id' => $source->resource_id,
            'request_schema_id' => $source->request_schema_id,
            'method' => $source->method,
            'path' => $source->path,
            'name' => $source->name.' (copy)',
            'description' => $source->description,
            'auth_type' => $source->auth_type,
            'auth_config' => $source->auth_config,
            'query_params' => $source->query_params,
            'headers' => $source->headers,
            'path_params' => $source->path_params,
            'body' => $source->body,
            'body_mode' => $source->body_mode,
            'order' => $maxOrder + 1,
        ]);
    }

    protected function validateBeforeCreate(Project $project, EndpointDTO $dto): void
    {
        Validator::validate($dto->toArray(), [
            'resource_id' => ['nullable', Rule::exists('resources', 'id')->where('project_id', $project->id)],
            'request_schema_id' => ['nullable', Rule::exists('request_dtos', 'id')
                ->where(fn ($q) => $q->whereIn('endpoint_id', $project->endpoints()->pluck('id')->toArray()))],
            'folder_id' => ['nullable', Rule::exists('folders', 'id')->where('project_id', $project->id)],
        ]);
    }

    protected function validateBeforeUpdate(Endpoint $endpoint, EndpointDTO $dto): void
    {
        Validator::validate($dto->toArray(), [
            'resource_id' => ['nullable', Rule::exists('resources', 'id')->where('project_id', $endpoint->project_id)],
            'request_schema_id' => ['nullable', Rule::exists('request_dtos', 'id')
                ->where(fn ($q) => $q->whereIn('endpoint_id', Endpoint::where('project_id', $endpoint->project_id)->pluck('id')->toArray()))],
            'folder_id' => ['nullable', Rule::exists('folders', 'id')->where('project_id', $endpoint->project_id)],
        ]);
    }
}
