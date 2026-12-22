<?php

namespace App\Http\Controllers;

use App\DataTransferObjects\EnvironmentDTO;
use App\Http\Requests\StoreEnvironmentRequest;
use App\Http\Requests\UpdateEnvironmentRequest;
use App\Http\Resources\EnvironmentResource;
use App\Models\Project;
use App\Services\EnvironmentService;
use App\Services\ProjectService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;

class EnvironmentController extends BaseController
{
    public function __construct(
        private readonly EnvironmentService $environmentService,
        private readonly ProjectService $projectService,
    ) {}

    /**
     * List a project's environments.
     *
     * Returns the project's shared environments (such as staging or production) and the signed-in
     * member's own private one. Any member of the project can read it; a project you are not a
     * member of answers 404.
     */
    public function index(Request $request, string $project): AnonymousResourceCollection
    {
        $project = $this->projectService->findForUser($request->user(), $project);

        return $this->environmentList($project, $request);
    }

    /** The viewer's own "No Environment" choice rides along in `meta` (ADR 037 §1): additive, `is_active` is unchanged. */
    private function environmentList(Project $project, Request $request): AnonymousResourceCollection
    {
        return EnvironmentResource::collection(
            $this->environmentService->list($project, $request->user())
        )->additional(['meta' => [
            'no_environment_selected' => $this->environmentService->hasChosenNone($project, $request->user()),
        ]]);
    }

    /**
     * Create an environment.
     *
     * Adds an environment in the project and returns it. The body is validated first; a failed
     * check answers 422 with the field errors. Needs the right to edit the project; a project you
     * are not a member of, or may not edit, answers 404.
     */
    public function store(StoreEnvironmentRequest $request, string $project): JsonResponse
    {
        $project = $this->projectService->findForUser($request->user(), $project);
        $environment = $this->environmentService->create(
            $project,
            $request->user(),
            EnvironmentDTO::fromArray($request->validated())
        );
        $resource = new EnvironmentResource($environment);

        return $resource->response()->setStatusCode(201);
    }

    /**
     * Show an environment.
     *
     * Returns one environment with its current values. Any member of the project can read it; a
     * project you are not a member of answers 404.
     */
    public function show(Request $request, string $environment): EnvironmentResource
    {
        $user = $request->user();

        return new EnvironmentResource(
            $this->environmentService->withSelectionOf($this->environmentService->findForUser($user, $environment), $user)
        );
    }

    /**
     * Update an environment.
     *
     * Changes the sent fields of the environment and returns it. Fields left out stay as they are;
     * a failed check answers 422. Needs the right to edit the project; a project you are not a
     * member of, or may not edit, answers 404.
     */
    public function update(UpdateEnvironmentRequest $request, string $environment): EnvironmentResource
    {
        $model = $this->environmentService->update(
            $this->environmentService->findForUser($request->user(), $environment),
            $request->user(),
            EnvironmentDTO::fromArray($request->validated())
        );

        return new EnvironmentResource($model);
    }

    /**
     * Duplicate an environment.
     *
     * Creates a shared copy named "<name> (copy)" with the same variables and returns it. Nobody's
     * selected environment changes. Needs the right to edit the project; a project you are not a
     * member of, or may not edit, answers 404, and so does a private local environment.
     */
    public function duplicate(Request $request, string $environment): JsonResponse
    {
        $copy = $this->environmentService->duplicate(
            $this->environmentService->findForUser($request->user(), $environment),
            $request->user()
        );
        $resource = new EnvironmentResource($copy);

        return $resource->response()->setStatusCode(201);
    }

    /**
     * Delete an environment.
     *
     * Removes the environment for good and answers 204 with no body. Needs the right to edit the
     * project; a project you are not a member of, or may not edit, answers 404.
     */
    public function destroy(Request $request, string $environment): Response
    {
        $this->environmentService->delete(
            $this->environmentService->findForUser($request->user(), $environment),
            $request->user()
        );

        return response()->noContent();
    }

    /**
     * Select an environment.
     *
     * Makes this the signed-in member's selected environment for the project; the choice is per
     * account and changes nothing for anyone else. Any member may select.
     */
    public function activate(Request $request, string $environment): EnvironmentResource
    {
        $model = $this->environmentService->activate(
            $this->environmentService->findForUser($request->user(), $environment),
            $request->user()
        );

        return new EnvironmentResource($model);
    }

    /**
     * Clear the selected environment.
     *
     * Removes the signed-in member's environment selection for the project, so requests run with
     * no environment. Any member may do this.
     */
    public function deselect(Request $request, string $project): AnonymousResourceCollection
    {
        $project = $this->projectService->findForUser($request->user(), $project);
        $this->environmentService->deactivate($project, $request->user());

        return $this->environmentList($project, $request);
    }
}
