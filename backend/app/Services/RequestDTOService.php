<?php

namespace App\Services;

use App\DataTransferObjects\EndpointSchemaDTO;
use App\Models\Endpoint;
use App\Models\Project;
use App\Models\RequestDTO;
use App\Models\User;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Validation\ValidationException;

class RequestDTOService extends BaseService
{
    public function __construct(
        private readonly RequestDTO $requestDTO,
        private readonly EndpointService $endpointService,
        private readonly ProjectMemberService $projectMemberService,
    ) {}

    public function getModel(): Model
    {
        return $this->requestDTO;
    }

    public function listForProject(User $user, Project $project): Collection
    {
        abort_unless(
            $project->members()->where('user_id', $user->id)->exists(),
            404,
        );

        return $this->getQuery()
            ->whereHas('endpoint', fn ($q) => $q->where('project_id', $project->id)->where(Endpoint::visibleTo($user)))
            ->with([
                'endpoint:id,name,method,path',
                'referencingEndpoints' => fn ($q) => $q->where(Endpoint::visibleTo($user))->select(['id', 'name', 'method', 'path', 'request_schema_id']),
            ])
            ->get();
    }

    public function findForEndpoint(User $user, string $endpointId): ?RequestDTO
    {
        $endpoint = $this->endpointService->findForUser($user, $endpointId);
        $dto = $endpoint->requestSchema ?? $endpoint->requestDTO;

        return $dto?->loadMissing([
            'endpoint:id,name,method,path',
            'referencingEndpoints' => fn ($q) => $q->where(Endpoint::visibleTo($user))->select(['id', 'name', 'method', 'path', 'request_schema_id']),
        ]);
    }

    public function create(User $user, string $endpointId, EndpointSchemaDTO $dto): RequestDTO
    {
        $endpoint = $this->endpointService->findForUser($user, $endpointId);
        $this->projectMemberService->assertCanEdit($endpoint->project, $user);
        $this->validateBeforeCreate($endpoint);

        return $endpoint->requestDTO()->create($dto->toArray());
    }

    public function findForUser(User $user, string $dtoId): RequestDTO
    {
        /** @var RequestDTO */
        return $this->getQuery()
            ->whereHas('endpoint.project', fn ($q) => $q->whereHas('members', fn ($q2) => $q2->where('user_id', $user->id)))
            ->whereHas('endpoint', Endpoint::visibleTo($user))
            ->findOrFail($dtoId);
    }

    public function update(RequestDTO $requestDTO, User $user, EndpointSchemaDTO $dto): RequestDTO
    {
        $this->projectMemberService->assertCanEdit($requestDTO->endpoint->project, $user);
        $requestDTO->update($dto->toArray());

        return $requestDTO;
    }

    public function delete(RequestDTO $requestDTO, User $user): void
    {
        $this->projectMemberService->assertCanEdit($requestDTO->endpoint->project, $user);
        $requestDTO->delete();
    }

    /** Import path (ADR 028 §1): the endpoint's owned request DTO, if it has one. */
    public function findOwnedForImport(Project $project, Endpoint $endpoint): ?RequestDTO
    {
        if ($endpoint->project_id !== $project->id) {
            throw new ModelNotFoundException;
        }

        /** @var RequestDTO|null */
        return $this->getQuery()->where('endpoint_id', $endpoint->id)->first();
    }

    /** Import path: the endpoint's owned request DTO, created when it has none. */
    public function findOrCreateOwnedForImport(Project $project, Endpoint $endpoint): RequestDTO
    {
        /** @var RequestDTO */
        return $this->findOwnedForImport($project, $endpoint)
            ?? $this->getQuery()->create(['endpoint_id' => $endpoint->id]);
    }

    /** Import path, override (ADR 033): drops the description people gave an imported request DTO. */
    public function resetForImport(Project $project, RequestDTO $requestDTO): void
    {
        if ($requestDTO->endpoint->project_id !== $project->id) {
            throw new ModelNotFoundException;
        }
        $requestDTO->update(['description' => null]);
    }

    protected function validateBeforeCreate(Endpoint $endpoint): void
    {
        if ($endpoint->requestDTO()->exists()) {
            throw ValidationException::withMessages([
                'endpoint_id' => ['A request DTO already exists for this endpoint.'],
            ]);
        }
    }
}
