<?php

namespace App\Http\Controllers;

use App\DataTransferObjects\EndpointExampleDTO;
use App\Http\Requests\StoreEndpointExampleRequest;
use App\Http\Requests\UpdateEndpointExampleRequest;
use App\Http\Resources\EndpointExampleResource;
use App\Services\EndpointExampleService;
use App\Services\EndpointService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;

class EndpointExampleController extends BaseController
{
    public function __construct(
        private readonly EndpointExampleService $endpointExampleService,
        private readonly EndpointService $endpointService,
    ) {}

    public function index(Request $request, string $endpoint): AnonymousResourceCollection
    {
        $endpoint = $this->endpointService->findForUser($request->user(), $endpoint);

        return EndpointExampleResource::collection(
            $this->endpointExampleService->list($endpoint)
        );
    }

    public function store(StoreEndpointExampleRequest $request, string $endpoint): JsonResponse
    {
        $endpoint = $this->endpointService->findForUser($request->user(), $endpoint);
        $example = $this->endpointExampleService->create(
            $endpoint,
            EndpointExampleDTO::fromArray($request->validated())
        );
        $resource = new EndpointExampleResource($example);

        return $resource->response()->setStatusCode(201);
    }

    public function show(Request $request, string $example): EndpointExampleResource
    {
        return new EndpointExampleResource(
            $this->endpointExampleService->findForUser($request->user(), $example)
        );
    }

    public function update(UpdateEndpointExampleRequest $request, string $example): EndpointExampleResource
    {
        $model = $this->endpointExampleService->update(
            $this->endpointExampleService->findForUser($request->user(), $example),
            EndpointExampleDTO::fromArray($request->validated())
        );

        return new EndpointExampleResource($model);
    }

    public function destroy(Request $request, string $example): Response
    {
        $this->endpointExampleService->delete(
            $this->endpointExampleService->findForUser($request->user(), $example)
        );

        return response()->noContent();
    }
}
