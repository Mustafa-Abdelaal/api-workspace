<?php

namespace App\Http\Controllers;

use App\DataTransferObjects\EndpointDTO;
use App\Http\Requests\BulkUpdateEndpointAuthRequest;
use App\Http\Requests\StoreEndpointRequest;
use App\Http\Requests\UpdateEndpointRequest;
use App\Http\Resources\EndpointResource;
use App\Services\EndpointService;
use App\Services\ProjectService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;

class EndpointController extends BaseController
{
    public function __construct(
        private readonly EndpointService $endpointService,
        private readonly ProjectService $projectService,
    ) {}

    public function index(Request $request, string $project): AnonymousResourceCollection
    {
        $project = $this->projectService->findForUser($request->user(), $project);

        return EndpointResource::collection(
            $this->endpointService->list($project, $request->user())
        );
    }

    public function store(StoreEndpointRequest $request, string $project): JsonResponse
    {
        $project = $this->projectService->findForUser($request->user(), $project);
        $endpoint = $this->endpointService->create(
            $project,
            $request->user(),
            EndpointDTO::fromArray($request->validated())
        );
        $resource = new EndpointResource($endpoint);

        return $resource->response()->setStatusCode(201);
    }

    public function show(Request $request, string $endpoint): EndpointResource
    {
        return new EndpointResource(
            $this->endpointService->findForUser($request->user(), $endpoint)
        );
    }

    public function update(UpdateEndpointRequest $request, string $endpoint): EndpointResource
    {
        $model = $this->endpointService->update(
            $this->endpointService->findForUser($request->user(), $endpoint),
            $request->user(),
            EndpointDTO::fromArray($request->validated())
        );

        return new EndpointResource($model);
    }

    public function destroy(Request $request, string $endpoint): Response
    {
        $this->endpointService->delete(
            $this->endpointService->findForUser($request->user(), $endpoint),
            $request->user()
        );

        return response()->noContent();
    }

    public function duplicate(Request $request, string $endpoint): JsonResponse
    {
        $source = $this->endpointService->findForUser($request->user(), $endpoint);
        $copy = $this->endpointService->duplicate($source, $request->user());
        $resource = new EndpointResource($copy);

        return $resource->response()->setStatusCode(201);
    }

    public function bulkUpdateAuth(BulkUpdateEndpointAuthRequest $request, string $project): AnonymousResourceCollection
    {
        $project = $this->projectService->findForUser($request->user(), $project);
        $updated = $this->endpointService->bulkUpdateAuth(
            $project,
            $request->user(),
            $request->validated('endpoint_ids'),
            $request->validated('auth_type'),
            $request->validated('auth_config') ?? null,
        );

        return EndpointResource::collection($updated);
    }
}
