<?php

namespace App\Services;

use App\DataTransferObjects\EndpointSchemaDTO;
use App\Enums\ProjectRole;
use App\Models\Endpoint;
use App\Models\Project;
use App\Models\RequestDTO;
use App\Models\User;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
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
            ->whereHas('endpoint', fn ($q) => $q->where('project_id', $project->id))
            ->with([
                'endpoint:id,name,method,path',
                'referencingEndpoints:id,name,method,path,request_schema_id',
            ])
            ->get();
    }

    public function findForEndpoint(User $user, string $endpointId): ?RequestDTO
    {
        $endpoint = $this->endpointService->findForUser($user, $endpointId);
        $dto = $endpoint->requestSchema ?? $endpoint->requestDTO;

        return $dto?->loadMissing([
            'endpoint:id,name,method,path',
            'referencingEndpoints:id,name,method,path,request_schema_id',
        ]);
    }

    public function create(User $user, string $endpointId, EndpointSchemaDTO $dto): RequestDTO
    {
        $endpoint = $this->endpointService->findForUser($user, $endpointId);
        $this->projectMemberService->assertRole($endpoint->project, $user, [ProjectRole::Owner, ProjectRole::Backend]);
        $this->validateBeforeCreate($endpoint);

        return $endpoint->requestDTO()->create($dto->toArray());
    }

    public function findForUser(User $user, string $dtoId): RequestDTO
    {
        /** @var RequestDTO */
        return $this->getQuery()
            ->whereHas('endpoint.project', fn ($q) => $q->whereHas('members', fn ($q2) => $q2->where('user_id', $user->id)))
            ->findOrFail($dtoId);
    }

    public function update(RequestDTO $requestDTO, User $user, EndpointSchemaDTO $dto): RequestDTO
    {
        $this->projectMemberService->assertRole($requestDTO->endpoint->project, $user, [ProjectRole::Owner, ProjectRole::Backend]);
        $requestDTO->update($dto->toArray());

        return $requestDTO;
    }

    public function delete(RequestDTO $requestDTO, User $user): void
    {
        $this->projectMemberService->assertRole($requestDTO->endpoint->project, $user, [ProjectRole::Owner, ProjectRole::Backend]);
        $requestDTO->delete();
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
