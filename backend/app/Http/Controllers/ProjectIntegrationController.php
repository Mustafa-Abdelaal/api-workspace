<?php

namespace App\Http\Controllers;

use App\DataTransferObjects\ProjectIntegrationDTO;
use App\Http\Requests\StoreProjectIntegrationRequest;
use App\Http\Resources\ProjectIntegrationResource;
use App\Services\ProjectIntegrationService;
use App\Services\ProjectService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;

class ProjectIntegrationController extends BaseController
{
    public function __construct(
        private readonly ProjectIntegrationService $projectIntegrationService,
        private readonly ProjectService $projectService,
    ) {}

    /**
     * List a project's integrations.
     *
     * Returns the project's source-sync integration (a project has at most one) with its key, last
     * push and masked project code. Any member of the project can read it; a project you are not a
     * member of answers 404.
     */
    public function index(Request $request, string $project): AnonymousResourceCollection
    {
        $project = $this->projectService->findForUser($request->user(), $project);

        return ProjectIntegrationResource::collection(
            $this->projectIntegrationService->list($project)
        );
    }

    /**
     * Create an integration.
     *
     * Creates the project's integration under a key and returns its project code (pbi_...) once;
     * keep it, it is not shown again. Only the project owner may do it; a second integration or a
     * taken key answers 422.
     */
    public function store(StoreProjectIntegrationRequest $request, string $project): JsonResponse
    {
        $project = $this->projectService->findForUser($request->user(), $project);
        $integration = $this->projectIntegrationService->create(
            $project,
            $request->user(),
            ProjectIntegrationDTO::fromArray($request->validated())
        );
        $resource = new ProjectIntegrationResource($integration);

        return $resource->response()->setStatusCode(201);
    }

    /**
     * Rotate the project code.
     *
     * Replaces the integration's project code with a new one, returned once; the old code stops
     * working at once. Only the project owner may do it.
     */
    public function rotateToken(Request $request, string $integration): ProjectIntegrationResource
    {
        $integration = $this->projectIntegrationService->findWithOwnerCheck($request->user(), $integration);

        return new ProjectIntegrationResource(
            $this->projectIntegrationService->rotateToken($integration, $request->user())
        );
    }

    /**
     * Delete an integration.
     *
     * Removes the integration and its stored contracts; the endpoints already synced stay. Only
     * the project owner may do it.
     */
    public function destroy(Request $request, string $integration): Response
    {
        $integration = $this->projectIntegrationService->findWithOwnerCheck($request->user(), $integration);
        $this->projectIntegrationService->delete($integration, $request->user());

        return response()->noContent();
    }
}
