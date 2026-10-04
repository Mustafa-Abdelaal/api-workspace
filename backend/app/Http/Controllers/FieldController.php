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

    public function indexForDTO(Request $request, string $dto): AnonymousResourceCollection
    {
        return FieldResource::collection(
            $this->fieldService->listForDTO($request->user(), $dto)
        );
    }

    public function indexForResource(Request $request, string $resource): AnonymousResourceCollection
    {
        return FieldResource::collection(
            $this->fieldService->listForResource($request->user(), $resource)
        );
    }

    public function indexForEndpoint(Request $request, string $endpoint): AnonymousResourceCollection
    {
        return FieldResource::collection(
            $this->fieldService->listForEndpoint($request->user(), $endpoint)
        );
    }

    public function storeForEndpoint(StoreFieldRequest $request, string $endpoint): JsonResponse
    {
        $field = $this->fieldService->createForEndpoint(
            $request->user(),
            $endpoint,
            FieldDTO::fromArray($request->validated())
        );

        return (new FieldResource($field))->response()->setStatusCode(201);
    }

    public function storeBatchForEndpoint(StoreBatchFieldRequest $request, string $endpoint): JsonResponse
    {
        $dtos = array_map(
            fn (array $row) => FieldDTO::fromArray($row),
            $request->validated('fields')
        );

        $fields = $this->fieldService->createBatchForEndpoint($request->user(), $endpoint, $dtos);

        return FieldResource::collection($fields)->response()->setStatusCode(201);
    }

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

    public function show(Request $request, string $field): FieldResource
    {
        return new FieldResource(
            $this->fieldService->findForUser($request->user(), $field)
        );
    }

    public function update(UpdateFieldRequest $request, string $field): FieldResource
    {
        $model = $this->fieldService->update(
            $this->fieldService->findForUser($request->user(), $field),
            $request->user(),
            FieldDTO::fromArray($request->validated())
        );

        return new FieldResource($model);
    }

    public function destroy(Request $request, string $field): Response
    {
        $this->fieldService->delete(
            $this->fieldService->findForUser($request->user(), $field),
            $request->user()
        );

        return response()->noContent();
    }
}
