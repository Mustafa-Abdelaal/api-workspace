<?php

namespace App\Http\Controllers;

use App\DataTransferObjects\VariableOverrideDTO;
use App\Http\Requests\StoreVariableOverrideRequest;
use App\Http\Requests\UpdateVariableOverrideRequest;
use App\Http\Resources\VariableOverrideResource;
use App\Services\ProjectService;
use App\Services\VariableOverrideService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;

class VariableOverrideController extends BaseController
{
    public function __construct(
        private readonly VariableOverrideService $variableOverrideService,
        private readonly ProjectService $projectService,
    ) {}

    /**
     * List your variable overrides.
     *
     * Returns the signed-in member's own personal values that replace the project's shared
     * variables. Other members' overrides are never returned.
     */
    public function index(Request $request, string $project): AnonymousResourceCollection
    {
        $project = $this->projectService->findForUser($request->user(), $project);

        return VariableOverrideResource::collection(
            $this->variableOverrideService->list($project, $request->user())
        );
    }

    /**
     * Create a variable override.
     *
     * Sets the member's personal value for a project variable. Only the member sees and uses it.
     */
    public function store(StoreVariableOverrideRequest $request, string $project): JsonResponse
    {
        $project = $this->projectService->findForUser($request->user(), $project);
        $override = $this->variableOverrideService->create(
            $project,
            $request->user(),
            VariableOverrideDTO::fromArray($request->validated())
        );
        $resource = new VariableOverrideResource($override);

        return $resource->response()->setStatusCode(201);
    }

    /**
     * Update a variable override.
     *
     * Changes the member's personal value; another member's override answers 404.
     */
    public function update(UpdateVariableOverrideRequest $request, string $variableOverride): VariableOverrideResource
    {
        $model = $this->variableOverrideService->update(
            $this->variableOverrideService->findForUser($request->user(), $variableOverride),
            VariableOverrideDTO::fromArray($request->validated())
        );

        return new VariableOverrideResource($model);
    }

    /**
     * Delete a variable override.
     *
     * Removes the member's personal value, so the shared one applies again; answers 204.
     */
    public function destroy(Request $request, string $variableOverride): Response
    {
        $this->variableOverrideService->delete(
            $this->variableOverrideService->findForUser($request->user(), $variableOverride)
        );

        return response()->noContent();
    }
}
