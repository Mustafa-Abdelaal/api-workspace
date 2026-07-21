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

    public function index(Request $request, string $environment): AnonymousResourceCollection
    {
        $environment = $this->environmentService->findForUser($request->user(), $environment);

        return EnvironmentVariableResource::collection(
            $this->environmentVariableService->list($environment)
        );
    }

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

    public function show(Request $request, string $variable): EnvironmentVariableResource
    {
        return new EnvironmentVariableResource(
            $this->environmentVariableService->findForUser($request->user(), $variable)
        );
    }

    public function update(UpdateEnvironmentVariableRequest $request, string $variable): EnvironmentVariableResource
    {
        $model = $this->environmentVariableService->update(
            $this->environmentVariableService->findForUser($request->user(), $variable),
            $request->user(),
            EnvironmentVariableDTO::fromArray($request->validated())
        );

        return new EnvironmentVariableResource($model);
    }

    public function destroy(Request $request, string $variable): Response
    {
        $this->environmentVariableService->delete(
            $this->environmentVariableService->findForUser($request->user(), $variable),
            $request->user()
        );

        return response()->noContent();
    }
}
