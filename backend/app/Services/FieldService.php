<?php

namespace App\Services;

use App\DataTransferObjects\FieldDTO;
use App\Models\Endpoint;
use App\Models\Field;
use App\Models\Project;
use App\Models\RequestDTO;
use App\Models\Resource;
use App\Models\User;
use App\Services\SourceSync\PlannedField;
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
        private readonly EndpointService $endpointService,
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

    public function listForEndpoint(User $user, string $endpointId): Collection
    {
        $endpoint = $this->endpointService->findForUser($user, $endpointId);

        return $endpoint->responseFields()->orderBy('created_at')->get();
    }

    public function createForDTO(User $user, string $dtoId, FieldDTO $fieldDTO): Field
    {
        $dto = $this->requestDTOService->findForUser($user, $dtoId);
        $this->projectMemberService->assertCanEdit($dto->endpoint->project, $user);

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
        $this->projectMemberService->assertCanEdit($dto->endpoint->project, $user);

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
        $this->projectMemberService->assertCanEdit($resource->project, $user);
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
        $this->projectMemberService->assertCanEdit($resource->project, $user);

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

    /** The keys an endpoint adds to its Resource (ADR 030 §2). */
    public function createForEndpoint(User $user, string $endpointId, FieldDTO $fieldDTO): Field
    {
        $endpoint = $this->endpointService->findForUser($user, $endpointId);
        $this->projectMemberService->assertCanEdit($endpoint->project, $user);
        $this->assertResourceInProject($endpoint->project_id, $fieldDTO->resourceId);

        return $endpoint->responseFields()->create($fieldDTO->toArray());
    }

    /**
     * @param  array<FieldDTO>  $dtos
     *
     * @throws \Throwable
     */
    public function createBatchForEndpoint(User $user, string $endpointId, array $dtos): SupportCollection
    {
        $endpoint = $this->endpointService->findForUser($user, $endpointId);
        $this->projectMemberService->assertCanEdit($endpoint->project, $user);

        foreach ($dtos as $dto) {
            $this->assertResourceInProject($endpoint->project_id, $dto->resourceId);
        }

        return DB::transaction(function () use ($endpoint, $dtos): SupportCollection {
            $fields = collect();
            foreach ($dtos as $dto) {
                $fields->push($endpoint->responseFields()->create($dto->toArray()));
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
                ->whereHas('endpoint', Endpoint::visibleTo($user))
                ->where('id', $field->fieldable_id)
                ->exists(),

            Resource::class => $this->resourceService->getQuery()
                ->whereHas('project', fn ($q) => $q->whereHas('members', fn ($q2) => $q2->where('user_id', $user->id)))
                ->where(Resource::visibleTo($user))
                ->where('id', $field->fieldable_id)
                ->exists(),

            Endpoint::class => $this->endpointService->getQuery()
                ->whereHas('project', fn ($q) => $q->whereHas('members', fn ($q2) => $q2->where('user_id', $user->id)))
                ->where(Endpoint::visibleTo($user))
                ->where('id', $field->getAttribute('fieldable_id'))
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
        $this->projectMemberService->assertCanEdit($this->resolveProject($field), $user);

        if ($field->fieldable_type === Resource::class) {
            $this->assertValidResourceReference($field->fieldable, $dto->resourceId);
        } elseif ($field->fieldable_type === Endpoint::class) {
            $this->assertResourceInProject($field->fieldable->project_id, $dto->resourceId);
        }

        $attributes = $dto->toArray();
        /** @var list<string|null>|null $labels the `array` cast (Larastan types the json column as a string) */
        $labels = $field->enum_labels;
        if (array_key_exists('enum_values', $attributes) && $labels !== null) {
            $attributes['enum_labels'] = self::relabel($field->enum_values ?? [], $labels, $attributes['enum_values'] ?? []);
        }
        // An import's other shapes belong to the type and link they came with, and nothing in the UI edits
        // them, so a value someone retypes or relinks by hand is checked against their edit alone.
        if ((array_key_exists('type', $attributes) && $attributes['type'] !== $field->getRawOriginal('type'))
            || (array_key_exists('resource_id', $attributes) && $attributes['resource_id'] !== $field->resource_id)) {
            $attributes['alternatives'] = null;
        }
        $field->update($attributes);

        return $field;
    }

    /**
     * An import's value labels follow their values through a hand edit of `enum_values`: a kept
     * value keeps its label wherever it moves, a new value has none, and no label is left once
     * none of the labelled values remains.
     *
     * @param  list<string>  $values
     * @param  list<string|null>  $labels
     * @param  list<string>  $newValues
     * @return list<string|null>|null
     */
    private static function relabel(array $values, array $labels, array $newValues): ?array
    {
        $byValue = [];
        foreach ($values as $index => $value) {
            $byValue[$value] ??= $labels[$index] ?? null;
        }
        $relabelled = array_map(fn (string $value) => $byValue[$value] ?? null, $newValues);

        return array_filter($relabelled, fn (?string $label) => $label !== null) === [] ? null : $relabelled;
    }

    public function delete(Field $field, User $user): void
    {
        $this->projectMemberService->assertCanEdit($this->resolveProject($field), $user);
        $field->delete();
    }

    /**
     * Import path (ADR 028 §1): makes `$fieldable`'s fields match `$dtos`, matched by name —
     * a matched field is updated in place (its id survives), a new name is created and a field the
     * document no longer has is deleted (ADR 028 §3: the fields are contract).
     *
     * @param  list<FieldDTO>  $dtos
     */
    public function syncForImport(Project $project, Endpoint|RequestDTO|Resource $fieldable, array $dtos): void
    {
        $projectId = match (true) {
            $fieldable instanceof Resource, $fieldable instanceof Endpoint => $fieldable->project_id,
            default => $fieldable->endpoint->project_id,
        };
        if ($projectId !== $project->id) {
            throw new ModelNotFoundException;
        }

        $incoming = [];
        foreach ($dtos as $dto) {
            if ($fieldable instanceof Resource) {
                $this->assertValidResourceReference($fieldable, $dto->resourceId);
            } elseif ($fieldable instanceof Endpoint) {
                $this->assertResourceInProject($fieldable->project_id, $dto->resourceId);
            }
            $incoming[(string) $dto->name] ??= $dto;
        }

        $matched = [];
        $relation = $fieldable instanceof Endpoint ? $fieldable->responseFields() : $fieldable->fields();
        foreach ((clone $relation)->orderBy('created_at')->get() as $field) {
            $dto = $incoming[$field->name] ?? null;
            if ($dto === null || isset($matched[$field->name])) {
                $field->delete();

                continue;
            }
            $matched[$field->name] = true;
            $field->update($dto->toArray());
        }

        foreach ($incoming as $name => $dto) {
            if (! isset($matched[$name])) {
                $relation->create($dto->toArray());
            }
        }
    }

    /**
     * Import path, for an endpoint whose contract did not change: fills in the generated sample of
     * the request fields a row written before samples existed lacks (UX-sync-sample-values). It
     * touches only the `sample_value` column of fields matched by name, so no field is added,
     * removed or reset, and a hand edit survives an import that keeps edits.
     *
     * @param  list<PlannedField>  $planned
     */
    public function refreshSamplesForImport(Project $project, RequestDTO $requestDTO, array $planned): void
    {
        if ($requestDTO->endpoint->project_id !== $project->id) {
            throw new ModelNotFoundException;
        }

        $samples = [];
        foreach ($planned as $field) {
            $samples[$field->name] ??= $field->sampleValue;
        }
        foreach ($requestDTO->fields as $field) {
            if (array_key_exists($field->name, $samples) && $field->sample_value !== $samples[$field->name]) {
                $field->update(['sample_value' => $samples[$field->name]]);
            }
        }
    }

    /**
     * Import path, for a row whose contract did not change: fills in the other shapes a field written
     * before they were stored lacks (CONTRACT-EITHER-SHAPE). It touches only the `alternatives`
     * column, and only of a field that still has the document's type and link, so a hand edit
     * survives an import that keeps edits.
     *
     * @param  list<FieldDTO>  $dtos
     */
    public function fillAlternativesForImport(Project $project, Endpoint|Resource $fieldable, array $dtos): void
    {
        if ($fieldable->project_id !== $project->id) {
            throw new ModelNotFoundException;
        }

        $planned = [];
        foreach ($dtos as $dto) {
            if ($dto->alternatives !== null) {
                $planned[(string) $dto->name] ??= $dto;
            }
        }
        if ($planned === []) {
            return;
        }

        $relation = $fieldable instanceof Endpoint ? $fieldable->responseFields() : $fieldable->fields();
        foreach ($relation->whereNull('alternatives')->get() as $field) {
            $dto = $planned[$field->name] ?? null;
            if ($dto !== null && $field->getRawOriginal('type') === $dto->type && $field->resource_id === $dto->resourceId) {
                $field->update(['alternatives' => $dto->alternatives]);
            }
        }
    }

    private function assertValidResourceReference(Resource $containerResource, ?string $targetResourceId): void
    {
        if ($targetResourceId === $containerResource->id) {
            throw ValidationException::withMessages([
                'resource_id' => ['A field cannot reference the resource that directly contains it.'],
            ]);
        }

        $this->assertResourceInProject($containerResource->project_id, $targetResourceId);
    }

    private function assertResourceInProject(string $projectId, ?string $resourceId): void
    {
        if ($resourceId === null) {
            return;
        }

        $existsInProject = $this->resourceService->getQuery()
            ->where('id', $resourceId)
            ->where('project_id', $projectId)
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
            Resource::class, Endpoint::class => $field->fieldable->project,
            default => throw new ModelNotFoundException,
        };
    }
}
