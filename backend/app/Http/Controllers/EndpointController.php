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

    /**
     * List a project's endpoints.
     *
     * Returns the project's endpoints with their folder, method, path and source (synced or hand-
     * made). Any member of the project can read it; a project you are not a member of answers 404.
     */
    public function index(Request $request, string $project): AnonymousResourceCollection
    {
        $project = $this->projectService->findForUser($request->user(), $project);

        return EndpointResource::collection(
            $this->endpointService->list($project, $request->user())
        );
    }

    /**
     * Create an endpoint.
     *
     * Adds an endpoint in the project and returns it. The body is validated first; a failed check
     * answers 422 with the field errors. Needs the right to edit the project; a project you are
     * not a member of, or may not edit, answers 404.
     */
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

    /**
     * Show an endpoint.
     *
     * Returns one endpoint with its current values. Any member of the project can read it; a
     * project you are not a member of answers 404.
     */
    public function show(Request $request, string $endpoint): EndpointResource
    {
        return new EndpointResource(
            $this->endpointService->findForUser($request->user(), $endpoint)
        );
    }

    /**
     * Update an endpoint.
     *
     * Changes the sent fields of the endpoint and returns it. Fields left out stay as they are; a
     * failed check answers 422. Needs the right to edit the project; a project you are not a
     * member of, or may not edit, answers 404.
     */
    public function update(UpdateEndpointRequest $request, string $endpoint): EndpointResource
    {
        $model = $this->endpointService->update(
            $this->endpointService->findForUser($request->user(), $endpoint),
            $request->user(),
            EndpointDTO::fromArray($request->validated())
        );

        return new EndpointResource($model);
    }

    /**
     * Delete an endpoint.
     *
     * Removes the endpoint for good and answers 204 with no body. Needs the right to edit the
     * project; a project you are not a member of, or may not edit, answers 404.
     */
    public function destroy(Request $request, string $endpoint): Response
    {
        $this->endpointService->delete(
            $this->endpointService->findForUser($request->user(), $endpoint),
            $request->user()
        );

        return response()->noContent();
    }

    /**
     * Duplicate an endpoint.
     *
     * Copies the endpoint, with its body, headers, params and examples, as a new hand-made
     * endpoint next to the original. Needs the right to edit the project; a project you are not a
     * member of, or may not edit, answers 404.
     */
    public function duplicate(Request $request, string $endpoint): JsonResponse
    {
        $source = $this->endpointService->findForUser($request->user(), $endpoint);
        $copy = $this->endpointService->duplicate($source, $request->user());
        $resource = new EndpointResource($copy);

        return $resource->response()->setStatusCode(201);
    }

    /**
     * Set auth on many endpoints.
     *
     * Applies one auth setting to the listed endpoints of the project in one call, so nobody edits
     * them one by one. Needs the right to edit the project; a project you are not a member of, or
     * may not edit, answers 404.
     */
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
