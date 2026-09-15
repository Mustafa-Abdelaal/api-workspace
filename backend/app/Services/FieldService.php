<?php

namespace App\Services;

use App\DataTransferObjects\FieldDTO;
use App\Enums\ProjectRole;
use App\Models\Field;
use App\Models\Project;
use App\Models\RequestDTO;
use App\Models\Resource;
use App\Models\User;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Support\Collection as SupportCollection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class FieldService extends BaseService
{
    public function __construct(
        private readonly Field $field,
        private readonly RequestDTOService $requestDTOService,
        private readonly ResourceService $resourceService,
        private readonly ProjectMemberService $projectMemberService,
    ) {}

    public function getModel(): Model
    {
        return $this->field;
    }

    public function listForDTO(User $user, string $dtoId): Collection
    {
        $dto = $this->requestDTOService->findForUser($user, $dtoId);

        return $dto->fields()->orderBy('created_at')->get();
    }

    public function listForResource(User $user, string $resourceId): Collection
    {
        $resource = $this->resourceService->findForUser($user, $resourceId);

        return $resource->fields()->orderBy('created_at')->get();
    }

    public function createForDTO(User $user, string $dtoId, FieldDTO $fieldDTO): Field
    {
        $dto = $this->requestDTOService->findForUser($user, $dtoId);
        $this->projectMemberService->assertRole($dto->endpoint->project, $user, [ProjectRole::Owner, ProjectRole::Backend]);

        return $dto->fields()->create($fieldDTO->toArray());
    }

    /**
     * @param  array<FieldDTO>  $dtos
     *
     * @throws \Throwable
     */
    public function createBatchForDTO(User $user, string $dtoId, array $dtos): SupportCollection
    {
        $dto = $this->requestDTOService->findForUser($user, $dtoId);
        $this->projectMemberService->assertRole($dto->endpoint->project, $user, [ProjectRole::Owner, ProjectRole::Backend]);

        return DB::transaction(function () use ($dto, $dtos): SupportCollection {
            $fields = collect();
            foreach ($dtos as $fieldDTO) {
                $fields->push($dto->fields()->create($fieldDTO->toArray()));
            }

            return $fields;
        });
    }

    public function createForResource(User $user, string $resourceId, FieldDTO $fieldDTO): Field
    {
        $resource = $this->resourceService->findForUser($user, $resourceId);
        $this->projectMemberService->assertRole($resource->project, $user, [ProjectRole::Owner, ProjectRole::Backend]);
        $this->assertValidResourceReference($resource, $fieldDTO->resourceId);

        return $resource->fields()->create($fieldDTO->toArray());
    }

    /**
     * @param  array<FieldDTO>  $dtos
     *
     * @throws \Throwable
     */
    public function createBatchForResource(User $user, string $resourceId, array $dtos): SupportCollection
    {
        $resource = $this->resourceService->findForUser($user, $resourceId);
        $this->projectMemberService->assertRole($resource->project, $user, [ProjectRole::Owner, ProjectRole::Backend]);

        foreach ($dtos as $dto) {
            $this->assertValidResourceReference($resource, $dto->resourceId);
        }

        return DB::transaction(function () use ($resource, $dtos): SupportCollection {
            $fields = collect();
            foreach ($dtos as $dto) {
                $fields->push($resource->fields()->create($dto->toArray()));
            }

            return $fields;
        });
    }

    public function findForUser(User $user, string $id): Field
    {
        /** @var Field $field */
        $field = $this->getQuery()->findOrFail($id);

        $owned = match ($field->fieldable_type) {
            RequestDTO::class => $this->requestDTOService->getQuery()
                ->whereHas('endpoint.project', fn ($q) => $q->whereHas('members', fn ($q2) => $q2->where('user_id', $user->id)))
                ->where('id', $field->fieldable_id)
                ->exists(),

            Resource::class => $this->resourceService->getQuery()
                ->whereHas('project', fn ($q) => $q->whereHas('members', fn ($q2) => $q2->where('user_id', $user->id)))
                ->where('id', $field->fieldable_id)
                ->exists(),

            default => false,
        };

        if (! $owned) {
            throw new ModelNotFoundException;
        }

        return $field;
    }

    public function update(Field $field, User $user, FieldDTO $dto): Field
    {
        $this->projectMemberService->assertRole($this->resolveProject($field), $user, [ProjectRole::Owner, ProjectRole::Backend]);

        if ($field->fieldable_type === Resource::class) {
            $this->assertValidResourceReference($field->fieldable, $dto->resourceId);
        }

        $field->update($dto->toArray());

        return $field;
    }

    public function delete(Field $field, User $user): void
    {
        $this->projectMemberService->assertRole($this->resolveProject($field), $user, [ProjectRole::Owner, ProjectRole::Backend]);
        $field->delete();
    }

    private function assertValidResourceReference(Resource $containerResource, ?string $targetResourceId): void
    {
        if ($targetResourceId === null) {
            return;
        }

        if ($targetResourceId === $containerResource->id) {
            throw ValidationException::withMessages([
                'resource_id' => ['A field cannot reference the resource that directly contains it.'],
            ]);
        }

        $existsInProject = $this->resourceService->getQuery()
            ->where('id', $targetResourceId)
            ->where('project_id', $containerResource->project_id)
            ->exists();

        if (! $existsInProject) {
            throw ValidationException::withMessages([
                'resource_id' => ['The selected resource does not belong to this project.'],
            ]);
        }
    }

    private function resolveProject(Field $field): Project
    {
        return match ($field->fieldable_type) {
            RequestDTO::class => $field->fieldable->endpoint->project,
            Resource::class => $field->fieldable->project,
            default => throw new ModelNotFoundException,
        };
    }
}
