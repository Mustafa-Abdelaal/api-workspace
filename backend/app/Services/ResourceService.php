<?php

namespace App\Services;

use App\DataTransferObjects\ResourceDTO;
use App\Models\Endpoint;
use App\Models\Field;
use App\Models\Project;
use App\Models\RequestDTO;
use App\Models\Resource;
use App\Models\User;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class ResourceService extends BaseService
{
    public function __construct(
        private readonly Resource $resource,
        private readonly ProjectMemberService $projectMemberService,
    ) {}

    public function getModel(): Model
    {
        return $this->resource;
    }

    /** Shared Resources and `$viewer`'s own local-only ones (ADR 037 §3). */
    public function list(Project $project, User $viewer): Collection
    {
        return $project->resources()->where(Resource::visibleTo($viewer))->latest()->get();
    }

    public function create(Project $project, User $user, ResourceDTO $dto): Resource
    {
        $this->projectMemberService->assertCanEdit($project, $user);
        $this->validateBeforeCreate($project, $dto);

        return $project->resources()->create($dto->toArray());
    }

    public function findForUser(User $user, string $id): Resource
    {
        /** @var resource */
        return $this->getQuery()
            ->whereHas('project', fn ($q) => $q->whereHas('members', fn ($q2) => $q2->where('user_id', $user->id)))
            ->where(Resource::visibleTo($user))
            ->findOrFail($id);
    }

    public function update(Resource $resource, User $user, ResourceDTO $dto): Resource
    {
        $this->projectMemberService->assertCanEdit($resource->project, $user);
        $this->validateBeforeUpdate($resource, $dto);
        $resource->update($dto->toArray());

        return $resource;
    }

    /**
     * Everything currently referencing this resource, surfaced up front so a user
     * deciding whether to delete it isn't stuck guessing which of the three delete
     * guards below (child resources / endpoints / nested fields) would actually
     * fire, or what specifically it's blocked on — previously the generic 422
     * message named none of it (found via UX audit: "doesn't say which").
     */
    public function getUsages(Resource $resource, User $viewer): array
    {
        // Another member's local-only endpoint or Resource stays hidden here too (ADR 037 §3).
        $visible = fn (?Model $row): bool => $row === null || in_array($row->getAttribute('local_owner_id'), [null, $viewer->id], true);
        $nestedFields = Field::where('resource_id', $resource->id)->with('fieldable')->get()
            ->filter(fn (Field $field) => $visible($field->fieldable instanceof RequestDTO ? $field->fieldable->endpoint : $field->fieldable));

        return [
            'children' => $resource->children()->where(Resource::visibleTo($viewer))->get(['id', 'name'])
                ->map(fn (Resource $r) => ['id' => $r->id, 'name' => $r->name])->values()->all(),
            'endpoints' => $resource->endpoints()->where(Endpoint::visibleTo($viewer))->get(['id', 'name', 'method', 'path'])
                ->map(fn (Endpoint $e) => ['id' => $e->id, 'name' => $e->name, 'method' => $e->method, 'path' => $e->path])
                ->values()->all(),
            'nested_in_fields' => $nestedFields->map(function (Field $field) {
                [$parentType, $parentName] = match ($field->fieldable_type) {
                    RequestDTO::class => ['dto', $field->fieldable?->endpoint?->name ?: $field->fieldable?->endpoint?->path ?? 'Unknown endpoint'],
                    Endpoint::class => ['endpoint', $field->fieldable instanceof Endpoint ? ($field->fieldable->name ?: $field->fieldable->path) : 'Unknown endpoint'],
                    default => ['resource', $field->fieldable?->name ?? 'Unknown resource'],
                };

                return [
                    'field_name' => $field->name,
                    'parent_type' => $parentType,
                    'parent_id' => $field->fieldable_id,
                    'parent_name' => $parentName,
                ];
            })->values()->all(),
        ];
    }

    public function delete(Resource $resource, User $user): void
    {
        $this->projectMemberService->assertCanEdit($resource->project, $user);

        if ($resource->children()->where(Resource::visibleTo($user))->exists()) {
            throw ValidationException::withMessages([
                'resource' => ['This resource cannot be deleted because other resources extend it.'],
            ]);
        }

        if ($resource->endpoints()->where(Endpoint::visibleTo($user))->exists()) {
            throw ValidationException::withMessages([
                'resource' => ['This resource cannot be deleted because it is referenced by one or more endpoints.'],
            ]);
        }

        // Usages the user can't see belong to a teammate's private local work (ADR 037 §3).
        if ($resource->children()->exists() || $resource->endpoints()->exists()) {
            throw ValidationException::withMessages([
                'resource' => ['This resource cannot be deleted because a teammate\'s private endpoint or Resource uses it.'],
            ]);
        }

        if (Field::where('resource_id', $resource->id)->exists()) {
            throw ValidationException::withMessages([
                'resource' => ['This resource cannot be deleted because it is nested inside a field of another resource or an endpoint.'],
            ]);
        }

        $resource->delete();
    }

    /** Import path (ADR 028 §1): the project's imported Resources, keyed by `source_key`.
     *  @return Collection<string, \App\Models\Resource> */
    public function listSourcedForImport(Project $project): Collection
    {
        /** @var Collection<string, \App\Models\Resource> */
        return $this->getQuery()
            ->where('project_id', $project->id)
            ->whereNotNull('source_key')
            ->get()
            ->keyBy('source_key');
    }

    /** Import path: a new imported Resource, named `$fallbackName` when another Resource in the
     *  project already has `$name` (ADR 028 §4). A same-named hand-made Resource is not adopted.
     *  A personal push creates it local-only to its member (ADR 037 §3). */
    public function createForImport(Project $project, string $sourceKey, string $name, string $fallbackName, ?User $localOwner = null): Resource
    {
        // Only shared names count: a teammate's private local Resource never renames a shared one.
        $taken = $this->getQuery()->where('project_id', $project->id)->whereNull('local_owner_id')->where('name', $name)->exists();
        $dto = ResourceDTO::fromArray(['name' => $taken ? $fallbackName : $name]);

        /** @var \App\Models\Resource */
        return $this->getQuery()->create([
            ...$dto->toArray(),
            'project_id' => $project->id,
            'source_key' => $sourceKey,
            'local_owner_id' => $localOwner?->id,
        ]);
    }

    /** Import path: a shared contract now has this local-only Resource, so everyone sees it (ADR 037 §3). */
    public function promoteForImport(Project $project, Resource $resource): void
    {
        if ($resource->project_id !== $project->id) {
            throw new ModelNotFoundException;
        }
        $resource->update(['local_owner_id' => null]);
    }

    /** Import path, override (ADR 033): puts an imported Resource's name back the way
     *  `createForImport` would name it, and drops a parent or description people gave it. */
    public function resetForImport(Project $project, Resource $resource, string $name, string $fallbackName): void
    {
        if ($resource->project_id !== $project->id) {
            throw new ModelNotFoundException;
        }
        $taken = $this->getQuery()->where('project_id', $project->id)->whereNull('local_owner_id')->where('name', $name)->whereKeyNot($resource->id)->exists();
        $resource->update(['name' => $taken ? $fallbackName : $name, 'description' => null, 'parent_id' => null]);
    }

    protected function validateBeforeCreate(Project $project, ResourceDTO $dto): void
    {
        Validator::validate($dto->toArray(), [
            'parent_id' => ['nullable', Rule::exists('resources', 'id')->where('project_id', $project->id)],
        ]);

        $parent = $dto->parentId ? $this->getQuery()->find($dto->parentId) : null;

        if ($parent && $parent->parent_id !== null) {
            throw ValidationException::withMessages([
                'parent_id' => ['The parent resource already extends another resource. Inheritance depth is limited to one level.'],
            ]);
        }
    }

    protected function validateBeforeUpdate(Resource $resource, ResourceDTO $dto): void
    {
        $data = $dto->toArray();

        if (! array_key_exists('parent_id', $data) || $dto->parentId === null) {
            return;
        }

        if ($dto->parentId === $resource->id) {
            throw ValidationException::withMessages([
                'parent_id' => ['A resource cannot extend itself.'],
            ]);
        }

        if ($resource->children()->exists()) {
            throw ValidationException::withMessages([
                'parent_id' => ['This resource has children that extend it and cannot itself be made a child.'],
            ]);
        }

        Validator::validate($dto->toArray(), [
            'parent_id' => ['nullable', Rule::exists('resources', 'id')->where('project_id', $resource->project_id)],
        ]);

        $parent = $this->getQuery()->find($dto->parentId);

        if ($parent && $parent->parent_id !== null) {
            throw ValidationException::withMessages([
                'parent_id' => ['The parent resource already extends another resource. Inheritance depth is limited to one level.'],
            ]);
        }
    }
}
