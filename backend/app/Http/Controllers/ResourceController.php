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

    /**
     * List Resources.
     *
     * Returns every Resource of the project, in the order the app shows them. Any member of the
     * project can read it; a project you are not a member of answers 404.
     */
    public function index(Request $request, string $project): AnonymousResourceCollection
    {
        $project = $this->projectService->findForUser($request->user(), $project);

        return ResourceResource::collection(
            $this->resourceService->list($project, $request->user())
        );
    }

    /**
     * Create a Resource.
     *
     * Adds a Resource of the project and returns it. The body is validated first; a failed check
     * answers 422 with the field errors. Needs the right to edit the project; a project you are
     * not a member of, or may not edit, answers 404.
     */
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

    /**
     * Show a Resource.
     *
     * Returns one Resource with its current values. Any member of the project can read it; a
     * project you are not a member of answers 404.
     */
    public function show(Request $request, string $resource): ResourceResource
    {
        return new ResourceResource(
            $this->resourceService->findForUser($request->user(), $resource)
        );
    }

    /**
     * Update a Resource.
     *
     * Changes the sent fields of the Resource and returns it. Fields left out stay as they are; a
     * failed check answers 422. Needs the right to edit the project; a project you are not a
     * member of, or may not edit, answers 404.
     */
    public function update(UpdateResourceRequest $request, string $resource): ResourceResource
    {
        $model = $this->resourceService->update(
            $this->resourceService->findForUser($request->user(), $resource),
            $request->user(),
            ResourceDTO::fromArray($request->validated())
        );

        return new ResourceResource($model);
    }

    /**
     * Delete a Resource.
     *
     * Removes the Resource for good and answers 204 with no body. Needs the right to edit the
     * project; a project you are not a member of, or may not edit, answers 404.
     */
    public function destroy(Request $request, string $resource): Response
    {
        $this->resourceService->delete(
            $this->resourceService->findForUser($request->user(), $resource),
            $request->user()
        );

        return response()->noContent();
    }

    /**
     * List where a Resource is used.
     *
     * Returns the endpoints and other Resources that point at this Resource, so you know what a
     * change touches. Any member of the project can read it; a project you are not a member of
     * answers 404.
     */
    public function usages(Request $request, string $resource): JsonResponse
    {
        $resource = $this->resourceService->findForUser($request->user(), $resource);

        return response()->json(['data' => $this->resourceService->getUsages($resource, $request->user())]);
    }
}
