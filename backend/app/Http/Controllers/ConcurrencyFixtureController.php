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

    /**
     * Create a concurrency fixture.
     *
     * Creates a small record the signed-in user can claim from a Workflow with many parallel
     * requests, to check how an API behaves under concurrency.
     */
    public function store(StoreConcurrencyFixtureRequest $request): JsonResponse
    {
        $fixture = $this->concurrencyFixtureService->create(
            $request->user(),
            ConcurrencyFixtureDTO::fromArray($request->validated())
        );
        $resource = new ConcurrencyFixtureResource($fixture);

        return $resource->response()->setStatusCode(201);
    }

    /**
     * Show a concurrency fixture.
     *
     * Returns the fixture's current claim state. Another user's fixture answers 404.
     */
    public function show(Request $request, string $concurrencyFixture): ConcurrencyFixtureResource
    {
        return new ConcurrencyFixtureResource(
            $this->concurrencyFixtureService->findForUser($request->user(), $concurrencyFixture)
        );
    }

    /**
     * Claim a concurrency fixture.
     *
     * Tries to claim the fixture; of many parallel claims exactly one wins and the rest answer
     * 409. Another user's fixture answers 404.
     */
    public function claim(Request $request, string $concurrencyFixture): JsonResponse
    {
        $fixture = $this->concurrencyFixtureService->findForUser($request->user(), $concurrencyFixture);
        $claimed = $this->concurrencyFixtureService->claim($fixture);
        $resource = new ConcurrencyFixtureResource($fixture->refresh());

        return $resource->response()->setStatusCode($claimed ? 201 : 409);
    }
}
