<?php

namespace App\Http\Controllers;

use App\DataTransferObjects\ConcurrencyFixtureDTO;
use App\Http\Requests\StoreConcurrencyFixtureRequest;
use App\Http\Resources\ConcurrencyFixtureResource;
use App\Services\ConcurrencyFixtureService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ConcurrencyFixtureController extends BaseController
{
    public function __construct(private readonly ConcurrencyFixtureService $concurrencyFixtureService) {}

    public function store(StoreConcurrencyFixtureRequest $request): JsonResponse
    {
        $fixture = $this->concurrencyFixtureService->create(
            $request->user(),
            ConcurrencyFixtureDTO::fromArray($request->validated())
        );
        $resource = new ConcurrencyFixtureResource($fixture);

        return $resource->response()->setStatusCode(201);
    }

    public function show(Request $request, string $concurrencyFixture): ConcurrencyFixtureResource
    {
        return new ConcurrencyFixtureResource(
            $this->concurrencyFixtureService->findForUser($request->user(), $concurrencyFixture)
        );
    }

    public function claim(Request $request, string $concurrencyFixture): JsonResponse
    {
        $fixture = $this->concurrencyFixtureService->findForUser($request->user(), $concurrencyFixture);
        $claimed = $this->concurrencyFixtureService->claim($fixture);
        $resource = new ConcurrencyFixtureResource($fixture->refresh());

        return $resource->response()->setStatusCode($claimed ? 201 : 409);
    }
}
