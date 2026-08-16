<?php

namespace App\Services;

use App\DataTransferObjects\ResourceDTO;
use App\Enums\ProjectRole;
use App\Models\Field;
use App\Models\Project;
use App\Models\Resource;
use App\Models\User;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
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

    public function list(Project $project): Collection
    {
        return $project->resources()->latest()->get();
    }

    public function create(Project $project, User $user, ResourceDTO $dto): Resource
    {
        $this->projectMemberService->assertRole($project, $user, [ProjectRole::Owner, ProjectRole::Backend]);
        $this->validateBeforeCreate($project, $dto);

        return $project->resources()->create($dto->toArray());
    }

    public function findForUser(User $user, string $id): Resource
    {
        /** @var resource */
        return $this->getQuery()
            ->whereHas('project', fn ($q) => $q->whereHas('members', fn ($q2) => $q2->where('user_id', $user->id)))
            ->findOrFail($id);
    }

    public function update(Resource $resource, User $user, ResourceDTO $dto): Resource
    {
        $this->projectMemberService->assertRole($resource->project, $user, [ProjectRole::Owner, ProjectRole::Backend]);
        $this->validateBeforeUpdate($resource, $dto);
        $resource->update($dto->toArray());

        return $resource;
    }

    public function delete(Resource $resource, User $user): void
    {
        $this->projectMemberService->assertRole($resource->project, $user, [ProjectRole::Owner, ProjectRole::Backend]);

        if ($resource->children()->exists()) {
            throw ValidationException::withMessages([
                'resource' => ['This resource cannot be deleted because other resources extend it.'],
            ]);
        }

        if ($resource->endpoints()->exists()) {
            throw ValidationException::withMessages([
                'resource' => ['This resource cannot be deleted because it is referenced by one or more endpoints.'],
            ]);
        }

        if (Field::where('resource_id', $resource->id)->exists()) {
            throw ValidationException::withMessages([
                'resource' => ["This resource cannot be deleted because it is nested inside another resource's field."],
            ]);
        }

        $resource->delete();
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
