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

    /**
     * List a project's Workflows.
     *
     * Returns the project's Workflows (scenario suites) with their step counts. Any member of the
     * project can read it; a project you are not a member of answers 404.
     */
    public function index(Request $request, string $project): AnonymousResourceCollection
    {
        $project = $this->projectService->findForUser($request->user(), $project);

        return ScenarioSuiteResource::collection(
            $this->scenarioSuiteService->list($project)
        );
    }

    /**
     * Create a Workflow.
     *
     * Creates a Workflow with its ordered steps and returns it. Needs the right to edit the
     * project; a project you are not a member of, or may not edit, answers 404.
     */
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

    /**
     * Show a Workflow.
     *
     * Returns one Workflow with its steps, extraction rules and settings. Any member of the
     * project can read it; a project you are not a member of answers 404.
     */
    public function show(Request $request, string $suite): ScenarioSuiteResource
    {
        return new ScenarioSuiteResource(
            $this->scenarioSuiteService->findForUser($request->user(), $suite)
        );
    }

    /**
     * Update a Workflow.
     *
     * Replaces the Workflow's name, settings and steps. Needs the right to edit the project; a
     * project you are not a member of, or may not edit, answers 404.
     */
    public function update(UpdateScenarioSuiteRequest $request, string $suite): ScenarioSuiteResource
    {
        $model = $this->scenarioSuiteService->update(
            $this->scenarioSuiteService->findForUser($request->user(), $suite),
            $request->user(),
            ScenarioSuiteDTO::fromArray($request->validated())
        );

        return new ScenarioSuiteResource($model);
    }

    /**
     * Dismiss a detached-step note.
     *
     * Clears the note on a step that sync detached from its deleted endpoint, once you have looked
     * at it. Needs the right to edit the project; a project you are not a member of, or may not
     * edit, answers 404.
     */
    public function dismissDetached(Request $request, string $suite, string $step): ScenarioSuiteResource
    {
        return new ScenarioSuiteResource($this->scenarioSuiteService->dismissDetached(
            $this->scenarioSuiteService->findForUser($request->user(), $suite),
            $request->user(),
            $step,
        ));
    }

    /**
     * Delete a Workflow.
     *
     * Removes the Workflow and its run history and answers 204. For a day it can still be restored,
     * history included; then it is deleted for good. Any member of the project may delete it; a
     * project you are not a member of answers 404.
     */
    public function destroy(Request $request, string $suite): Response
    {
        $this->scenarioSuiteService->delete(
            $this->scenarioSuiteService->findForUser($request->user(), $suite)
        );

        return response()->noContent();
    }

    /**
     * Restore a deleted Workflow.
     *
     * Brings back a Workflow deleted within the last day, under its own id, with its steps and run
     * history (Undo after a delete). Any member of the project may restore it; a Workflow that is
     * not deleted, was deleted for good, or belongs to a project you are not a member of answers 404.
     */
    public function restore(Request $request, string $suite): ScenarioSuiteResource
    {
        return new ScenarioSuiteResource($this->scenarioSuiteService->restore(
            $this->scenarioSuiteService->findDeletedForUser($request->user(), $suite)
        ));
    }

    /**
     * Duplicate a Workflow.
     *
     * Copies the Workflow with its steps under a new name. Needs the right to edit the project; a
     * project you are not a member of, or may not edit, answers 404.
     */
    public function duplicate(Request $request, string $suite): JsonResponse
    {
        $source = $this->scenarioSuiteService->findForUser($request->user(), $suite);
        $copy = $this->scenarioSuiteService->duplicate($source, $request->user());
        $resource = new ScenarioSuiteResource($copy);

        return $resource->response()->setStatusCode(201);
    }
}
