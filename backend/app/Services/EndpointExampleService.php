<?php

namespace App\Services;

use App\DataTransferObjects\EndpointExampleDTO;
use App\Models\Endpoint;
use App\Models\EndpointExample;
use App\Models\User;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;

class EndpointExampleService extends BaseService
{
    public function __construct(
        private readonly EndpointExample $endpointExample,
    ) {}

    public function getModel(): Model
    {
        return $this->endpointExample;
    }

    public function list(Endpoint $endpoint): Collection
    {
        return $endpoint->examples()->orderBy('order')->get();
    }

    public function create(Endpoint $endpoint, EndpointExampleDTO $dto): EndpointExample
    {
        return $endpoint->examples()->create($dto->toArray());
    }

    public function findForUser(User $user, string $id): EndpointExample
    {
        /** @var EndpointExample */
        return $this->getQuery()
            ->whereHas('endpoint.project', fn ($q) => $q->whereHas('members', fn ($q2) => $q2->where('user_id', $user->id)))
            ->whereHas('endpoint', Endpoint::visibleTo($user))
            ->findOrFail($id);
    }

    public function update(EndpointExample $example, EndpointExampleDTO $dto): EndpointExample
    {
        $example->update($dto->toArray());

        return $example;
    }

    public function delete(EndpointExample $example): void
    {
        $example->delete();
    }
}
