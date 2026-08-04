<?php

namespace App\Http\Controllers;

use App\DataTransferObjects\ScenarioRunDTO;
use App\Http\Requests\StoreScenarioRunRequest;
use App\Http\Resources\ScenarioRunResource;
use App\Services\ScenarioRunService;
use App\Services\ScenarioSuiteService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class ScenarioRunController extends BaseController
{
    public function __construct(
        private readonly ScenarioRunService $scenarioRunService,
        private readonly ScenarioSuiteService $scenarioSuiteService,
    ) {}

    public function index(Request $request, string $suite): AnonymousResourceCollection
    {
        $suite = $this->scenarioSuiteService->findForUser($request->user(), $suite);

        return ScenarioRunResource::collection(
            $this->scenarioRunService->list($suite)
        );
    }

    public function store(StoreScenarioRunRequest $request, string $suite): JsonResponse
    {
        $suite = $this->scenarioSuiteService->findForUser($request->user(), $suite);
        $run = $this->scenarioRunService->create(
            $suite,
            $request->user(),
            ScenarioRunDTO::fromArray($request->validated())
        );
        $resource = new ScenarioRunResource($run);

        return $resource->response()->setStatusCode(201);
    }

    public function show(Request $request, string $run): ScenarioRunResource
    {
        return new ScenarioRunResource(
            $this->scenarioRunService->findForUser($request->user(), $run)
        );
    }
}
