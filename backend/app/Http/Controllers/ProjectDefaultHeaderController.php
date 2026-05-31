<?php

namespace App\Http\Controllers;

use App\DataTransferObjects\ProjectDefaultHeaderDTO;
use App\Http\Requests\StoreProjectDefaultHeaderRequest;
use App\Http\Requests\UpdateProjectDefaultHeaderRequest;
use App\Http\Resources\ProjectDefaultHeaderResource;
use App\Services\ProjectDefaultHeaderService;
use App\Services\ProjectService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;

class ProjectDefaultHeaderController extends BaseController
{
    public function __construct(
        private readonly ProjectDefaultHeaderService $projectDefaultHeaderService,
        private readonly ProjectService $projectService,
    ) {}

    public function index(Request $request, string $project): AnonymousResourceCollection
    {
        $project = $this->projectService->findForUser($request->user(), $project);

        return ProjectDefaultHeaderResource::collection(
            $this->projectDefaultHeaderService->list($project)
        );
    }

    public function store(StoreProjectDefaultHeaderRequest $request, string $project): JsonResponse
    {
        $project = $this->projectService->findForUser($request->user(), $project);
        $header = $this->projectDefaultHeaderService->create(
            $project,
            $request->user(),
            ProjectDefaultHeaderDTO::fromArray($request->validated())
        );
        $resource = new ProjectDefaultHeaderResource($header);

        return $resource->response()->setStatusCode(201);
    }

    public function update(UpdateProjectDefaultHeaderRequest $request, string $projectDefaultHeader): ProjectDefaultHeaderResource
    {
        $header = $this->projectDefaultHeaderService->findForUser($request->user(), $projectDefaultHeader);
        $updated = $this->projectDefaultHeaderService->update(
            $header,
            $request->user(),
            ProjectDefaultHeaderDTO::fromArray($request->validated())
        );

        return new ProjectDefaultHeaderResource($updated);
    }

    public function destroy(Request $request, string $projectDefaultHeader): Response
    {
        $header = $this->projectDefaultHeaderService->findForUser($request->user(), $projectDefaultHeader);
        $this->projectDefaultHeaderService->delete($header, $request->user());

        return response()->noContent();
    }
}
