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

    public function show(Request $request, string $environment): EnvironmentResource
    {
        $user = $request->user();

        return new EnvironmentResource(
            $this->environmentService->withSelectionOf($this->environmentService->findForUser($user, $environment), $user)
        );
    }

    public function update(UpdateEnvironmentRequest $request, string $environment): EnvironmentResource
    {
        $model = $this->environmentService->update(
            $this->environmentService->findForUser($request->user(), $environment),
            $request->user(),
            EnvironmentDTO::fromArray($request->validated())
        );

        return new EnvironmentResource($model);
    }

    public function destroy(Request $request, string $environment): Response
    {
        $this->environmentService->delete(
            $this->environmentService->findForUser($request->user(), $environment),
            $request->user()
        );

        return response()->noContent();
    }

    public function activate(Request $request, string $environment): EnvironmentResource
    {
        $model = $this->environmentService->activate(
            $this->environmentService->findForUser($request->user(), $environment),
            $request->user()
        );

        return new EnvironmentResource($model);
    }

    public function deselect(Request $request, string $project): AnonymousResourceCollection
    {
        $project = $this->projectService->findForUser($request->user(), $project);
        $this->environmentService->deactivate($project, $request->user());

        return $this->environmentList($project, $request);
    }
}
