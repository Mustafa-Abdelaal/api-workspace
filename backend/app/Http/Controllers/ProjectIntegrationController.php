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

    public function index(Request $request, string $project): AnonymousResourceCollection
    {
        $project = $this->projectService->findForUser($request->user(), $project);

        return ProjectIntegrationResource::collection(
            $this->projectIntegrationService->list($project)
        );
    }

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

    public function rotateToken(Request $request, string $integration): ProjectIntegrationResource
    {
        $integration = $this->projectIntegrationService->findWithOwnerCheck($request->user(), $integration);

        return new ProjectIntegrationResource(
            $this->projectIntegrationService->rotateToken($integration, $request->user())
        );
    }

    public function destroy(Request $request, string $integration): Response
    {
        $integration = $this->projectIntegrationService->findWithOwnerCheck($request->user(), $integration);
        $this->projectIntegrationService->delete($integration, $request->user());

        return response()->noContent();
    }
}
