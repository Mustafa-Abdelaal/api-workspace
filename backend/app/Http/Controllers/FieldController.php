<?php

namespace App\Http\Controllers;

use App\DataTransferObjects\FieldDTO;
use App\Http\Requests\StoreBatchFieldRequest;
use App\Http\Requests\StoreFieldRequest;
use App\Http\Requests\UpdateFieldRequest;
use App\Http\Resources\FieldResource;
use App\Services\FieldService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;

class FieldController extends BaseController
{
    public function __construct(private readonly FieldService $fieldService) {}

    /**
     * List a request body's fields.
     *
     * Returns the fields that make up the request DTO (the body or parameters) of an endpoint,
     * with their types and sample values. Any member of the project can read it; a project you are
     * not a member of answers 404.
     */
    public function indexForDTO(Request $request, string $dto): AnonymousResourceCollection
    {
        return FieldResource::collection(
            $this->fieldService->listForDTO($request->user(), $dto)
        );
    }

    /**
     * List a Resource's fields.
     *
     * Returns the fields of a reusable response Resource with their types and sample values. Any
     * member of the project can read it; a project you are not a member of answers 404.
     */
    public function indexForResource(Request $request, string $resource): AnonymousResourceCollection
    {
        return FieldResource::collection(
            $this->fieldService->listForResource($request->user(), $resource)
        );
    }

    /**
     * List an endpoint's response fields.
     *
     * Returns the fields of the endpoint's own response shape, for endpoints that do not point at
     * a shared Resource. Any member of the project can read it; a project you are not a member of
     * answers 404.
     */
    public function indexForEndpoint(Request $request, string $endpoint): AnonymousResourceCollection
    {
        return FieldResource::collection(
            $this->fieldService->listForEndpoint($request->user(), $endpoint)
        );
    }

    /**
     * Add a field to an endpoint's response.
     *
     * Adds one response field to the endpoint and returns it. Needs the right to edit the project;
     * a project you are not a member of, or may not edit, answers 404.
     */
    public function storeForEndpoint(StoreFieldRequest $request, string $endpoint): JsonResponse
    {
        $field = $this->fieldService->createForEndpoint(
            $request->user(),
            $endpoint,
            FieldDTO::fromArray($request->validated())
        );

        return (new FieldResource($field))->response()->setStatusCode(201);
    }

    /**
     * Add many response fields to an endpoint.
     *
     * Adds a list of response fields in one call; all or none are kept (422 on a failed check).
     * Needs the right to edit the project; a project you are not a member of, or may not edit,
     * answers 404.
     */
    public function storeBatchForEndpoint(StoreBatchFieldRequest $request, string $endpoint): JsonResponse
    {
        $dtos = array_map(
            fn (array $row) => FieldDTO::fromArray($row),
            $request->validated('fields')
        );

        $fields = $this->fieldService->createBatchForEndpoint($request->user(), $endpoint, $dtos);

        return FieldResource::collection($fields)->response()->setStatusCode(201);
    }

    /**
     * Add a field to a request body.
     *
     * Adds one field to the request DTO and returns it. Needs the right to edit the project; a
     * project you are not a member of, or may not edit, answers 404.
     */
    public function storeForDTO(StoreFieldRequest $request, string $dto): JsonResponse
    {
        $field = $this->fieldService->createForDTO(
            $request->user(),
            $dto,
            FieldDTO::fromArray($request->validated())
        );
        $fieldResource = new FieldResource($field);

        return $fieldResource->response()->setStatusCode(201);
    }

    /**
     * Add many fields to a request body.
     *
     * Adds a list of fields to the request DTO in one call. All of them are validated first, and
     * none is kept when one fails (422). Needs the right to edit the project; a project you are
     * not a member of, or may not edit, answers 404.
     */
    public function storeBatchForDTO(StoreBatchFieldRequest $request, string $dto): JsonResponse
    {
        $dtos = array_map(
            fn (array $row) => FieldDTO::fromArray($row),
            $request->validated('fields')
        );

        $fields = $this->fieldService->createBatchForDTO(
            $request->user(),
            $dto,
            $dtos
        );

        $collection = FieldResource::collection($fields);

        return $collection->response()->setStatusCode(201);
    }

    /**
     * Add a field to a Resource.
     *
     * Adds one field to the Resource and returns it. Needs the right to edit the project; a
     * project you are not a member of, or may not edit, answers 404.
     */
    public function storeForResource(StoreFieldRequest $request, string $resource): JsonResponse
    {
        $field = $this->fieldService->createForResource(
            $request->user(),
            $resource,
            FieldDTO::fromArray($request->validated())
        );
        $fieldResource = new FieldResource($field);

        return $fieldResource->response()->setStatusCode(201);
    }

    /**
     * Add many fields to a Resource.
     *
     * Adds a list of fields to the Resource in one call; all or none are kept (422 on a failed
     * check). Needs the right to edit the project; a project you are not a member of, or may not
     * edit, answers 404.
     */
    public function storeBatchForResource(StoreBatchFieldRequest $request, string $resource): JsonResponse
    {
        $dtos = array_map(
            fn (array $row) => FieldDTO::fromArray($row),
            $request->validated('fields')
        );

        $fields = $this->fieldService->createBatchForResource(
            $request->user(),
            $resource,
            $dtos
        );

        $collection = FieldResource::collection($fields);

        return $collection->response()->setStatusCode(201);
    }

    /**
     * Show a field.
     *
     * Returns one field with its type, nullability, description and sample value. Any member of
     * the project can read it; a project you are not a member of answers 404.
     */
    public function show(Request $request, string $field): FieldResource
    {
        return new FieldResource(
            $this->fieldService->findForUser($request->user(), $field)
        );
    }

    /**
     * Update a field.
     *
     * Changes the sent attributes of the field; the rest stay as they are. Needs the right to edit
     * the project; a project you are not a member of, or may not edit, answers 404.
     */
    public function update(UpdateFieldRequest $request, string $field): FieldResource
    {
        $model = $this->fieldService->update(
            $this->fieldService->findForUser($request->user(), $field),
            $request->user(),
            FieldDTO::fromArray($request->validated())
        );

        return new FieldResource($model);
    }

    /**
     * Delete a field.
     *
     * Removes the field and answers 204. Needs the right to edit the project; a project you are
     * not a member of, or may not edit, answers 404.
     */
    public function destroy(Request $request, string $field): Response
    {
        $this->fieldService->delete(
            $this->fieldService->findForUser($request->user(), $field),
            $request->user()
        );

        return response()->noContent();
    }
}
