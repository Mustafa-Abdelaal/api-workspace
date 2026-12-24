<?php

namespace App\Services;

use App\DataTransferObjects\EndpointDTO;
use App\Models\Endpoint;
use App\Models\Field;
use App\Models\Project;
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

    /** Shared endpoints and `$viewer`'s own local-only ones (ADR 037 §3). */
    public function list(Project $project, User $viewer): Collection
    {
        return $project->endpoints()->where(Endpoint::visibleTo($viewer))->orderBy('order')->orderBy('created_at')->get();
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
            ->where(Endpoint::visibleTo($user))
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

        return DB::transaction(function () use ($project, $user, $endpointIds, $authType, $authConfig) {
            $endpoints = $project->endpoints()->where(Endpoint::visibleTo($user))->whereIn('id', $endpointIds)->get();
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

        return $this->copyToFolder($source->project, $source, $source->folder_id, $source->name.' (copy)', $maxOrder + 1);
    }

    /**
     * Folder duplicate: copies the shared endpoints of each source folder into the folder that
     * `$folderMap` pairs it with, keeping names and order. Local-only rows are private to one
     * member (ADR 037 §3) and are not copied.
     *
     * @param  array<string, string>  $folderMap  source folder id => copy folder id
     */
    public function copyFolderEndpoints(Project $project, User $user, array $folderMap): void
    {
        $this->projectMemberService->assertCanEdit($project, $user);

        $endpoints = $this->getQuery()
            ->where('project_id', $project->id)
            ->whereIn('folder_id', array_keys($folderMap))
            ->whereNull('local_owner_id')
            ->orderBy('order')
            ->orderBy('created_at')
            ->get();

        /** @var Endpoint $endpoint */
        foreach ($endpoints as $endpoint) {
            $this->copyToFolder($project, $endpoint, $folderMap[$endpoint->folder_id], $endpoint->name, $endpoint->order);
        }
    }

    /** A copy has no `source_key`/`source_hash`, so it is a hand-made row that sync never deletes. */
    private function copyToFolder(Project $project, Endpoint $source, ?string $folderId, ?string $name, int $order): Endpoint
    {
        $copy = $project->endpoints()->create([
            'folder_id' => $folderId,
            'resource_id' => $source->resource_id,
            'response_shape' => $source->response_shape,
            'response_wrapped' => $source->response_wrapped,
            'request_schema_id' => $source->request_schema_id,
            'method' => $source->method,
            'path' => $source->path,
            'name' => $name,
            'description' => $source->description,
            'notes' => $source->notes,
            'field_notes' => $source->field_notes,
            'auth_type' => $source->auth_type,
            'auth_config' => $source->auth_config,
            'query_params' => $source->query_params,
            'query_param_docs' => $source->query_param_docs,
            'headers' => $source->headers,
            'path_params' => $source->path_params,
            'path_param_docs' => $source->path_param_docs,
            'body' => $source->body,
            'body_mode' => $source->body_mode,
            'chain_rules' => $source->chain_rules,
            'wait_seconds' => $source->getAttribute('wait_seconds'),
            'order' => $order,
        ]);
        // The keys the endpoint adds to its Resource are part of its response contract (ADR 030 §2).
        foreach ($source->responseFields()->orderBy('created_at')->get() as $field) {
            $copy->responseFields()->create($field->only((new Field)->getFillable()));
        }

        return $copy;
    }

    /** Import path (ADR 028 §1): the project's imported endpoints (any with a `source_key`).
     *  @return Collection<int, Endpoint> */
    public function listSourcedForImport(Project $project): Collection
    {
        /** @var Collection<int, Endpoint> */
        return $this->getQuery()
            ->where('project_id', $project->id)
            ->whereNotNull('source_key')
            ->orderBy('order')
            ->get();
    }

    /** Import path: a new imported endpoint, last among its siblings (ADR 028 §4). A personal push
     *  creates it local-only to its member (ADR 037 §3). */
    public function createForImport(Project $project, EndpointDTO $dto, string $sourceKey, string $sourceHash, ?User $localOwner = null): Endpoint
    {
        $this->validateBeforeCreate($project, $dto, $localOwner?->id);
        $data = $dto->toArray();

        return $project->endpoints()->create([
            ...$data,
            'order' => $this->nextOrder($project, $data['folder_id'] ?? null),
            'source_key' => $sourceKey,
            'source_hash' => $sourceHash,
            'local_owner_id' => $localOwner?->id,
        ]);
    }

    /** Import path: a shared contract now has this local-only endpoint, so everyone sees it (ADR 037 §3). */
    public function promoteForImport(Project $project, Endpoint $endpoint): void
    {
        if ($endpoint->project_id !== $project->id) {
            throw new ModelNotFoundException;
        }
        $endpoint->update(['local_owner_id' => null]);
    }

    /** Import path: rewrites an imported endpoint's contract parts and clears a removal mark. */
    public function updateContractForImport(Project $project, Endpoint $endpoint, EndpointDTO $dto, string $sourceHash): Endpoint
    {
        if ($endpoint->project_id !== $project->id) {
            throw new ModelNotFoundException;
        }
        $this->validateBeforeUpdate($endpoint, $dto);
        $endpoint->update([...$dto->toArray(), 'source_hash' => $sourceHash, 'source_removed_at' => null]);

        return $endpoint;
    }

    /** Import path: files an endpoint that sits at the root into its folder, last among its siblings. */
    public function placeInFolderForImport(Project $project, Endpoint $endpoint, ?string $folderId): void
    {
        if ($endpoint->project_id !== $project->id) {
            throw new ModelNotFoundException;
        }
        $endpoint->update(['folder_id' => $folderId, 'order' => $this->nextOrder($project, $folderId)]);
    }

    /** Import path: clears the removal mark of an endpoint whose key is back with the contract its row
     *  already has, without rewriting anything else (ADR 031 §4). */
    public function clearRemovedForImport(Project $project, Endpoint $endpoint): void
    {
        if ($endpoint->project_id !== $project->id) {
            throw new ModelNotFoundException;
        }
        $endpoint->update(['source_removed_at' => null]);
    }

    private function nextOrder(Project $project, ?string $folderId): int
    {
        return ($project->endpoints()->where('folder_id', $folderId)->max('order') ?? -1) + 1;
    }

    /** A shared endpoint links only shared Resources and request DTOs; a local-only one also its
     *  owner's own (`$localOwnerId`, ADR 037 §3), so nobody gets a link they can't open. */
    protected function validateBeforeCreate(Project $project, EndpointDTO $dto, ?string $localOwnerId = null): void
    {
        $owned = fn ($q) => $q->whereNull('local_owner_id')->orWhere('local_owner_id', $localOwnerId);
        Validator::validate($dto->toArray(), [
            'resource_id' => ['nullable', Rule::exists('resources', 'id')->where('project_id', $project->id)->where($owned)],
            'request_schema_id' => ['nullable', Rule::exists('request_dtos', 'id')
                ->where(fn ($q) => $q->whereIn('endpoint_id', $project->endpoints()->where($owned)->pluck('id')->toArray()))],
            'folder_id' => ['nullable', Rule::exists('folders', 'id')->where('project_id', $project->id)],
        ]);
    }

    protected function validateBeforeUpdate(Endpoint $endpoint, EndpointDTO $dto): void
    {
        $owned = fn ($q) => $q->whereNull('local_owner_id')->orWhere('local_owner_id', $endpoint->local_owner_id);
        Validator::validate($dto->toArray(), [
            'resource_id' => ['nullable', Rule::exists('resources', 'id')->where('project_id', $endpoint->project_id)->where($owned)],
            'request_schema_id' => ['nullable', Rule::exists('request_dtos', 'id')
                ->where(fn ($q) => $q->whereIn('endpoint_id', Endpoint::where('project_id', $endpoint->project_id)->where($owned)->pluck('id')->toArray()))],
            'folder_id' => ['nullable', Rule::exists('folders', 'id')->where('project_id', $endpoint->project_id)],
        ]);
    }
}
