<?php

namespace App\Services;

use App\DataTransferObjects\EndpointDTO;
use App\Models\Endpoint;
use App\Models\Project;
use App\Models\ProjectIntegration;
use App\Models\User;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\ModelNotFoundException;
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
        $this->projectMemberService->assertCanEdit($project, $user);
        $this->validateBeforeCreate($project, $dto);

        $data = $dto->toArray();
        if (! array_key_exists('order', $data)) {
            $data['order'] = $this->nextOrder($project, $data['folder_id'] ?? null);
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
        $this->projectMemberService->assertCanEdit($endpoint->project, $user);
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
        $this->projectMemberService->assertCanEdit($project, $user);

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
        $this->projectMemberService->assertCanEdit($endpoint->project, $user);
        $endpoint->delete();
    }

    public function duplicate(Endpoint $source, User $user): Endpoint
    {
        $this->projectMemberService->assertCanEdit($source->project, $user);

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

    /** Integration path (ADR 027 §3): the project's imported endpoints (any with a `source_key`).
     *  @return Collection<int, Endpoint> */
    public function listSourcedForIntegration(ProjectIntegration $integration): Collection
    {
        /** @var Collection<int, Endpoint> */
        return $this->getQuery()
            ->where('project_id', $integration->project_id)
            ->whereNotNull('source_key')
            ->orderBy('order')
            ->get();
    }

    /** Integration path: a new imported endpoint, last among its siblings (ADR 028 §4). */
    public function createForIntegration(ProjectIntegration $integration, EndpointDTO $dto, string $sourceKey, string $sourceHash): Endpoint
    {
        /** @var Project $project */
        $project = $integration->project;
        $this->validateBeforeCreate($project, $dto);
        $data = $dto->toArray();

        return $project->endpoints()->create([
            ...$data,
            'order' => $this->nextOrder($project, $data['folder_id'] ?? null),
            'source_key' => $sourceKey,
            'source_hash' => $sourceHash,
        ]);
    }

    /** Integration path: rewrites an imported endpoint's contract parts and clears a removal mark. */
    public function updateContractForIntegration(ProjectIntegration $integration, Endpoint $endpoint, EndpointDTO $dto, string $sourceHash): Endpoint
    {
        if ($endpoint->project_id !== $integration->project_id) {
            throw new ModelNotFoundException;
        }
        $this->validateBeforeUpdate($endpoint, $dto);
        $endpoint->update([...$dto->toArray(), 'source_hash' => $sourceHash, 'source_removed_at' => null]);

        return $endpoint;
    }

    /** Integration path: marks endpoints whose key the pushed document no longer has; never deletes them.
     *  @param  list<string>  $endpointIds */
    public function markRemovedForIntegration(ProjectIntegration $integration, array $endpointIds): void
    {
        $this->getQuery()
            ->where('project_id', $integration->project_id)
            ->whereIn('id', $endpointIds)
            ->update(['source_removed_at' => now()]);
    }

    private function nextOrder(Project $project, ?string $folderId): int
    {
        return ($project->endpoints()->where('folder_id', $folderId)->max('order') ?? -1) + 1;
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
