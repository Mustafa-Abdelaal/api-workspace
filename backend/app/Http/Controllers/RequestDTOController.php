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

    /**
     * List a project's request DTOs.
     *
     * Returns the request bodies and parameter sets (DTOs) of the endpoints in the project. Any
     * member of the project can read it; a project you are not a member of answers 404.
     */
    public function indexForProject(Request $request, Project $project): JsonResponse
    {
        $dtos = $this->requestDTOService->listForProject($request->user(), $project);

        return RequestDTOResource::collection($dtos)->response();
    }

    /**
     * Show an endpoint's request DTO.
     *
     * Returns the DTO of one endpoint with its fields, or 404 when it has none. Any member of the
     * project can read it; a project you are not a member of answers 404.
     */
    public function show(Request $request, string $endpoint): JsonResponse
    {
        $dto = $this->requestDTOService->findForEndpoint($request->user(), $endpoint);

        return $dto
            ? (new RequestDTOResource($dto))->response()
            : response()->json(['data' => null]);
    }

    /**
     * Create an endpoint's request DTO.
     *
     * Creates the DTO for an endpoint that has none and returns it. Needs the right to edit the
     * project; a project you are not a member of, or may not edit, answers 404.
     */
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

    /**
     * Update a request DTO.
     *
     * Changes the DTO's name or description. Needs the right to edit the project; a project you
     * are not a member of, or may not edit, answers 404.
     */
    public function update(UpdateRequestDTORequest $request, string $dto): RequestDTOResource
    {
        $model = $this->requestDTOService->update(
            $this->requestDTOService->findForUser($request->user(), $dto),
            $request->user(),
            EndpointSchemaDTO::fromArray($request->validated())
        );

        return new RequestDTOResource($model);
    }

    /**
     * Delete a request DTO.
     *
     * Removes the DTO and its fields and answers 204. Needs the right to edit the project; a
     * project you are not a member of, or may not edit, answers 404.
     */
    public function destroy(Request $request, string $dto): Response
    {
        $this->requestDTOService->delete(
            $this->requestDTOService->findForUser($request->user(), $dto),
            $request->user()
        );

        return response()->noContent();
    }
}
