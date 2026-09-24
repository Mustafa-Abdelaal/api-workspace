<?php

namespace App\Http\Controllers;

use App\DataTransferObjects\GlobalVariableDTO;
use App\Http\Requests\StoreGlobalVariableRequest;
use App\Http\Requests\UpdateGlobalVariableRequest;
use App\Http\Resources\GlobalVariableResource;
use App\Services\GlobalVariableService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;

class GlobalVariableController extends BaseController
{
    public function __construct(
        private readonly GlobalVariableService $globalVariableService,
    ) {}

    public function index(Request $request): AnonymousResourceCollection
    {
        return GlobalVariableResource::collection(
            $this->globalVariableService->list($request->user())
        );
    }

    public function store(StoreGlobalVariableRequest $request): JsonResponse
    {
        $variable = $this->globalVariableService->create(
            $request->user(),
            GlobalVariableDTO::fromArray($request->validated())
        );
        $resource = new GlobalVariableResource($variable);

        return $resource->response()->setStatusCode(201);
    }

    public function update(UpdateGlobalVariableRequest $request, string $globalVariable): GlobalVariableResource
    {
        $model = $this->globalVariableService->update(
            $this->globalVariableService->findForUser($request->user(), $globalVariable),
            GlobalVariableDTO::fromArray($request->validated())
        );

        return new GlobalVariableResource($model);
    }

    public function destroy(Request $request, string $globalVariable): Response
    {
        $this->globalVariableService->delete(
            $this->globalVariableService->findForUser($request->user(), $globalVariable)
        );

        return response()->noContent();
    }
}
