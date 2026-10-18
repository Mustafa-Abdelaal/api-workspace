<?php

namespace App\Http\Controllers;

use App\DataTransferObjects\ResourceDTO;
use App\Http\Requests\StoreResourceRequest;
use App\Http\Requests\UpdateResourceRequest;
use App\Http\Resources\ResourceResource;
use App\Services\ProjectService;
use App\Services\ResourceService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;

class ResourceController extends BaseController
{
    public function __construct(
        private readonly ResourceService $resourceService,
        private readonly ProjectService $projectService,
    ) {}

    public function index(Request $request, string $project): AnonymousResourceCollection
    {
        $project = $this->projectService->findForUser($request->user(), $project);

        return ResourceResource::collection(
            $this->resourceService->list($project, $request->user())
        );
    }

    public function store(StoreResourceRequest $request, string $project): JsonResponse
    {
        $project = $this->projectService->findForUser($request->user(), $project);
        $resource = $this->resourceService->create(
            $project,
            $request->user(),
            ResourceDTO::fromArray($request->validated())
        );
        $apiResource = new ResourceResource($resource);

        return $apiResource->response()->setStatusCode(201);
    }

    public function show(Request $request, string $resource): ResourceResource
    {
        return new ResourceResource(
            $this->resourceService->findForUser($request->user(), $resource)
        );
    }

    public function update(UpdateResourceRequest $request, string $resource): ResourceResource
    {
        $model = $this->resourceService->update(
            $this->resourceService->findForUser($request->user(), $resource),
            $request->user(),
            ResourceDTO::fromArray($request->validated())
        );

        return new ResourceResource($model);
    }

    public function destroy(Request $request, string $resource): Response
    {
        $this->resourceService->delete(
            $this->resourceService->findForUser($request->user(), $resource),
            $request->user()
        );

        return response()->noContent();
    }

    public function usages(Request $request, string $resource): JsonResponse
    {
        $resource = $this->resourceService->findForUser($request->user(), $resource);

        return response()->json(['data' => $this->resourceService->getUsages($resource, $request->user())]);
    }
}
