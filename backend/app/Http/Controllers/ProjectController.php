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

    /**
     * List your projects.
     *
     * Returns the projects the signed-in user is a member of. Projects you are not a member of
     * never appear.
     */
    public function index(Request $request): AnonymousResourceCollection
    {
        return ProjectResource::collection(
            $this->projectService->list($request->user())
        );
    }

    /**
     * Create a project.
     *
     * Creates a project owned by the signed-in user and returns it. A failed check answers 422.
     */
    public function store(StoreProjectRequest $request): JsonResponse
    {
        $project = $this->projectService->create(
            $request->user(),
            ProjectDTO::fromArray($request->validated())
        );
        $resource = new ProjectResource($project);

        return $resource->response()->setStatusCode(201);
    }

    /**
     * Show a project.
     *
     * Returns one project with its settings. A project you are not a member of answers 404.
     */
    public function show(Request $request, string $project): ProjectResource
    {
        return new ProjectResource(
            $this->projectService->findForUser($request->user(), $project)
        );
    }

    /**
     * Update a project.
     *
     * Changes the project's name, description or base URL; fields left out stay. Needs the right
     * to edit the project (404 otherwise).
     */
    public function update(UpdateProjectRequest $request, string $project): ProjectResource
    {
        $model = $this->projectService->update(
            $this->projectService->findForUser($request->user(), $project),
            $request->user(),
            ProjectDTO::fromArray($request->validated())
        );

        return new ProjectResource($model);
    }

    /**
     * Delete a project.
     *
     * Deletes the project and everything in it (endpoints, environments, Workflows) for good and
     * answers 204. Only the project owner may do it (404 otherwise).
     */
    public function destroy(Request $request, string $project): Response
    {
        $this->projectService->delete(
            $request->user(),
            $this->projectService->findForUser($request->user(), $project)
        );

        return response()->noContent();
    }
}
