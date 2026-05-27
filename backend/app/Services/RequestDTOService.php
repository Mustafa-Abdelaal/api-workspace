<?php

namespace App\Services;

use App\DataTransferObjects\EndpointSchemaDTO;
use App\Models\Endpoint;
use App\Models\RequestDTO;
use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Validation\ValidationException;

class RequestDTOService extends BaseService
{
    public function __construct(
        private readonly RequestDTO $requestDTO,
        private readonly EndpointService $endpointService,
    ) {}

    public function getModel(): Model
    {
        return $this->requestDTO;
    }

    public function findForEndpoint(User $user, string $endpointId): RequestDTO
    {
        $endpoint = $this->endpointService->findForUser($user, $endpointId);

        return $endpoint->requestDTO ?? throw new ModelNotFoundException;
    }

    public function create(User $user, string $endpointId, EndpointSchemaDTO $dto): RequestDTO
    {
        $endpoint = $this->endpointService->findForUser($user, $endpointId);
        $this->validateBeforeCreate($endpoint);

        return $endpoint->requestDTO()->create($dto->toArray());
    }

    public function findForUser(User $user, string $dtoId): RequestDTO
    {
        /** @var RequestDTO */
        return $this->getQuery()
            ->whereHas('endpoint.project', fn ($q) => $q->where('created_by', $user->id))
            ->findOrFail($dtoId);
    }

    public function update(RequestDTO $requestDTO, EndpointSchemaDTO $dto): RequestDTO
    {
        $requestDTO->update($dto->toArray());

        return $requestDTO;
    }

    public function delete(RequestDTO $requestDTO): void
    {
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
