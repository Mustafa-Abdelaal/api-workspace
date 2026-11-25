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

    /**
     * List default headers.
     *
     * Returns every default header of the project, in the order the app shows them. Any member of
     * the project can read it; a project you are not a member of answers 404.
     */
    public function index(Request $request, string $project): AnonymousResourceCollection
    {
        $project = $this->projectService->findForUser($request->user(), $project);

        return ProjectDefaultHeaderResource::collection(
            $this->projectDefaultHeaderService->list($project)
        );
    }

    /**
     * Add a default header.
     *
     * Adds a header that is sent with every request of the project unless the request overrides
     * it. Needs the right to edit the project; a project you are not a member of, or may not edit,
     * answers 404.
     */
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

    /**
     * Update a default header.
     *
     * Changes the sent fields of the default header and returns it. Fields left out stay as they
     * are; a failed check answers 422. Needs the right to edit the project; a project you are not
     * a member of, or may not edit, answers 404.
     */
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

    /**
     * Delete a default header.
     *
     * Removes the default header for good and answers 204 with no body. Needs the right to edit
     * the project; a project you are not a member of, or may not edit, answers 404.
     */
    public function destroy(Request $request, string $projectDefaultHeader): Response
    {
        $header = $this->projectDefaultHeaderService->findForUser($request->user(), $projectDefaultHeader);
        $this->projectDefaultHeaderService->delete($header, $request->user());

        return response()->noContent();
    }
}
