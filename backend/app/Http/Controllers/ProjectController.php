<?php

namespace App\Http\Controllers;

use App\DataTransferObjects\ProjectDTO;
use App\Http\Requests\StoreProjectRequest;
use App\Http\Requests\UpdateProjectRequest;
use App\Http\Resources\ProjectResource;
use App\Services\ProjectService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;

class ProjectController extends BaseController
{
    public function __construct(private readonly ProjectService $projectService) {}

    public function index(Request $request): AnonymousResourceCollection
    {
        return ProjectResource::collection(
            $this->projectService->list($request->user())
        );
    }

    public function store(StoreProjectRequest $request): JsonResponse
    {
        $project = $this->projectService->create(
            $request->user(),
            ProjectDTO::fromArray($request->validated())
        );
        $resource = new ProjectResource($project);

        return $resource->response()->setStatusCode(201);
    }

    public function show(Request $request, string $project): ProjectResource
    {
        return new ProjectResource(
            $this->projectService->findForUser($request->user(), $project)
        );
    }

    public function update(UpdateProjectRequest $request, string $project): ProjectResource
    {
        $model = $this->projectService->update(
            $this->projectService->findForUser($request->user(), $project),
            $request->user(),
            ProjectDTO::fromArray($request->validated())
        );

        return new ProjectResource($model);
    }

    public function destroy(Request $request, string $project): Response
    {
        $this->projectService->delete(
            $request->user(),
            $this->projectService->findForUser($request->user(), $project)
        );

        return response()->noContent();
    }
}
