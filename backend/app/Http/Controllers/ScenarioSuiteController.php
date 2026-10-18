<?php

namespace App\Http\Controllers;

use App\DataTransferObjects\ScenarioSuiteDTO;
use App\Http\Requests\StoreScenarioSuiteRequest;
use App\Http\Requests\UpdateScenarioSuiteRequest;
use App\Http\Resources\ScenarioSuiteResource;
use App\Services\ProjectService;
use App\Services\ScenarioSuiteService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;

class ScenarioSuiteController extends BaseController
{
    public function __construct(
        private readonly ScenarioSuiteService $scenarioSuiteService,
        private readonly ProjectService $projectService,
    ) {}

    public function index(Request $request, string $project): AnonymousResourceCollection
    {
        $project = $this->projectService->findForUser($request->user(), $project);

        return ScenarioSuiteResource::collection(
            $this->scenarioSuiteService->list($project)
        );
    }

    public function store(StoreScenarioSuiteRequest $request, string $project): JsonResponse
    {
        $project = $this->projectService->findForUser($request->user(), $project);
        $suite = $this->scenarioSuiteService->create(
            $project,
            $request->user(),
            ScenarioSuiteDTO::fromArray($request->validated())
        );
        $resource = new ScenarioSuiteResource($suite);

        return $resource->response()->setStatusCode(201);
    }

    public function show(Request $request, string $suite): ScenarioSuiteResource
    {
        return new ScenarioSuiteResource(
            $this->scenarioSuiteService->findForUser($request->user(), $suite)
        );
    }

    public function update(UpdateScenarioSuiteRequest $request, string $suite): ScenarioSuiteResource
    {
        $model = $this->scenarioSuiteService->update(
            $this->scenarioSuiteService->findForUser($request->user(), $suite),
            $request->user(),
            ScenarioSuiteDTO::fromArray($request->validated())
        );

        return new ScenarioSuiteResource($model);
    }

    public function dismissDetached(Request $request, string $suite, string $step): ScenarioSuiteResource
    {
        return new ScenarioSuiteResource($this->scenarioSuiteService->dismissDetached(
            $this->scenarioSuiteService->findForUser($request->user(), $suite),
            $request->user(),
            $step,
        ));
    }

    public function destroy(Request $request, string $suite): Response
    {
        $this->scenarioSuiteService->delete(
            $this->scenarioSuiteService->findForUser($request->user(), $suite)
        );

        return response()->noContent();
    }

    public function duplicate(Request $request, string $suite): JsonResponse
    {
        $source = $this->scenarioSuiteService->findForUser($request->user(), $suite);
        $copy = $this->scenarioSuiteService->duplicate($source, $request->user());
        $resource = new ScenarioSuiteResource($copy);

        return $resource->response()->setStatusCode(201);
    }
}
