<?php

namespace App\Http\Controllers;

use App\DataTransferObjects\EndpointSchemaDTO;
use App\Http\Requests\StoreRequestDTORequest;
use App\Http\Requests\UpdateRequestDTORequest;
use App\Http\Resources\RequestDTOResource;
use App\Models\Project;
use App\Services\RequestDTOService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

class RequestDTOController extends BaseController
{
    public function __construct(private readonly RequestDTOService $requestDTOService) {}

    public function indexForProject(Request $request, Project $project): JsonResponse
    {
        $dtos = $this->requestDTOService->listForProject($request->user(), $project);

        return RequestDTOResource::collection($dtos)->response();
    }

    public function show(Request $request, string $endpoint): JsonResponse
    {
        $dto = $this->requestDTOService->findForEndpoint($request->user(), $endpoint);

        return $dto
            ? (new RequestDTOResource($dto))->response()
            : response()->json(['data' => null]);
    }

    public function store(StoreRequestDTORequest $request, string $endpoint): JsonResponse
    {
        $dto = $this->requestDTOService->create(
            $request->user(),
            $endpoint,
            EndpointSchemaDTO::fromArray($request->validated())
        );
        $resource = new RequestDTOResource($dto);

        return $resource->response()->setStatusCode(201);
    }

    public function update(UpdateRequestDTORequest $request, string $dto): RequestDTOResource
    {
        $model = $this->requestDTOService->update(
            $this->requestDTOService->findForUser($request->user(), $dto),
            $request->user(),
            EndpointSchemaDTO::fromArray($request->validated())
        );

        return new RequestDTOResource($model);
    }

    public function destroy(Request $request, string $dto): Response
    {
        $this->requestDTOService->delete(
            $this->requestDTOService->findForUser($request->user(), $dto),
            $request->user()
        );

        return response()->noContent();
    }
}
