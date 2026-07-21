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

    public function index(Request $request, string $project): AnonymousResourceCollection
    {
        $project = $this->projectService->findForUser($request->user(), $project);

        return ProjectVariableResource::collection(
            $this->projectVariableService->list($project)
        );
    }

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

    public function show(Request $request, string $variable): ProjectVariableResource
    {
        return new ProjectVariableResource(
            $this->projectVariableService->findForUser($request->user(), $variable)
        );
    }

    public function update(UpdateProjectVariableRequest $request, string $variable): ProjectVariableResource
    {
        $model = $this->projectVariableService->update(
            $this->projectVariableService->findForUser($request->user(), $variable),
            $request->user(),
            ProjectVariableDTO::fromArray($request->validated())
        );

        return new ProjectVariableResource($model);
    }

    public function destroy(Request $request, string $variable): Response
    {
        $this->projectVariableService->delete(
            $this->projectVariableService->findForUser($request->user(), $variable),
            $request->user()
        );

        return response()->noContent();
    }
}
