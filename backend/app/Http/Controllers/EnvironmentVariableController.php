<?php

namespace App\Http\Controllers;

use App\DataTransferObjects\EnvironmentVariableDTO;
use App\Http\Requests\StoreEnvironmentVariableRequest;
use App\Http\Requests\UpdateEnvironmentVariableRequest;
use App\Http\Resources\EnvironmentVariableResource;
use App\Services\EnvironmentService;
use App\Services\EnvironmentVariableService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;

class EnvironmentVariableController extends BaseController
{
    public function __construct(
        private readonly EnvironmentVariableService $environmentVariableService,
        private readonly EnvironmentService $environmentService,
    ) {}

    /**
     * List variables.
     *
     * Returns every variable of the environment, in the order the app shows them. Any member of
     * the project can read it; a project you are not a member of answers 404.
     */
    public function index(Request $request, string $environment): AnonymousResourceCollection
    {
        $environment = $this->environmentService->findForUser($request->user(), $environment);

        return EnvironmentVariableResource::collection(
            $this->environmentVariableService->list($environment)
        );
    }

    /**
     * Create a variable.
     *
     * Adds a variable of the environment and returns it. The body is validated first; a failed
     * check answers 422 with the field errors. Needs the right to edit the project; a project you
     * are not a member of, or may not edit, answers 404.
     */
    public function store(StoreEnvironmentVariableRequest $request, string $environment): JsonResponse
    {
        $environment = $this->environmentService->findForUser($request->user(), $environment);
        $variable = $this->environmentVariableService->create(
            $environment,
            $request->user(),
            EnvironmentVariableDTO::fromArray($request->validated())
        );
        $resource = new EnvironmentVariableResource($variable);

        return $resource->response()->setStatusCode(201);
    }

    /**
     * Show a variable.
     *
     * Returns one variable with its current values. Any member of the project can read it; a
     * project you are not a member of answers 404.
     */
    public function show(Request $request, string $variable): EnvironmentVariableResource
    {
        return new EnvironmentVariableResource(
            $this->environmentVariableService->findForUser($request->user(), $variable)
        );
    }

    /**
     * Update a variable.
     *
     * Changes the sent fields of the variable and returns it. Fields left out stay as they are; a
     * failed check answers 422. Needs the right to edit the project; a project you are not a
     * member of, or may not edit, answers 404.
     */
    public function update(UpdateEnvironmentVariableRequest $request, string $variable): EnvironmentVariableResource
    {
        $model = $this->environmentVariableService->update(
            $this->environmentVariableService->findForUser($request->user(), $variable),
            $request->user(),
            EnvironmentVariableDTO::fromArray($request->validated())
        );

        return new EnvironmentVariableResource($model);
    }

    /**
     * Delete a variable.
     *
     * Removes the variable for good and answers 204 with no body. Needs the right to edit the
     * project; a project you are not a member of, or may not edit, answers 404.
     */
    public function destroy(Request $request, string $variable): Response
    {
        $this->environmentVariableService->delete(
            $this->environmentVariableService->findForUser($request->user(), $variable),
            $request->user()
        );

        return response()->noContent();
    }
}
