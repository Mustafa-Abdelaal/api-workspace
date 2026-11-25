<?php

namespace App\Http\Controllers;

use App\DataTransferObjects\ProjectVariableDTO;
use App\Http\Requests\StoreProjectVariableRequest;
use App\Http\Requests\UpdateProjectVariableRequest;
use App\Http\Resources\ProjectVariableResource;
use App\Services\ProjectService;
use App\Services\ProjectVariableService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;

class ProjectVariableController extends BaseController
{
    public function __construct(
        private readonly ProjectVariableService $projectVariableService,
        private readonly ProjectService $projectService,
    ) {}

    /**
     * List variables.
     *
     * Returns every variable of the project, in the order the app shows them. Any member of the
     * project can read it; a project you are not a member of answers 404.
     */
    public function index(Request $request, string $project): AnonymousResourceCollection
    {
        $project = $this->projectService->findForUser($request->user(), $project);

        return ProjectVariableResource::collection(
            $this->projectVariableService->list($project)
        );
    }

    /**
     * Create a variable.
     *
     * Adds a variable of the project and returns it. The body is validated first; a failed check
     * answers 422 with the field errors. Needs the right to edit the project; a project you are
     * not a member of, or may not edit, answers 404.
     */
    public function store(StoreProjectVariableRequest $request, string $project): JsonResponse
    {
        $project = $this->projectService->findForUser($request->user(), $project);
        $variable = $this->projectVariableService->create(
            $project,
            $request->user(),
            ProjectVariableDTO::fromArray($request->validated())
        );
        $resource = new ProjectVariableResource($variable);

        return $resource->response()->setStatusCode(201);
    }

    /**
     * Show a variable.
     *
     * Returns one variable with its current values. Any member of the project can read it; a
     * project you are not a member of answers 404.
     */
    public function show(Request $request, string $variable): ProjectVariableResource
    {
        return new ProjectVariableResource(
            $this->projectVariableService->findForUser($request->user(), $variable)
        );
    }

    /**
     * Update a variable.
     *
     * Changes the sent fields of the variable and returns it. Fields left out stay as they are; a
     * failed check answers 422. Needs the right to edit the project; a project you are not a
     * member of, or may not edit, answers 404.
     */
    public function update(UpdateProjectVariableRequest $request, string $variable): ProjectVariableResource
    {
        $model = $this->projectVariableService->update(
            $this->projectVariableService->findForUser($request->user(), $variable),
            $request->user(),
            ProjectVariableDTO::fromArray($request->validated())
        );

        return new ProjectVariableResource($model);
    }

    /**
     * Delete a variable.
     *
     * Removes the variable for good and answers 204 with no body. Needs the right to edit the
     * project; a project you are not a member of, or may not edit, answers 404.
     */
    public function destroy(Request $request, string $variable): Response
    {
        $this->projectVariableService->delete(
            $this->projectVariableService->findForUser($request->user(), $variable),
            $request->user()
        );

        return response()->noContent();
    }
}
